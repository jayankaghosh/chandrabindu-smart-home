// Energy totals, power cuts and the electricity bill, from the gateway's
// 10-minute energy windows (data/energy/*.jsonl). No imports, so it can be tested directly.

export type EnergyWindow = {
  at: number;
  id: string;
  wh: number;
  avgW: number;
  upSec: number;
  seenSec: number;
  maxW?: number;
  avgV?: number;
  minV?: number;
  maxV?: number;
};
/** The plug dropping off (the power went) or coming back, from data/energy/power-*.jsonl. */
export type PowerEvent = { at: number; id: string; up: boolean };
export type SeriesPoint = { at: number; w: number; maxW: number; v: number | null; minV: number | null; maxV: number | null };

const MAX_POINTS = 300;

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

/** Units and cost between two times (ms), wattage and voltage over time, and power cuts. Monthly charges are scaled to the span, counting a month as 30 days. */
export function rangeReport(windows: EnergyWindow[], id: string, from: number, to: number, t: Tariff, events: PowerEvent[] = []) {
  const mine = windows.filter((w) => w.id === id && w.at >= from && w.at < to).sort((a, b) => a.at - b.at);
  const byDay = new Map<string, number>();
  for (const w of mine) byDay.set(dayKey(w.at), (byDay.get(dayKey(w.at)) ?? 0) + w.wh);
  const days: { date: string; kwh: number }[] = [];
  for (let d = midnight(from); d < to; d = midnight(d + DAY + DAY / 2)) {
    days.push({ date: dayKey(d), kwh: r2((byDay.get(dayKey(d)) ?? 0) / 1000) });
  }
  const units = r2(days.reduce((s, d) => s + d.kwh, 0));

  // Wattage and voltage over time: every window, or buckets of them averaged (by time up) for long ranges.
  const size = Math.ceil(mine.length / MAX_POINTS) || 1;
  const series: SeriesPoint[] = [];
  for (let i = 0; i < mine.length; i += size) {
    const b = mine.slice(i, i + size);
    const up = b.reduce((s, w) => s + w.upSec, 0);
    const withV = b.filter((w) => w.avgV != null && w.upSec > 0);
    const vUp = withV.reduce((s, w) => s + w.upSec, 0);
    series.push({
      at: b[0].at,
      w: up ? Math.round(b.reduce((s, w) => s + w.avgW * w.upSec, 0) / up) : 0,
      maxW: Math.max(0, ...b.map((w) => w.maxW ?? w.avgW)),
      v: vUp ? Math.round(withV.reduce((s, w) => s + w.avgV! * w.upSec, 0) / vUp) : null,
      minV: withV.length ? Math.min(...withV.map((w) => w.minV ?? w.avgV!)) : null,
      maxV: withV.length ? Math.max(...withV.map((w) => w.maxV ?? w.avgV!)) : null,
    });
  }

  // Power cuts from the exact drop/return times; a cut still going runs to the end of the range.
  const cuts: { start: number; end: number | null; minutes: number }[] = [];
  let down: number | null = null;
  for (const e of events.filter((e) => e.id === id && e.at < to).sort((a, b) => a.at - b.at)) {
    if (!e.up && down === null) down = e.at;
    else if (e.up && down !== null) {
      if (e.at > from) cuts.push({ start: down, end: e.at, minutes: Math.round((e.at - down) / 60_000) });
      down = null;
    }
  }
  if (down !== null) cuts.push({ start: down, end: null, minutes: Math.round((to - down) / 60_000) });
  cuts.reverse();

  // Time on battery from the exact cut times when there are any: the windows only count a cut once the
  // gateway has declared it, about a minute after the power went. Older months without events use the windows.
  const seenSec = mine.reduce((s, w) => s + w.seenSec, 0);
  const hasEvents = events.some((e) => e.id === id);
  const batterySec = hasEvents
    ? Math.round(cuts.reduce((s, c) => s + Math.max(0, Math.min(c.end ?? to, to) - Math.max(c.start, from)), 0) / 1000)
    : mine.reduce((s, w) => s + Math.max(0, w.seenSec - w.upSec), 0);

  return {
    from,
    to,
    days,
    units,
    bill: billFor(units, t, (to - from) / (30 * DAY)),
    series,
    power: {
      gridSec: hasEvents ? Math.max(0, seenSec - batterySec) : mine.reduce((s, w) => s + w.upSec, 0),
      batterySec,
      cuts,
      longestMin: Math.max(0, ...cuts.map((c) => c.minutes)),
    },
  };
}

/** The hub machine going down and coming back, from data/hub/downtime.jsonl. */
export type HubOutage = { down: number; up: number; back: number };

/** Hub outages overlapping a range, newest first, with how long the machine was off. */
export function hubDowntimeIn(list: HubOutage[], from: number, to: number) {
  return list
    .filter((o) => o.up > from && o.down < to)
    .sort((a, b) => b.down - a.down)
    .map((o) => ({ ...o, minutes: Math.round((o.up - o.down) / 60_000) }));
}

/** A voltage problem on the mains, from the gateway's data/energy/quality-*.jsonl. */
export type QualityEvent = { type: "low" | "high" | "sag"; start: number; end: number; extremeV: number };

/** Voltage problems overlapping a range, clipped to it, newest first. */
export function qualityIn(list: QualityEvent[], from: number, to: number): QualityEvent[] {
  return list
    .filter((e) => e.end > from && e.start < to)
    .map((e) => ({ ...e, start: Math.max(e.start, from), end: Math.min(e.end, to) }))
    .sort((a, b) => b.start - a.start);
}
