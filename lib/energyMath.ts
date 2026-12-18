// Energy totals, power cuts and the electricity bill, from the gateway's
// 10-minute energy windows (data/energy/*.jsonl). No imports, so it can be tested directly.

export type EnergyWindow = { at: number; id: string; wh: number; avgW: number; upSec: number; seenSec: number };

/** A slab applies to units up to `upTo` (cumulative); the last slab has upTo null. */
export type Tariff = {
  slabs: { upTo: number | null; rate: number }[];
  fixedPerKw: number;
  sanctionedKw: number;
  taxPct: number;
  /** Day of the month the meter is read; the billing cycle starts then. */
  cycleDay: number;
  /** Gruha Jyothi style: a bill within this many units is zero. 0 = off. */
  freeUnits: number;
};

// Bescom domestic (LT-2a), FY 2026-27 (KERC order of 27 March 2025): one rate
// of ₹5.80 a unit plus the 35 paise pension and gratuity surcharge, ₹150 per kW.
// Sanctioned load, meter day and free units come from the house's own bill.
export const DEFAULT_TARIFF: Tariff = {
  slabs: [{ upTo: null, rate: 6.15 }],
  fixedPerKw: 150,
  sanctionedKw: 3,
  taxPct: 9,
  cycleDay: 1,
  freeUnits: 0,
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** `months` scales the monthly parts (slab limits, fixed charge, free units) for a shorter or longer span. */
export function billFor(units: number, t: Tariff, months = 1) {
  let energy = 0;
  let from = 0;
  for (const s of t.slabs) {
    const to = s.upTo === null ? Infinity : s.upTo * months;
    if (units > from) energy += (Math.min(units, to) - from) * s.rate;
    from = to;
  }
  energy = r2(energy);
  const fixed = r2(t.fixedPerKw * t.sanctionedKw * months);
  const tax = r2((energy * t.taxPct) / 100);
  const free = t.freeUnits > 0 && units <= t.freeUnits * months;
  return { energy, fixed, tax, total: free ? 0 : r2(energy + fixed + tax), free };
}

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const midnight = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
// The cycle day in a given month, clamped to the month's length.
const cycleStartIn = (y: number, m: number, day: number) =>
  new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate())).getTime();

export function summarize(windows: EnergyWindow[], id: string, now: number, t: Tariff) {
  const mine = windows.filter((w) => w.id === id && w.at <= now).sort((a, b) => a.at - b.at);

  const byDay = new Map<string, { wh: number; downSec: number }>();
  for (const w of mine) {
    const k = dayKey(w.at);
    const d = byDay.get(k) ?? { wh: 0, downSec: 0 };
    d.wh += w.wh;
    d.downSec += Math.max(0, w.seenSec - w.upSec);
    byDay.set(k, d);
  }
  const today0 = midnight(now);
  const days = Array.from({ length: 30 }, (_, i) => {
    const date = dayKey(today0 - (29 - i) * DAY + DAY / 2);
    const d = byDay.get(date);
    return { date, kwh: r2((d?.wh ?? 0) / 1000), downMin: Math.round((d?.downSec ?? 0) / 60) };
  });
  const sum = (n: number) => r2(days.slice(-n).reduce((a, d) => a + d.kwh, 0));

  // Billing cycle: from the latest cycle day up to now.
  const nd = new Date(now);
  let start = cycleStartIn(nd.getFullYear(), nd.getMonth(), t.cycleDay);
  if (start > now) start = cycleStartIn(nd.getFullYear(), nd.getMonth() - 1, t.cycleDay);
  const sd = new Date(start);
  const next = cycleStartIn(sd.getFullYear(), sd.getMonth() + 1, t.cycleDay);
  const inCycle = mine.filter((w) => w.at >= start);
  const units = r2(inCycle.reduce((a, w) => a + w.wh, 0) / 1000);
  // Project from when recording started, if that was after the cycle began.
  const elapsed = Math.max(now - (inCycle[0]?.at ?? start), 1);
  const projectedUnits = Math.round(((units * (next - start)) / elapsed) * 10) / 10;

  // Power cuts: consecutive windows with downtime, merged; blips under a minute dropped.
  const cuts: { start: number; minutes: number }[] = [];
  let cur: { start: number; downSec: number; lastAt: number } | null = null;
  const close = () => {
    if (cur && cur.downSec >= 60) cuts.push({ start: cur.start, minutes: Math.round(cur.downSec / 60) });
    cur = null;
  };
  for (const w of mine) {
    const down = Math.max(0, w.seenSec - w.upSec);
    if (down === 0) {
      close();
      continue;
    }
    if (cur && w.at - cur.lastAt <= 600_000) {
      cur.downSec += down;
      cur.lastAt = w.at;
    } else {
      close();
      cur = { start: w.at, downSec: down, lastAt: w.at };
    }
  }
  close();

  return {
    days,
    today: sum(1),
    last7: sum(7),
    last30: sum(30),
    cycle: {
      start: dayKey(start),
      end: dayKey(next - DAY / 2),
      units,
      projectedUnits,
      bill: billFor(units, t),
      projectedBill: billFor(projectedUnits, t),
    },
    cuts: cuts.filter((c) => c.start >= today0 - 29 * DAY).reverse(),
  };
}

const parseDay = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day).getTime();
};

/** Units and cost between two dates (YYYY-MM-DD, both included, up to today). Monthly charges count as 30-day months. */
export function rangeReport(windows: EnergyWindow[], id: string, fromDay: string, toDay: string, now: number, t: Tariff) {
  let a = parseDay(fromDay);
  let b = parseDay(toDay);
  if (a > b) [a, b] = [b, a];
  b = Math.min(b, midnight(now));
  a = Math.min(a, b);
  const end = b + DAY + DAY / 2; // through the end of the last day, safe across DST
  const byDay = new Map<string, number>();
  for (const w of windows) {
    if (w.id !== id || w.at < a || w.at >= midnight(end)) continue;
    const k = dayKey(w.at);
    byDay.set(k, (byDay.get(k) ?? 0) + w.wh);
  }
  const days: { date: string; kwh: number }[] = [];
  for (let t0 = a; t0 <= b; t0 = midnight(t0 + DAY + DAY / 2)) days.push({ date: dayKey(t0), kwh: r2((byDay.get(dayKey(t0)) ?? 0) / 1000) });
  const units = r2(days.reduce((s, d) => s + d.kwh, 0));
  return { from: dayKey(a), to: dayKey(b), days, units, bill: billFor(units, t, days.length / 30) };
}
