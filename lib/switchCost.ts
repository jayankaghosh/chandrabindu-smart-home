// What each switch draws and costs, from the gateway's learned readings
// (data/wattage.json, see device-gateway/src/wattage.js) and the on/off history.
// No imports, so it can be tested directly. Keys are "deviceId::code", and
// "deviceId::code::speed" for a fan's speeds.

/** An estimate needs this many clean readings before it stops being "learning". */
export const LEARN_MIN = 5;

export type WattageFile = { readings?: Record<string, number[]>; manual?: Record<string, number> };
export type Estimate = { watts: number | null; source: "manual" | "learned" | "learning"; count: number };

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r2 = (n: number) => Math.round(n * 100) / 100;

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function estimates(file: WattageFile): Record<string, Estimate> {
  const readings = file.readings ?? {};
  const manual = file.manual ?? {};
  const out: Record<string, Estimate> = {};
  for (const key of new Set([...Object.keys(readings), ...Object.keys(manual)])) {
    const xs = (readings[key] ?? []).filter((x) => typeof x === "number" && Number.isFinite(x));
    const count = xs.length;
    if (typeof manual[key] === "number") out[key] = { watts: manual[key], source: "manual", count };
    else out[key] = { watts: count ? Math.round(median(xs) * 10) / 10 : null, source: count >= LEARN_MIN ? "learned" : "learning", count };
  }
  return out;
}

/** The mean of a fan's known speed wattages, or null. */
export function fanAverage(est: Record<string, Estimate>, deviceId: string, code: string): number | null {
  const prefix = `${deviceId}::${code}::`;
  const ws = Object.entries(est)
    .filter(([k, e]) => k.startsWith(prefix) && e.watts !== null)
    .map(([, e]) => e.watts as number);
  return ws.length ? ws.reduce((a, b) => a + b, 0) / ws.length : null;
}

type LevelChange = { deviceId: string; code: string; value: string; prev?: string; at: number };

/** Time at each fan speed over [from, to], per "deviceId::code". Before the first change it was at that change's `prev`. */
export function levelDurations(events: LevelChange[], from: number, to: number): Map<string, Record<string, number>> {
  const byKey = new Map<string, LevelChange[]>();
  for (const e of events) {
    const k = `${e.deviceId}::${e.code}`;
    byKey.set(k, [...(byKey.get(k) ?? []), e]);
  }
  const out = new Map<string, Record<string, number>>();
  for (const [k, evs] of byKey) {
    evs.sort((a, b) => a.at - b.at);
    const ms: Record<string, number> = {};
    let level = evs[0].prev ?? "0";
    let cursor = from;
    const add = (until: number) => {
      if (level !== "0" && until > cursor) ms[level] = (ms[level] ?? 0) + until - cursor;
    };
    for (const e of evs) {
      add(e.at);
      level = e.value;
      cursor = e.at;
    }
    add(to);
    out.set(k, ms);
  }
  return out;
}

export type CostControl = {
  roomId: string;
  roomName: string;
  deviceId: string;
  deviceName: string;
  code: string;
  name: string;
  onMs: number;
  /** A fan: time at each speed. */
  levels?: Record<string, number>;
};

export type SwitchCost = {
  deviceId: string;
  deviceName: string;
  code: string;
  name: string;
  onMs: number;
  /** null until something has been learned or set. For a fan, the average over its running time. */
  watts: number | null;
  kwh: number;
  cost: number;
  learning: boolean;
  /** A fan speed had no reading yet, so the fan's average wattage was used for it. */
  averaged: boolean;
};

/**
 * Per-switch units and cost over a range, grouped by room, most expensive first.
 * `rate` is ₹ a unit; `measuredKwh` (the mains plug's units, or null) gives the
 * "Other" line: what no smart switch accounts for, never below zero.
 */
export function switchCostReport(controls: CostControl[], est: Record<string, Estimate>, rate: number, measuredKwh: number | null) {
  const rooms = new Map<string, { id: string; name: string; kwh: number; cost: number; switches: SwitchCost[] }>();
  for (const c of controls) {
    if (c.onMs <= 0) continue;
    let kwh = 0;
    let known = false;
    let learning = false;
    let averaged = false;
    if (c.levels) {
      const avg = fanAverage(est, c.deviceId, c.code);
      for (const [level, ms] of Object.entries(c.levels)) {
        const e = est[`${c.deviceId}::${c.code}::${level}`];
        const w = e?.watts ?? avg;
        if (e?.watts == null) averaged = avg !== null;
        if (!e || e.source === "learning") learning = true;
        if (w === null) continue;
        known = true;
        kwh += (w * ms) / 3_600_000 / 1000;
      }
    } else {
      const e = est[`${c.deviceId}::${c.code}`];
      learning = !e || e.source === "learning";
      if (e?.watts != null) {
        known = true;
        kwh = (e.watts * c.onMs) / 3_600_000 / 1000;
      }
    }
    const row: SwitchCost = {
      deviceId: c.deviceId,
      deviceName: c.deviceName,
      code: c.code,
      name: c.name,
      onMs: c.onMs,
      watts: known ? Math.round((kwh * 1000 * 3_600_000) / c.onMs) : null,
      kwh: r3(kwh),
      cost: r2(kwh * rate),
      learning,
      averaged,
    };
    const room = rooms.get(c.roomId) ?? { id: c.roomId, name: c.roomName, kwh: 0, cost: 0, switches: [] };
    room.switches.push(row);
    room.kwh += kwh;
    rooms.set(c.roomId, room);
  }
  const list = [...rooms.values()].map((r) => ({ ...r, kwh: r3(r.kwh), cost: r2(r.kwh * rate), switches: r.switches.sort((a, b) => b.cost - a.cost) }));
  list.sort((a, b) => b.cost - a.cost);
  const switchesKwh = list.reduce((a, r) => a + r.kwh, 0);
  const otherKwh = measuredKwh === null ? null : Math.max(0, measuredKwh - switchesKwh);
  return {
    rate,
    rooms: list,
    switchesKwh: r3(switchesKwh),
    switchesCost: r2(switchesKwh * rate),
    other: otherKwh === null ? null : { kwh: r3(otherKwh), cost: r2(otherKwh * rate) },
  };
}

/**
 * Live: the watts of every control that is on now (switches by their estimate, fans
 * by their current speed's), how many on controls have no wattage yet, and the
 * rest of the mains reading. The mains plug itself is left out.
 */
export function usingNow(
  statusByDevice: Record<string, { values?: Record<string, unknown> } | undefined>,
  est: Record<string, Estimate>,
  mainsId: string,
  mainsW: number | null,
) {
  let watts = 0;
  let unknown = 0;
  for (const [deviceId, st] of Object.entries(statusByDevice)) {
    if (deviceId === mainsId) continue;
    for (const [code, v] of Object.entries(st?.values ?? {})) {
      const base = `${deviceId}::${code}`;
      let key: string | null = null;
      if (v === true) key = base;
      else if (typeof v === "string" && /^\d+$/.test(v) && v !== "0") key = `${base}::${v}`;
      if (!key || code === "child_lock") continue;
      const w = est[key]?.watts ?? (key !== base ? fanAverage(est, deviceId, code) : null);
      if (w !== null) watts += w;
      else unknown++;
    }
  }
  watts = Math.round(watts);
  return { watts, unknown, other: mainsW === null ? null : Math.max(0, Math.round(mainsW - watts)) };
}
