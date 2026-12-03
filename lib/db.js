const fs = require("fs");
const path = require("path");

const file = path.join(process.cwd(), "data", "store.json");

// These EPCs are the tags sitting on the reader's screen in the attached demo.
const SEED = [
  ["E28069150000401DA91231EA", "Velvet Matte Lipstick", "BB-LIP-01", 899],
  ["E28069150000501DA91211EA", "Rose Glow Serum", "BB-SER-02", 1499],
  ["E28069150000501DA91239EA", "Silk Foundation", "BB-FND-03", 1299],
  ["E28069150000401DA91215EA", "Honey Blush", "BB-BLS-04", 799],
  ["E28069150000501DA9121DEA", "Night Repair Cream", "BB-CRM-05", 1899],
  ["E28069150000401DA91225EA", "Lash Define Mascara", "BB-MSC-06", 699],
  ["E28069150000501DA91235EA", "Soft Brow Pencil", "BB-BRW-07", 549],
  ["E28069150000401DA91229EA", "Dew Mist Toner", "BB-TON-08", 999],
  ["E28069150000501DA9122DEA", "Gold Eye Cream", "BB-EYE-09", 1699],
  ["E200001C761102310600DEB7", "Mini Perfume", "BB-PRF-10", 2199],
];

function nowIso() {
  return new Date().toISOString();
}

function seedProducts() {
  const createdAt = nowIso();
  return SEED.map(([epc, productName, sku, price]) => ({
    epc,
    productName,
    sku,
    price,
    sample: true,
    createdAt,
    updatedAt: createdAt,
  }));
}

function emptyStore() {
  return { products: seedProducts(), sales: [] };
}

function writeStore(data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  try {
    fs.renameSync(tmp, file);
  } catch {
    fs.copyFileSync(tmp, file);
    fs.unlinkSync(tmp);
  }
}

function load() {
  try {
    if (!fs.existsSync(file)) {
      const fresh = emptyStore();
      writeStore(fresh);
      return fresh;
    }
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!Array.isArray(parsed.products) || !Array.isArray(parsed.sales)) return emptyStore();
    return parsed;
  } catch {
    return emptyStore();
  }
}

let cache = null;

function store() {
  if (!cache) cache = load();
  return cache;
}

function persist() {
  writeStore(store());
}

function normalizeEpc(value) {
  const epc = String(value || "")
    .replace(/\s+/g, "")
    .toUpperCase();
  if (!/^[0-9A-F]{8,64}$/.test(epc) || epc.length % 2 !== 0) {
    throw new Error("EPC must be an even-length hex string, usually 24 characters.");
  }
  return epc;
}

function listProducts() {
  return store()
    .products.slice()
    .sort((a, b) => (a.productName || "").localeCompare(b.productName || ""));
}

function getProduct(epc) {
  const key = String(epc || "").toUpperCase();
  return store().products.find((item) => item.epc === key) || null;
}

function saveProduct(input) {
  const epc = normalizeEpc(input.epc);
  const productName = String(input.productName || "").trim();
  const sku = String(input.sku || "").trim();
  const price = Number(input.price);
  if (!productName || productName.length > 80) throw new Error("Enter a product name.");
  if (sku.length > 80) throw new Error("SKU is too long.");
  if (!Number.isFinite(price) || price < 0 || price > 500000) {
    throw new Error("Enter a price in rupees.");
  }

  const data = store();
  const existing = data.products.find((item) => item.epc === epc);
  const timestamp = nowIso();
  if (existing) {
    existing.productName = productName;
    existing.sku = sku;
    existing.price = Math.round(price * 100) / 100;
    existing.sample = false;
    existing.updatedAt = timestamp;
    persist();
    return existing;
  }

  const created = {
    epc,
    productName,
    sku,
    price: Math.round(price * 100) / 100,
    sample: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  data.products.push(created);
  persist();
  return created;
}

function deleteProduct(epc) {
  const key = normalizeEpc(epc);
  const data = store();
  const before = data.products.length;
  data.products = data.products.filter((item) => item.epc !== key);
  if (data.products.length === before) throw new Error("That EPC is not registered.");
  persist();
}

function listSales() {
  return store()
    .sales.slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

function addSale(sale) {
  store().sales.push(sale);
  persist();
  return sale;
}

module.exports = {
  SEED,
  listProducts,
  getProduct,
  saveProduct,
  deleteProduct,
  listSales,
  addSale,
  normalizeEpc,
};
