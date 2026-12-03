const assert = require("node:assert/strict");
const { buildReport, unwrapReport } = require("../lib/hidReader");

const frame = Buffer.from("7CFFFF823200D2", "hex");

const md = buildReport(frame, "md", 65);
assert.equal(md.length, 65);
assert.equal(md[0], 0);
assert.equal(md[1], frame.length);
assert.deepEqual(Buffer.from(md.slice(2, 2 + frame.length)), frame);
assert.deepEqual(unwrapReport(Buffer.from(md), "md"), frame);

const ad = buildReport(frame, "ad", 65);
assert.equal(ad[1], 0x81);
assert.equal(ad[2], frame.length);
const adIn = Buffer.alloc(65);
adIn[1] = 0x82;
adIn[2] = frame.length;
frame.copy(adIn, 3);
assert.deepEqual(unwrapReport(adIn, "ad"), frame);

const stripped = Buffer.concat([Buffer.from([frame.length]), frame]);
assert.deepEqual(unwrapReport(stripped, "md"), frame);

console.log("HID reports match the RFID Demo USB layout.");
