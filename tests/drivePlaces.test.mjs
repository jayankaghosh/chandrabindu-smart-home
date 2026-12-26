import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "drive-places-"));
process.chdir(dir);
const { mergePlaces } = await import(new URL("../lib/drivePlaces.ts", import.meta.url));
const NOW = 1_000_000;

test("two devices end up with the same places, the one saved last", () => {
  mergePlaces("mia", { films: { "Theatre/a.mkv": "50000:900000:100", "Theatre/b.mkv": "60000:900000:300" } }, NOW);
  const got = mergePlaces("Mia", { films: { "Theatre/a.mkv": "70000:900000:200", "Theatre/b.mkv": "10:900000:299" }, series: { "Theatre/Lost": "5:9:400:Theatre/Lost/S1: E1.mkv" } }, NOW);
  assert.deepEqual(got, { films: { "Theatre/a.mkv": "70000:900000:200", "Theatre/b.mkv": "60000:900000:300" }, series: { "Theatre/Lost": "5:9:400:Theatre/Lost/S1: E1.mkv" } });
  assert.deepEqual(mergePlaces("mia", {}, NOW), got);
  assert.deepEqual(mergePlaces("dad", {}, NOW), { films: {}, series: {} });
});

test("a clock that runs ahead can't win for ever, and old places without a time lose", () => {
  assert.equal(mergePlaces("kim", { films: { a: "1:9:99999999" }, series: { s: "1:9:99999999:x" } }, NOW).series["Theatre/s"], `1:9:${NOW}:Theatre/x`);
  assert.equal(mergePlaces("kim", { films: { a: "2:9:1000001" } }, NOW + 5).films["Theatre/a"], "2:9:1000001");
  assert.equal(mergePlaces("kim", { films: { a: "3:9" } }, NOW + 5).films["Theatre/a"], "2:9:1000001");
});

test("nonsense is left out, and nothing is written when nothing changed", () => {
  const bad = { films: { a: 5, b: "x", c: "1:2:3:4", "": "1:2:3", ["k".repeat(1025)]: "1:2:3" }, series: "no" };
  assert.deepEqual(mergePlaces("lee", bad, NOW), { films: {}, series: {} });
  assert.ok(!fs.existsSync(path.join(dir, "data/drivePlaces/lee.json")));
});

test("only the newest are kept", () => {
  const films = Object.fromEntries(Array.from({ length: 3005 }, (_, i) => [`f${i}`, `1:2:${i}`]));
  const got = mergePlaces("max", { films }, NOW).films;
  assert.equal(Object.keys(got).length, 3000);
  assert.ok(!got["Theatre/f4"] && got["Theatre/f5"] && got["Theatre/f3004"]);
});

test("places from before the films moved into Theatre/ come along, the latest winning", () => {
  fs.writeFileSync(path.join(dir, "data/drivePlaces/ann.json"), JSON.stringify({ films: { "A/a.mkv": "5:9:100", "Theatre/A/a.mkv": "7:9:200", "B/b.mkv": "1:9:50" }, series: { Lost: "5:9:400:Lost/1.mkv" } }));
  assert.deepEqual(mergePlaces("ann", { films: { "B/b.mkv": "2:9:60" } }, NOW),
    { films: { "Theatre/A/a.mkv": "7:9:200", "Theatre/B/b.mkv": "2:9:60" }, series: { "Theatre/Lost": "5:9:400:Theatre/Lost/1.mkv" } });
});

test("a film or series taken out of Continue watching stays out on every device", () => {
  mergePlaces("zoe", { films: { "Theatre/a.mkv": "50000:900000:100" }, series: { "Theatre/Lost": "5:9:100:Theatre/Lost/1.mkv" } }, NOW);
  const gone = { films: { "Theatre/a.mkv": "0:0:200" }, series: { "Theatre/Lost": "0:0:200:Theatre/Lost/1.mkv" } };
  assert.deepEqual(mergePlaces("zoe", gone, NOW), gone);
  assert.deepEqual(mergePlaces("zoe", { films: { "Theatre/a.mkv": "50000:900000:100" } }, NOW), gone);
});
