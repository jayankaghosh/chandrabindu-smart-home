// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";

const { historyText, switchesText, clampHours, parseFetch } = await import("../lib/homeDataText.ts");

const H = 3600_000;
const to = Date.UTC(2026, 11, 20, 12);
const from = to - 72 * H;
const report = {
  isMains: true,
  cycle: { start: "2026-12-01", end: "2026-12-31", units: 210.5, projectedUnits: 330, bill: { total: 1500 }, projectedBill: { total: 2300 } },
  range: {
    from,
    to,
    units: 31.4,
    bill: { total: 260.75 },
    series: [
      { at: from, w: 400, maxW: 900, v: 228, minV: 221, maxV: 236 },
      { at: from + H, w: 600, maxW: 2100, v: 232, minV: 199, maxV: 241 },
      { at: from + 2 * H, w: 0, maxW: 0, v: null, minV: null, maxV: null },
    ],
    power: {
      gridSec: 70 * 3600,
      batterySec: 2 * 3600,
      longestMin: 75,
      cuts: [
        { start: to - 5 * H, end: to - 5 * H + 45 * 60_000, minutes: 45 },
        { start: to - 30 * H, end: to - 30 * H + 75 * 60_000, minutes: 75 },
      ],
    },
  },
};

test("history gives units, bill, cuts, battery time, wattage and voltage for the range", () => {
  const t = historyText(report, [{ type: "low", start: from, end: from + 60_000, extremeV: 190 }], [], 72);
  assert.match(t, /last 3 days/i);
  assert.match(t, /31\.4 units/);
  assert.match(t, /₹260\.75/);
  assert.match(t, /2 power cuts/);
  assert.match(t, /longest 75 min/);
  assert.match(t, /2 h 0 min on battery/);
  assert.match(t, /average 500 W/);
  assert.match(t, /peak 2100 W/);
  assert.match(t, /lowest 199 V/);
  assert.match(t, /highest 241 V/);
  assert.match(t, /1 voltage problem/);
  assert.match(t, /210\.5 units so far/);
  assert.match(t, /₹2300/);
});

test("history with no cuts says so, and a missing plug is explained", () => {
  const calm = { ...report, range: { ...report.range, power: { gridSec: 1, batterySec: 0, longestMin: 0, cuts: [] } } };
  assert.match(historyText(calm, [], [], 24), /No power cuts/);
  assert.match(historyText(null, [], [], 24), /no power-monitoring plug/i);
});

test("a cut still going is called out", () => {
  const live = { ...report, range: { ...report.range, power: { gridSec: 1, batterySec: 600, longestMin: 10, cuts: [{ start: to - 600_000, end: null, minutes: 10 }] } } };
  assert.match(historyText(live, [], [], 24), /still going/i);
});

test("switches lists the costliest first with on-time, watts and cost, and the unmetered rest", () => {
  const cost = {
    rooms: [
      { name: "Hall", kwh: 2, cost: 14, switches: [{ deviceName: "Hall panel", name: "AC", onMs: 3 * H, watts: 650, kwh: 1.95, cost: 13.6, learning: false }] },
      { name: "Kitchen", kwh: 0.1, cost: 0.7, switches: [{ deviceName: "Kitchen panel", name: "Light", onMs: 90 * 60_000, watts: null, kwh: 0, cost: 0, learning: true }] },
    ],
    switchesKwh: 2.05,
    switchesCost: 14.3,
    other: { kwh: 5.1, cost: 35.2 },
  };
  const t = switchesText(cost, 24);
  assert.ok(t.indexOf("AC") < t.indexOf("Light"));
  assert.match(t, /Hall · AC: on 3 h 0 min, about 650 W, 1\.95 units, ₹13\.6/);
  assert.match(t, /Kitchen · Light: on 1 h 30 min, wattage still being learned/);
  assert.match(t, /5\.1 units \(₹35\.2\)/);
});

test("hours are clamped to 1 h .. 62 days, defaulting to 24", () => {
  assert.equal(clampHours(undefined), 24);
  assert.equal(clampHours("abc"), 24);
  assert.equal(clampHours(0), 1);
  assert.equal(clampHours(5000), 62 * 24);
  assert.equal(clampHours(48), 48);
});

test("parseFetch keeps known topics only, at most 3, with clamped hours", () => {
  assert.deepEqual(parseFetch([{ topic: "power_now" }, { topic: "power_history", hours: 9999 }, { topic: "rm -rf" }, "switch_usage"]), [
    { topic: "power_now", hours: 24 },
    { topic: "power_history", hours: 62 * 24 },
    { topic: "switch_usage", hours: 24 },
  ]);
  assert.deepEqual(parseFetch("nope"), []);
  assert.equal(parseFetch(Array(9).fill({ topic: "power_now" })).length, 3);
});

test("what's on lists exactly the controls that are on, by room, plus panels that aren't answering", async () => {
  const { whatsOnText } = await import("../lib/homeDataText.ts");
  const { whatsOn, offlineDevices } = await import("../lib/onCount.ts");
  const rooms = [
    { id: "mbr", name: "MBR", devices: [
      { id: "d1", name: "Bedside", functions: [
        { code: "switch_1", name: "Lamp", type: "Boolean" },
        { code: "switch_2", name: "Striplight", type: "Boolean" },
        { code: "child_lock", name: "Lock", type: "Boolean" },
      ] },
      { id: "d2", name: "Fan", functions: [{ code: "fan_speed", name: "Fan", type: "Enum", range: ["0", "25", "50", "100"] }] },
    ] },
    { id: "lr", name: "Living Room", devices: [
      { id: "d3", name: "Main", functions: [{ code: "switch_1", name: "Internet", type: "Boolean", protected: true }] },
      { id: "d4", name: "TV unit", functions: [{ code: "switch_1", name: "TV", type: "Boolean" }] },
    ] },
  ];
  const status = {
    d1: { reachable: true, values: { switch_1: true, switch_2: false, child_lock: true } },
    d2: { reachable: true, values: { fan_speed: "50" } },
    d3: { reachable: true, values: { switch_1: true } },
    d4: { reachable: false, values: {} },
  };
  const text = whatsOnText(whatsOn(rooms, status), offlineDevices(rooms, status));
  assert.match(text, /On right now \(2\)/);
  assert.match(text, /MBR: Bedside · Lamp; Fan at 50%/);
  assert.doesNotMatch(text, /Striplight|Internet|Lock/);
  assert.match(text, /Everything else is off/);
  assert.match(text, /Not answering.*Living Room: TV unit/);
  assert.equal(whatsOnText([], []), "Nothing is on right now. (Protected always-on switches are not counted.)");
});
