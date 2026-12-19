// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { billFor, summarize, rangeReport, hubDowntimeIn, DEFAULT_TARIFF } from "../lib/energyMath.ts";

const tariff = { slabs: [{ upTo: 100, rate: 4 }, { upTo: null, rate: 6 }], fixedPerKw: 150, sanctionedKw: 2, taxPct: 10, cycleDay: 1, freeUnits: 0 };

test("the bill applies the slabs, the fixed charge and the tax on energy", () => {
  const b = billFor(150, tariff);
  assert.equal(b.energy, 100 * 4 + 50 * 6); // 700
  assert.equal(b.fixed, 300);
  assert.equal(b.tax, 70);
  assert.equal(b.total, 1070);
});

test("within the free units the bill is zero", () => {
  assert.equal(billFor(150, { ...tariff, freeUnits: 200 }).total, 0);
  assert.equal(billFor(250, { ...tariff, freeUnits: 200 }).total, billFor(250, tariff).total);
});

test("the default tariff is a complete Bescom domestic tariff", () => {
  assert.ok(DEFAULT_TARIFF.slabs.at(-1).upTo === null);
  assert.ok(billFor(120, DEFAULT_TARIFF).total > 0);
});

const H = 3_600_000;
// Local times, as the hub sees them.
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
const win = (t, wh, upSec = 600, seenSec = 600) => ({ at: t, id: "plug", wh, avgW: 0, upSec, seenSec });

test("summarize totals days, the billing cycle so far and its projection", () => {
  const windows = [];
  for (let d = 1; d <= 10; d++) for (let h = 0; h < 24; h++) for (let m = 0; m < 60; m += 10) windows.push(win(at(d, h, m), 100)); // 600 W all day = 14.4 kWh/day
  const s = summarize(windows, "plug", at(10, 23, 59), tariff);
  assert.equal(s.days.length, 30);
  assert.equal(s.days.at(-1).kwh, 14.4);
  assert.equal(s.today, 14.4);
  assert.equal(s.last7, 100.8);
  assert.equal(s.cycle.start, "2026-12-01");
  assert.equal(s.cycle.units, 144);
  assert.equal(s.cycle.projectedUnits, 446.4); // 14.4 a day over 31 days
  assert.equal(s.cycle.bill.total, billFor(144, tariff).total);
});

test("power cuts are consecutive down windows merged, ignoring blips under a minute", () => {
  const windows = [
    win(at(5, 10, 0), 50, 600),
    win(at(5, 10, 10), 20, 240), // down 6 min
    win(at(5, 10, 20), 0, 0), // down 10 min
    win(at(5, 10, 30), 40, 420), // down 3 min
    win(at(5, 10, 40), 50, 600),
    win(at(5, 10, 50), 50, 570), // a 30 s blip on its own is ignored
    win(at(6, 9, 0), 50, 300, 300), // gateway started mid-window: not a cut
  ];
  const s = summarize(windows, "plug", at(6, 12), tariff);
  assert.equal(s.cuts.length, 1);
  assert.equal(s.cuts[0].minutes, 19);
  assert.equal(s.cuts[0].start, at(5, 10, 10));
});

test("the projection counts from when recording started, if that was mid-cycle", () => {
  const windows = [];
  for (let d = 11; d <= 20; d++) for (let h = 0; h < 24; h++) for (let m = 0; m < 60; m += 10) windows.push(win(at(d, h, m), 100));
  const s = summarize(windows, "plug", at(21, 0), tariff);
  assert.equal(s.cycle.units, 144);
  assert.equal(s.cycle.projectedUnits, 446.4); // still 14.4 a day over 31 days
});

test("a time range gives its units, one bar per day, and a cost with monthly charges scaled to its length", () => {
  const windows = [];
  for (let d = 1; d <= 20; d++) for (let h = 0; h < 24; h++) for (let m = 0; m < 60; m += 10) windows.push(win(at(d, h, m), 100));
  const r = rangeReport(windows, "plug", at(5, 0), at(8, 0), tariff);
  assert.deepEqual(r.days.map((d) => d.date), ["2026-12-05", "2026-12-06", "2026-12-07"]);
  assert.equal(r.units, 43.2);
  // 3 of 30 days: slab limit 10 units, fixed 30, free units scaled the same way
  assert.deepEqual(r.bill, billFor(43.2, tariff, 3 / 30));
  assert.equal(r.bill.energy, 239.2); // 10 at 4 + 33.2 at 6
  assert.equal(r.bill.fixed, 30);
});

test("the last 24 hours span two calendar days and count only windows inside", () => {
  const windows = [];
  for (let d = 1; d <= 20; d++) for (let h = 0; h < 24; h++) for (let m = 0; m < 60; m += 10) windows.push(win(at(d, h, m), 100));
  const r = rangeReport(windows, "plug", at(19, 12), at(20, 12), tariff);
  assert.equal(r.days.length, 2);
  assert.equal(r.units, 14.4);
  assert.equal(r.bill.fixed, 10); // one day of a 300-a-month fixed charge
});

test("the default tariff is Bescom's FY 2026-27 domestic rate", () => {
  assert.deepEqual(DEFAULT_TARIFF.slabs, [{ upTo: null, rate: 6.15 }]);
  assert.equal(DEFAULT_TARIFF.fixedPerKw, 150);
});

test("a range carries wattage and voltage over time, thinned out for long ranges", () => {
  const windows = [];
  for (let d = 1; d <= 10; d++) for (let h = 0; h < 24; h++) for (let m = 0; m < 60; m += 10)
    windows.push({ ...win(at(d, h, m), 100), avgW: 600, maxW: 900, avgV: 230, minV: 220, maxV: 240 });
  const short = rangeReport(windows, "plug", at(5, 0), at(5, 2), tariff);
  assert.equal(short.series.length, 12); // every 10-minute window
  assert.deepEqual(short.series[0], { at: at(5, 0), w: 600, maxW: 900, v: 230, minV: 220, maxV: 240 });
  const long = rangeReport(windows, "plug", at(1, 0), at(11, 0), tariff);
  assert.ok(long.series.length <= 300 && long.series.length >= 100, `got ${long.series.length}`);
  assert.equal(long.series[0].w, 600);
  assert.equal(long.series[0].maxV, 240);
});

test("power cuts come from the exact drop and return times, with time on grid and on battery", () => {
  const windows = [];
  for (let h = 0; h < 24; h++) for (let m = 0; m < 60; m += 10) windows.push(win(at(5, h, m), 100, h === 10 && m < 30 ? 0 : 600));
  const events = [
    { at: at(5, 10, 0), id: "plug", up: false },
    { at: at(5, 10, 30), id: "plug", up: true },
    { at: at(5, 23, 50), id: "plug", up: false }, // still out at the end of the range
  ];
  const r = rangeReport(windows, "plug", at(5, 0), at(6, 0), tariff, events);
  assert.deepEqual(r.power.cuts, [
    { start: at(5, 23, 50), end: null, minutes: 10 },
    { start: at(5, 10, 0), end: at(5, 10, 30), minutes: 30 },
  ]);
  assert.equal(r.power.longestMin, 30);
  assert.equal(r.power.batterySec, 40 * 60, "both cuts, the last one up to the end of the range");
  assert.equal(r.power.gridSec, 24 * 3600 - 40 * 60);
});

test("time on battery is the length of the cuts, not the gateway's late count in the 10-minute windows", () => {
  // A 69 s cut: the gateway only declares it a minute in, so its window shows just 5 s down.
  const windows = [win(at(5, 16, 20), 100, 595)];
  const events = [
    { at: at(5, 16, 25) + 54_000, id: "plug", up: false },
    { at: at(5, 16, 27) + 3_000, id: "plug", up: true },
  ];
  const r = rangeReport(windows, "plug", at(5, 16, 20), at(5, 16, 30), tariff, events);
  assert.equal(r.power.batterySec, 69);
  assert.equal(r.power.gridSec, 600 - 69);
});

test("hub outages in a range, newest first, with how long the machine was off", () => {
  const list = [
    { down: at(2, 10), up: at(2, 10, 30), back: at(2, 10, 31) },
    { down: at(5, 23, 50), up: at(6, 0, 20), back: at(6, 0, 21) }, // crosses into the range's start
    { down: at(9, 8), up: at(9, 9), back: at(9, 9, 1) }, // after the range
  ];
  assert.deepEqual(hubDowntimeIn(list, at(6, 0), at(8, 0)), [{ down: at(5, 23, 50), up: at(6, 0, 20), back: at(6, 0, 21), minutes: 30 }]);
  assert.equal(hubDowntimeIn(list, at(1, 0), at(10, 0)).length, 3);
  assert.equal(hubDowntimeIn(list, at(1, 0), at(10, 0))[0].down, at(9, 8));
});

test("voltage events are clipped to the range, newest first", async () => {
  const { qualityIn } = await import("../lib/energyMath.ts");
  const list = [
    { type: "low", start: 100, end: 300, extremeV: 190 },
    { type: "sag", start: 500, end: 520, extremeV: 205 },
    { type: "high", start: 900, end: 1200, extremeV: 260 },
    { type: "low", start: 1300, end: 1400, extremeV: 195 },
  ];
  assert.deepEqual(qualityIn(list, 200, 1000), [
    { type: "high", start: 900, end: 1000, extremeV: 260 },
    { type: "sag", start: 500, end: 520, extremeV: 205 },
    { type: "low", start: 200, end: 300, extremeV: 190 },
  ]);
});
