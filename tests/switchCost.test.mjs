// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { estimates, levelDurations, switchCostReport, usingNow, median, LEARN_MIN } from "../lib/switchCost.ts";

const H = 3_600_000;

test("the estimate is the median of the readings, and learning until there are enough", () => {
  assert.equal(median([5, 1, 100, 3]), 4);
  const est = estimates({ readings: { "a::switch_1": [60, 58, 500, 61], "b::switch_1": [40, 41, 39, 40, 200] } });
  assert.equal(LEARN_MIN, 5);
  assert.deepEqual(est["a::switch_1"], { watts: 60.5, source: "learning", count: 4 });
  assert.deepEqual(est["b::switch_1"], { watts: 40, source: "learned", count: 5 });
});

test("a manual wattage overrides the learned estimate", () => {
  const est = estimates({ readings: { "a::switch_1": [60, 60, 60, 60, 60] }, manual: { "a::switch_1": 75, "c::switch_2": 9 } });
  assert.deepEqual(est["a::switch_1"], { watts: 75, source: "manual", count: 5 });
  assert.deepEqual(est["c::switch_2"], { watts: 9, source: "manual", count: 0 });
});

test("fan time is split by speed, starting from the speed before the first change", () => {
  const ev = [
    { deviceId: "f", code: "fan_1", value: "100", prev: "50", at: 2 * H },
    { deviceId: "f", code: "fan_1", value: "0", prev: "100", at: 3 * H },
  ];
  const d = levelDurations(ev, 0, 4 * H);
  assert.deepEqual(d.get("f::fan_1"), { 50: 2 * H, 100: H });
});

const controls = [
  { roomId: "k", roomName: "Kitchen", deviceId: "p1", deviceName: "Panel", code: "switch_1", name: "Light", onMs: 10 * H },
  { roomId: "k", roomName: "Kitchen", deviceId: "p1", deviceName: "Panel", code: "switch_2", name: "Spot", onMs: 2 * H },
  { roomId: "b", roomName: "Bedroom", deviceId: "f", deviceName: "Fan", code: "fan_1", name: "Fan", onMs: 3 * H, levels: { 50: 2 * H, 100: H } },
  { roomId: "b", roomName: "Bedroom", deviceId: "p2", deviceName: "Panel", code: "switch_1", name: "Lamp", onMs: 5 * H },
];
const est = {
  "p1::switch_1": { watts: 100, source: "learned", count: 9 },
  "p1::switch_2": { watts: 50, source: "learning", count: 2 },
  "f::fan_1::50": { watts: 40, source: "learned", count: 6 },
  "f::fan_1::100": { watts: 70, source: "learned", count: 6 },
};

test("each switch costs its on-time times its wattage, grouped by room and sorted by cost", () => {
  const r = switchCostReport(controls, est, 10, 5);
  assert.deepEqual(r.rooms.map((x) => x.name), ["Kitchen", "Bedroom"]);
  const [kitchen, bedroom] = r.rooms;
  assert.equal(kitchen.kwh, 1.1); // 1 kWh + 0.1 kWh
  assert.equal(kitchen.cost, 11);
  assert.equal(kitchen.switches[0].code, "switch_1");
  assert.equal(kitchen.switches[1].learning, true);
  // Fan: 2 h at 40 W + 1 h at 70 W = 0.15 kWh. The lamp has no wattage yet: listed, not counted.
  assert.equal(bedroom.kwh, 0.15);
  assert.equal(bedroom.switches[0].code, "fan_1");
  assert.equal(bedroom.switches[1].watts, null);
  assert.equal(r.switchesKwh, 1.25);
  assert.deepEqual(r.other, { kwh: 3.75, cost: 37.5 });
});

test("a fan speed with no reading yet uses the fan's average wattage, and says so", () => {
  const r = switchCostReport([{ ...controls[2], levels: { 75: H } }], est, 10, null);
  const fan = r.rooms[0].switches[0];
  assert.equal(fan.kwh, 0.055);
  assert.equal(fan.averaged, true);
  assert.equal(r.other, null); // nothing measured
});

test("Other is never negative when the switches add up to more than was measured", () => {
  const r = switchCostReport(controls, est, 10, 0.5);
  assert.deepEqual(r.other, { kwh: 0, cost: 0 });
});

test("using now adds up the controls that are on, and the rest of the mains reading is other", () => {
  const status = {
    p1: { values: { switch_1: true, switch_2: false } },
    f: { values: { fan_1: "100" } },
    p2: { values: { switch_1: true } }, // no wattage yet
    mains: { values: { switch_1: true } },
  };
  assert.deepEqual(usingNow(status, est, "mains", 150), { watts: 170, unknown: 1, other: 0 });
  assert.deepEqual(usingNow(status, est, "mains", 400), { watts: 170, unknown: 1, other: 230 });
});
