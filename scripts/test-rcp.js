const assert = require("assert");
const rcp = require("../lib/rcp");

function fromHex(text) {
  return Buffer.from(text.replace(/\s+/g, ""), "hex");
}

const packets = [
  {
    hex: "CC FF FF 20 05 10 00 30 00 E2 00 00 1C 76 11 02 31 06 00 DE B7 BB C3",
    epc: "E200001C761102310600DEB7",
    rssi: -52,
    pc: "3000",
  },
  {
    hex: "CC FF FF 20 05 10 00 30 00 E2 80 69 15 00 00 50 1D A9 12 11 EA BC 12",
    epc: "E28069150000501DA91211EA",
    rssi: -51,
    pc: "3000",
  },
  {
    hex: "CC FF FF 20 05 10 00 30 00 E2 80 69 15 00 00 40 1D A9 12 15 EA BE 1C",
    epc: "E28069150000401DA91215EA",
    rssi: -49,
    pc: "3000",
  },
  {
    hex: "CC FF FF 20 05 10 00 30 00 E2 80 69 15 00 00 40 1D A9 12 15 EA BC 1E",
    epc: "E28069150000401DA91215EA",
    rssi: -51,
    pc: "3000",
  },
];

const parser = rcp.createParser();
for (const packet of packets) {
  const [event] = parser.push(fromHex(packet.hex));
  assert.strictEqual(event.type, "tag", packet.hex);
  assert.strictEqual(event.epc, packet.epc);
  assert.strictEqual(event.rssi, packet.rssi);
  assert.strictEqual(event.pc, packet.pc);
  assert.strictEqual(event.antenna, 0);
}

const split = rcp.createParser();
const bytes = fromHex(packets[1].hex);
assert.deepStrictEqual(split.push(bytes.subarray(0, 7)), []);
const [reassembled] = split.push(bytes.subarray(7));
assert.strictEqual(reassembled.epc, packets[1].epc);

assert.strictEqual(rcp.toHex(rcp.identifyMultipleFrame()), "7C FF FF 11 32 00 43");
assert.strictEqual(rcp.toHex(rcp.getInfoFrame()), "7C FF FF 82 32 00 D2");
assert.strictEqual(rcp.toHex(rcp.getParamsFrame()), "7C FF FF 81 32 00 D3");

const noise = rcp.createParser();
const messy = Buffer.concat([Buffer.from([0x00, 0xcc, 0x11]), fromHex(packets[0].hex)]);
let recovered = noise.push(messy).filter((event) => event.type === "tag");
if (!recovered.length) recovered = noise.stall().filter((event) => event.type === "tag");
assert.strictEqual(recovered.length, 1);
assert.strictEqual(recovered[0].epc, packets[0].epc);

console.log("RCP parser matches the QW0A demo frames.");
