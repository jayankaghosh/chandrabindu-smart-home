import test from "node:test";
import assert from "node:assert/strict";
import { describeMains } from "../lib/powerReadings.ts";

const fns = [
  { code: "cur_power", scale: 1, unit: "W" },
  { code: "cur_voltage", scale: 1, unit: "V" },
  { code: "cur_current", unit: "mA" },
];

test("a reachable mains plug means the house is on grid, with its readings", () => {
  const s = describeMains("Mains", fns, { cur_power: 4125, cur_voltage: 2384, cur_current: 1800 });
  assert.match(s, /ON GRID/);
  assert.match(s, /413 W/);
  assert.match(s, /238 V/);
  assert.match(s, /1\.80 A/);
});

test("an unreachable mains plug means the grid is out and the house is on the inverter", () => {
  const s = describeMains("Mains", fns, null);
  assert.match(s, /OUT/);
  assert.match(s, /inverter/);
});
