const { EventEmitter } = require("events");
const db = require("./db");
const hidReader = require("./hidReader");
const razorpay = require("./razorpay");
const rcp = require("./rcp");

const LEARN_MS = 2000;
const RETURN_HOLD_MS = 1500;
const PAYMENT_DEBOUNCE_MS = 1200;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stamp(date = new Date()) {
  const pad = (value, size = 2) => String(value).padStart(size, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

function createHub() {
  const emitter = new EventEmitter();
  const tags = new Map();
  const parser = rcp.createParser();
  const logs = [];

  const reader = {
    connected: false,
    path: "",
    baudRate: Number(process.env.RFID_BAUD) || 115200,
    simulating: false,
    inventory: "off",
    infoText: "",
    hint: "",
    lastError: "",
    packetCount: 0,
  };

  const box = {
    phase: "idle",
    mode: "removal",
    missingMs: 2500,
    baseline: new Set(),
    handled: new Set(),
    returnedSince: new Map(),
  };

  let cart = { items: [], payment: null, paidItems: [] };
  let port = null;
  let SerialPort = null;
  let serialportError = "";
  let pollTimer = null;
  let missingTimer = null;
  let stallTimer = null;
  let silenceTimer = null;
  let simTimer = null;
  let flushTimer = null;
  let payTimer = null;
  let pollPayTimer = null;
  let armToken = 0;
  let payGen = 0;
  let originalParams = null;
  let paramsDirty = false;
  let inbox = [];
  let simActive = new Set();
  let packetCountAtStart = 0;

  try {
    ({ SerialPort } = require("serialport"));
  } catch (error) {
    serialportError = error.message;
  }

  function log(line) {
    logs.push({ t: stamp(), line });
    if (logs.length > 80) logs.splice(0, logs.length - 80);
  }

  function publicState() {
    const list = [...tags.values()].sort((a, b) => String(b.lastSeen).localeCompare(String(a.lastSeen)));
    const reads = list.reduce((sum, tag) => sum + tag.count, 0);
    return {
      reader: { ...reader, serialportReady: Boolean(SerialPort), serialportError },
      tags: list,
      totals: { unique: list.length, reads },
      box: {
        phase: box.phase,
        mode: box.mode,
        missingMs: box.missingMs,
        baseline: [...box.baseline],
      },
      cart: {
        items: cart.items,
        payment: cart.payment,
        paidItems: cart.paidItems,
        total: cartTotal(cart.items),
      },
      products: db.listProducts(),
      sales: db.listSales().slice(0, 100),
      razorpayConfigured: razorpay.razorpayConfigured(),
      logs: logs.slice(-40),
    };
  }

  function touch(immediate = false) {
    if (immediate) {
      if (flushTimer) clearTimeout(flushTimer);
      flushTimer = null;
      emitter.emit("event", { type: "update", patch: publicState() });
      return;
    }
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      emitter.emit("event", { type: "update", patch: publicState() });
    }, 80);
  }

  function cartTotal(items = cart.items) {
    return items.reduce((sum, item) => sum + (item.unregistered ? 0 : Number(item.price) || 0), 0);
  }

  function ingestTag(event) {
    const epc = event.epc;
    const previous = tags.get(epc);
    const seenAt = new Date().toISOString();
    const tag = {
      epc,
      pc: event.pc || previous?.pc || "",
      antenna: event.antenna ?? previous?.antenna ?? 0,
      rssi: event.rssi ?? previous?.rssi ?? null,
      rssiRaw: event.rssiRaw ?? previous?.rssiRaw ?? null,
      count: (previous?.count || 0) + 1,
      firstSeen: previous?.firstSeen || seenAt,
      lastSeen: seenAt,
    };
    tags.set(epc, tag);
    reader.packetCount += 1;

    if (box.phase === "learning") box.baseline.add(epc);

    if (box.phase === "watching" && box.mode === "gate") {
      if (!box.baseline.has(epc) && !box.handled.has(epc)) {
        box.handled.add(epc);
        addToCart(epc);
      }
    }

    if (box.phase === "watching" && box.mode === "removal") {
      const unpaid = cart.items.some((item) => item.epc === epc) && cart.payment?.status !== "paid";
      if (unpaid) {
        removeFromCart(epc);
        box.handled.delete(epc);
        box.returnedSince.delete(epc);
      } else if (box.handled.has(epc)) {
        const since = box.returnedSince.get(epc) || Date.now();
        box.returnedSince.set(epc, box.returnedSince.has(epc) ? since : Date.now());
        if (Date.now() - since >= RETURN_HOLD_MS) {
          box.handled.delete(epc);
          box.returnedSince.delete(epc);
        }
      }
    }
    touch();
  }

  function onFrame(event) {
    if (event.type === "tag") {
      ingestTag(event);
      return;
    }
    inbox.push(event);
    if (inbox.length > 40) inbox.shift();
    if (event.type === "info" && event.text) {
      reader.infoText = event.text;
      log(`Reader info ${event.text}`);
    }
    if (event.type === "raw") log(`RCP ${event.cid1.toString(16)} ${event.cid2.toString(16)} ${event.info}`);
    touch();
  }

  function onBytes(chunk) {
    const events = parser.push(chunk);
    if (events.length) log(`RCP AUTO  ${rcp.toHex(chunk).slice(0, 180)}`);
    events.forEach(onFrame);
  }

  function checkMissing() {
    if (box.phase !== "watching") return;
    const now = Date.now();

    if (box.mode === "removal") {
      for (const epc of box.baseline) {
        const tag = tags.get(epc);
        const last = tag ? new Date(tag.lastSeen).getTime() : 0;
        const present = now - last <= box.missingMs;
        if (!present) box.returnedSince.delete(epc);
        if (present || box.handled.has(epc)) continue;
        box.handled.add(epc);
        addToCart(epc);
      }
    }

    if (box.mode === "gate") {
      for (const epc of [...box.handled]) {
        if (cart.items.some((item) => item.epc === epc)) continue;
        const tag = tags.get(epc);
        const last = tag ? new Date(tag.lastSeen).getTime() : 0;
        if (now - last > box.missingMs) box.handled.delete(epc);
      }
    }
  }

  function addToCart(epc) {
    if (cart.items.some((item) => item.epc === epc)) return;
    const product = db.getProduct(epc);
    cart.paidItems = [];
    cart.items.push({
      epc,
      productName: product?.productName || "",
      sku: product?.sku || "",
      price: product ? Number(product.price) || 0 : 0,
      unregistered: !product,
      addedAt: new Date().toISOString(),
    });
    schedulePayment();
    log(`Removed ${product?.productName || epc}`);
    touch(true);
  }

  function removeFromCart(epc) {
    const next = cart.items.filter((item) => item.epc !== epc);
    if (next.length === cart.items.length) return;
    cart.items = next;
    schedulePayment();
    touch(true);
  }

  function schedulePayment() {
    clearTimeout(payTimer);
    clearInterval(pollPayTimer);
    payGen += 1;
    const generation = payGen;
    const total = cartTotal();
    if (!cart.items.length || total <= 0) {
      cart.payment = cart.items.length ? { status: "needs_price", amount: 0 } : null;
      return;
    }
    cart.payment = { status: "preparing", amount: total };
    payTimer = setTimeout(() => createPayment(generation), PAYMENT_DEBOUNCE_MS);
  }

  function refreshCartFromDb() {
    cart.items = cart.items.map((item) => {
      const product = db.getProduct(item.epc);
      if (!product) return { ...item, unregistered: true, productName: "", sku: "", price: 0 };
      return {
        ...item,
        productName: product.productName,
        sku: product.sku,
        price: Number(product.price) || 0,
        unregistered: false,
      };
    });
  }

  async function createPayment(generation) {
    refreshCartFromDb();
    const items = cart.items.filter((item) => !item.unregistered && item.price > 0);
    const amount = cartTotal(items);
    if (generation !== payGen || !items.length || amount <= 0) return;

    if (!razorpay.razorpayConfigured()) {
      cart.payment = {
        status: "needs_keys",
        amount,
        message: "Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to .env.local, then restart the app.",
      };
      touch(true);
      return;
    }

    try {
      const description = `Beauty Box: ${items.map((item) => item.productName).join(", ")}`;
      const link = await razorpay.createPaymentLink({
        amountPaise: Math.round(amount * 100),
        description,
        notes: {
          source: "beauty-box-mini",
          epcs: items.map((item) => item.epc).join(",").slice(0, 250),
          products: items.map((item) => item.productName).join(", ").slice(0, 250),
        },
      });
      if (generation !== payGen) return;
      cart.payment = { status: "pending", amount, ...link };
      log(`Payment QR ready ${link.linkId}`);
      watchPayment(link.linkId, generation);
    } catch (error) {
      if (generation !== payGen) return;
      cart.payment = { status: "error", amount, message: error.message };
      log(`Razorpay ${error.message}`);
    }
    touch(true);
  }

  function watchPayment(linkId, generation) {
    clearInterval(pollPayTimer);
    pollPayTimer = setInterval(async () => {
      if (generation !== payGen || cart.payment?.linkId !== linkId) {
        clearInterval(pollPayTimer);
        return;
      }
      try {
        const status = await razorpay.getPaymentLinkStatus(linkId);
        if (status === "paid") {
          clearInterval(pollPayTimer);
          markPaid(linkId);
        }
      } catch (error) {
        if (cart.payment?.linkId === linkId) {
          cart.payment = { ...cart.payment, pollError: error.message };
          touch();
        }
      }
    }, 2500);
  }

  function markPaid(linkId) {
    if (cart.payment?.status === "paid") return;
    refreshCartFromDb();
    const items = cart.items.filter((item) => !item.unregistered && item.price > 0);
    const amount = cartTotal(items);
    if (!items.length) return;
    const sale = {
      id: linkId || `sale_${Date.now()}`,
      items,
      amount,
      status: "paid",
      createdAt: new Date().toISOString(),
    };
    db.addSale(sale);
    cart.paidItems = items;
    cart.items = [];
    cart.payment = { status: "paid", amount, linkId: sale.id };
    log(`Paid ₹${amount}`);
    touch(true);
    setTimeout(() => {
      if (cart.payment?.status === "paid" && cart.payment.linkId === sale.id) {
        cart.payment = null;
        cart.paidItems = [];
        touch(true);
      }
    }, 7000);
  }

  async function writeFrame(frame) {
    if (!port?.isOpen) throw new Error("Reader is not connected.");
    await new Promise((resolve, reject) => {
      port.write(frame, (error) => (error ? reject(error) : resolve()));
    });
    log(`TX ${rcp.toHex(frame)}`);
  }

  async function waitFrame(predicate, timeoutMs) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const index = inbox.findIndex(predicate);
      if (index >= 0) return inbox.splice(index, 1)[0];
      await delay(40);
    }
    return null;
  }

  function stopLoops() {
    clearInterval(pollTimer);
    clearInterval(missingTimer);
    clearInterval(stallTimer);
    clearTimeout(silenceTimer);
    clearInterval(simTimer);
    pollTimer = null;
    missingTimer = null;
    stallTimer = null;
    silenceTimer = null;
    simTimer = null;
  }

  function startHousekeeping() {
    if (!missingTimer) missingTimer = setInterval(checkMissing, 400);
    if (!stallTimer) {
      stallTimer = setInterval(() => {
        if (parser.buffered() > 0) parser.stall().forEach(onFrame);
      }, 400);
    }
  }

  function startPolling() {
    clearInterval(pollTimer);
    const frame = rcp.identifyMultipleFrame();
    pollTimer = setInterval(() => {
      if (port?.isOpen) port.write(frame, () => {});
    }, 250);
  }

  function armSilenceWatch() {
    packetCountAtStart = reader.packetCount;
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(() => {
      if (reader.packetCount === packetCountAtStart && reader.inventory !== "off") {
        reader.hint =
          "No tag frames yet. Close RFID Reader Demo so it releases the port, then try baud 9600 if 115200 stays quiet.";
        touch(true);
      }
    }, 3000);
  }

  async function openPort(path, baudRate) {
    await stopSimulation(false);
    if (port?.isOpen) await closePort();
    reader.lastError = "";
    reader.hint = "";
    reader.infoText = "";
    reader.path = path;
    reader.baudRate = Number(baudRate) || 115200;

    if (hidReader.isHidPath(path)) {
      port = hidReader.openHid(path);
      port.on("data", onBytes);
      port.on("error", (error) => {
        reader.lastError = error.message;
        log(`USB error ${error.message}`);
        touch(true);
      });
      port.on("close", () => {
        reader.connected = false;
        reader.inventory = "off";
        touch(true);
      });
      reader.connected = true;
      reader.simulating = false;
      reader.infoText = "USB HID · RFID Reader 04D8";
      log(`Connected USB HID ${path}`);
      startHousekeeping();
      touch(true);
      try {
        inbox = [];
        await writeFrame(rcp.getInfoFrame());
        const info = await waitFrame((frame) => frame.type === "info", 800);
        if (info?.text) reader.infoText = info.text;
      } catch {
        // Inventory can still start if the info command stays quiet.
      }
      touch(true);
      return;
    }

    if (!SerialPort) {
      throw new Error(serialportError || "The serialport module did not load. Run npm install in this folder.");
    }

    port = new SerialPort({
      path,
      baudRate: reader.baudRate,
      dataBits: 8,
      stopBits: 1,
      parity: "none",
      autoOpen: false,
    });
    port.on("data", onBytes);
    port.on("error", (error) => {
      reader.lastError = error.message;
      log(`Port error ${error.message}`);
      touch(true);
    });
    port.on("close", () => {
      reader.connected = false;
      reader.inventory = "off";
      touch(true);
    });

    try {
      await new Promise((resolve, reject) => port.open((error) => (error ? reject(error) : resolve())));
    } catch (error) {
      port = null;
      const busy = /access denied|busy|permission/i.test(error.message);
      throw new Error(
        busy
          ? `Could not open ${path}. Close RFID Reader Demo and any other app using that port.`
          : error.message
      );
    }

    reader.connected = true;
    reader.simulating = false;
    log(`Connected ${path} @ ${reader.baudRate}`);
    startHousekeeping();
    touch(true);

    try {
      inbox = [];
      await writeFrame(rcp.getInfoFrame());
      const info = await waitFrame((frame) => frame.type === "info", 800);
      if (info?.text) reader.infoText = info.text;
    } catch {
      // Some firmware stays quiet until inventory starts. Connection itself succeeded.
    }
    touch(true);
  }

  async function closePort() {
    stopLoops();
    if (paramsDirty && originalParams && port?.isOpen) {
      try {
        await writeFrame(rcp.setParamsFrame(originalParams));
        await delay(150);
      } catch {
        // The port may already be gone. The next connect reads parameters again.
      }
    }
    paramsDirty = false;
    if (port) {
      const current = port;
      port = null;
      await new Promise((resolve) => {
        if (!current.isOpen) return resolve();
        current.close(() => resolve());
      });
    }
    reader.connected = false;
    reader.inventory = "off";
    reader.path = "";
    log("Disconnected");
    touch(true);
  }

  async function startInventory() {
    if (reader.simulating) return;
    if (!port?.isOpen) throw new Error("Connect the reader first.");
    reader.inventory = "starting";
    reader.hint = "";
    reader.lastError = "";
    touch(true);
    startHousekeeping();

    inbox = [];
    let params = null;
    try {
      await writeFrame(rcp.getParamsFrame());
      const frame = await waitFrame((item) => item.type === "params", 900);
      params = frame?.info || null;
    } catch (error) {
      reader.lastError = error.message;
    }

    if (params && params.length === 28) {
      originalParams = Buffer.from(params);
      const next = Buffer.from(params);
      next[9] = 0x02;
      next[18] = 0x20;
      next[19] = 0x00;
      if (next[10] < 20) next[10] = 50;
      try {
        inbox = [];
        await writeFrame(rcp.setParamsFrame(next));
        await waitFrame((item) => item.type === "ack" && item.cid1 === 0x81, 800);
        paramsDirty = true;
        reader.inventory = "active";
        log("Inventory active (reader will stream RCP AUTO frames)");
      } catch (error) {
        startPolling();
        reader.inventory = "polling";
        reader.lastError = error.message;
      }
    } else {
      startPolling();
      reader.inventory = "polling";
      reader.hint = "Parameter block was not returned. Polling with the identify-multiple command instead.";
      log("Inventory polling");
    }
    armSilenceWatch();
    touch(true);
  }

  async function stopInventory() {
    clearInterval(pollTimer);
    pollTimer = null;
    clearTimeout(silenceTimer);
    if (paramsDirty && originalParams && port?.isOpen) {
      try {
        await writeFrame(rcp.setParamsFrame(originalParams));
        paramsDirty = false;
        log("Reader parameters restored");
      } catch (error) {
        reader.lastError = error.message;
      }
    }
    if (!reader.simulating) reader.inventory = "off";
    touch(true);
  }

  function simulateRssi(index) {
    const base = [-46, -51, -43, -44, -51, -52, -59, -57, -54, -52][index % 10];
    return base + Math.round(Math.random() * 2 - 1);
  }

  async function startSimulation() {
    if (port?.isOpen) await closePort();
    stopLoops();
    reader.connected = true;
    reader.simulating = true;
    reader.path = "DEMO";
    reader.baudRate = 115200;
    reader.inventory = "active";
    reader.infoText = "Demo reader · sample tags from your RFID Reader Demo screen";
    reader.hint = "";
    reader.lastError = "";
    simActive = new Set(db.SEED.map((row) => row[0]));
    tags.clear();
    log("Demo reader started");
    startHousekeeping();
    simTimer = setInterval(() => {
      [...simActive].forEach((epc, index) => {
        const rssi = simulateRssi(index);
        ingestTag({
          type: "tag",
          epc,
          pc: "3000",
          antenna: 0,
          rssi,
          rssiRaw: rssi + rcp.RSSI_OFFSET,
        });
      });
    }, 400);
    touch(true);
  }

  async function stopSimulation(publish = true) {
    clearInterval(simTimer);
    simTimer = null;
    simActive.clear();
    if (reader.simulating) {
      reader.simulating = false;
      reader.connected = false;
      reader.inventory = "off";
      reader.path = "";
      reader.infoText = "";
      disarm();
      log("Demo reader stopped");
      if (publish) touch(true);
    }
  }

  function demoTake(epc) {
    if (!reader.simulating) throw new Error("Demo take works while the demo reader is running.");
    const key = db.normalizeEpc(epc);
    if (!simActive.has(key)) throw new Error("That tag is not in the demo box.");
    simActive.delete(key);
    log(`Demo take ${key}`);
  }

  function demoReturn(epc) {
    if (!reader.simulating) throw new Error("Demo return works while the demo reader is running.");
    simActive.add(db.normalizeEpc(epc));
  }

  async function arm() {
    if (!reader.connected) throw new Error("Connect the reader, or start demo mode, before arming the box.");
    if (!reader.simulating && reader.inventory === "off") await startInventory();
    armToken += 1;
    const token = armToken;
    box.phase = "learning";
    box.baseline = new Set();
    box.handled = new Set();
    box.returnedSince = new Map();
    cart = { items: [], payment: null, paidItems: [] };
    payGen += 1;
    clearTimeout(payTimer);
    clearInterval(pollPayTimer);
    log("Learning tags currently in the box");
    startHousekeeping();
    touch(true);
    setTimeout(() => {
      if (token !== armToken || box.phase !== "learning") return;
      box.phase = "watching";
      log(`Watching ${box.baseline.size} tags`);
      touch(true);
    }, LEARN_MS);
  }

  function disarm() {
    armToken += 1;
    box.phase = "idle";
    box.baseline = new Set();
    box.handled = new Set();
    box.returnedSince = new Map();
    cart = { items: [], payment: null, paidItems: [] };
    payGen += 1;
    clearTimeout(payTimer);
    clearInterval(pollPayTimer);
    log("Box disarmed");
    touch(true);
  }

  function clearTags() {
    tags.clear();
    if (box.phase !== "idle") disarm();
    else touch(true);
  }

  async function shutdown() {
    try {
      await stopInventory();
      await closePort();
    } catch {
      // Shutting down should not throw past the process handler.
    }
  }

  return {
    on: emitter.on.bind(emitter),
    off: emitter.off.bind(emitter),
    snapshot: publicState,
    listPorts: async () => {
      const serial = SerialPort
        ? (await SerialPort.list()).map((item) => ({
            path: item.path,
            manufacturer: item.manufacturer || "",
            friendlyName: item.friendlyName || item.path,
            vendorId: item.vendorId || "",
            productId: item.productId || "",
            kind: "com",
          }))
        : [];
      return [...hidReader.listHidPorts(), ...serial];
    },
    connect: openPort,
    disconnect: closePort,
    startInventory,
    stopInventory,
    startSimulation,
    stopSimulation,
    demoTake,
    demoReturn,
    arm,
    disarm,
    setMode(mode) {
      if (mode !== "removal" && mode !== "gate") throw new Error("Unknown box mode.");
      box.mode = mode;
      touch(true);
    },
    setMissingMs(value) {
      const ms = Number(value);
      if (!Number.isFinite(ms) || ms < 800 || ms > 15000) throw new Error("Use a removal delay between 0.8 and 15 seconds.");
      box.missingMs = ms;
      touch(true);
    },
    clearTags,
    dismissCart() {
      payGen += 1;
      clearTimeout(payTimer);
      clearInterval(pollPayTimer);
      cart.items = [];
      cart.payment = null;
      touch(true);
    },
    async retryPayment() {
      schedulePayment();
      touch(true);
    },
    demoPay() {
      if (!reader.simulating && cart.payment?.status !== "needs_keys") {
        throw new Error("Simulate payment is available in demo mode, or when Razorpay keys are not set.");
      }
      if (!cart.items.length) throw new Error("Nothing is waiting for payment.");
      markPaid(`demo_${Date.now()}`);
    },
    saveProduct(input) {
      const saved = db.saveProduct(input);
      const inCart = cart.items.some((item) => item.epc === saved.epc);
      if (inCart) {
        refreshCartFromDb();
        schedulePayment();
      }
      touch(true);
      return saved;
    },
    deleteProduct(epc) {
      db.deleteProduct(epc);
      touch(true);
    },
    shutdown,
  };
}

function getHub() {
  if (!globalThis.__BEAUTY_BOX_HUB__) globalThis.__BEAUTY_BOX_HUB__ = createHub();
  return globalThis.__BEAUTY_BOX_HUB__;
}

module.exports = { getHub };
