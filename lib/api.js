const { getHub } = require("./hub");

function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("The request body was not valid JSON."));
      }
    });
    req.on("error", reject);
  });
}

async function handleApi(req, res, parsed) {
  const hub = getHub();
  const pathname = parsed.pathname || "";
  const method = req.method || "GET";

  try {
    if (method === "GET" && pathname === "/api/status") {
      return send(res, 200, hub.snapshot());
    }
    if (method === "GET" && pathname === "/api/ports") {
      return send(res, 200, { ports: await hub.listPorts() });
    }
    if (method === "POST" && pathname === "/api/reader") {
      const body = await readBody(req);
      if (body.action === "connect") await hub.connect(body.path, body.baudRate);
      else if (body.action === "disconnect") await hub.disconnect();
      else if (body.action === "start") await hub.startInventory();
      else if (body.action === "stop") await hub.stopInventory();
      else if (body.action === "simulate") await hub.startSimulation();
      else if (body.action === "stop-simulate") await hub.stopSimulation();
      else return send(res, 400, { error: "Unknown reader action." });
      return send(res, 200, { ok: true, state: hub.snapshot() });
    }
    if (method === "GET" && pathname === "/api/products") {
      return send(res, 200, { products: hub.snapshot().products });
    }
    if (method === "POST" && pathname === "/api/products") {
      const body = await readBody(req);
      if (body.action === "delete") hub.deleteProduct(body.epc);
      else hub.saveProduct(body);
      return send(res, 200, { ok: true, products: hub.snapshot().products });
    }
    if (method === "POST" && pathname === "/api/box") {
      const body = await readBody(req);
      if (body.action === "arm") await hub.arm();
      else if (body.action === "disarm") hub.disarm();
      else if (body.action === "mode") hub.setMode(body.mode);
      else if (body.action === "missing") hub.setMissingMs(body.missingMs);
      else if (body.action === "demo-take") hub.demoTake(body.epc);
      else if (body.action === "demo-return") hub.demoReturn(body.epc);
      else if (body.action === "clear-tags") hub.clearTags();
      else return send(res, 400, { error: "Unknown box action." });
      return send(res, 200, { ok: true });
    }
    if (method === "POST" && pathname === "/api/checkout") {
      const body = await readBody(req);
      if (body.action === "dismiss") hub.dismissCart();
      else if (body.action === "retry") await hub.retryPayment();
      else if (body.action === "demo-pay") hub.demoPay();
      else return send(res, 400, { error: "Unknown checkout action." });
      return send(res, 200, { ok: true });
    }
    if (method === "GET" && pathname === "/api/sales") {
      return send(res, 200, { sales: hub.snapshot().sales });
    }
    return send(res, 404, { error: "Not found." });
  } catch (error) {
    return send(res, 400, { error: error.message || "Request failed." });
  }
}

module.exports = { handleApi };
