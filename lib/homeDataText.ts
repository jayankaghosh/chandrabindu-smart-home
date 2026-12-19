// Plain-text answers the assistants fetch on demand (power now, power history,
// switch usage). No runtime imports, so node tests can load it.

export const DATA_TOPICS = ["power_now", "power_history", "switch_usage", "whats_on"] as const;
export type DataTopic = (typeof DATA_TOPICS)[number];
export type DataRequest = { topic: DataTopic; hours: number };

const MAX_HOURS = 62 * 24; // the energy files keep about two months

export function clampHours(h: unknown): number {
  const n = Math.round(Number(h));
  if (!Number.isFinite(n) || h === undefined || h === null || h === "") return 24;
  return Math.min(MAX_HOURS, Math.max(1, n));
}

/** The model's data requests, kept to known topics, at most 3. */
export function parseFetch(raw: unknown): DataRequest[] {
  if (!Array.isArray(raw)) return [];
  const out: DataRequest[] = [];
  for (const r of raw) {
    const topic = typeof r === "string" ? r : (r as { topic?: unknown })?.topic;
    if (!DATA_TOPICS.includes(topic as DataTopic)) continue;
    out.push({ topic: topic as DataTopic, hours: clampHours((r as { hours?: unknown })?.hours) });
    if (out.length === 3) break;
  }
  return out;
}

const dur = (sec: number) => {
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
};
const when = (t: number) =>
  new Date(t).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const span = (hours: number) => (hours % 24 === 0 && hours > 24 ? `last ${hours / 24} days` : `last ${hours} hours`);

type Point = { w: number; maxW: number; v: number | null; minV: number | null; maxV: number | null };
type Cut = { start: number; end: number | null; minutes: number };
type HistoryReport = {
  isMains: boolean;
  cycle: { start: string; end: string; units: number; projectedUnits: number; bill: { total: number }; projectedBill: { total: number } };
  range: {
    units: number;
    bill: { total: number };
    series: Point[];
    power: { batterySec: number; longestMin: number; cuts: Cut[] };
  } | null;
} | null;

/** Units, bill, power cuts, battery time, wattage and voltage over the last `hours`. */
export function historyText(
  report: HistoryReport,
  quality: { type: string; extremeV: number }[],
  hubDown: { minutes: number }[],
  hours: number,
): string {
  if (!report?.range) return "There is no power-monitoring plug, so there is no power history.";
  const r = report.range;
  const lines = [`Power over the ${span(hours)}${report.isMains ? " (mains plug)" : " (a power plug, not the mains)"}:`];
  lines.push(`- Used ${r.units} units, about ₹${r.bill.total}.`);

  const cuts = r.power.cuts;
  if (!cuts.length) lines.push("- No power cuts.");
  else {
    lines.push(`- ${cuts.length} power cut${cuts.length === 1 ? "" : "s"}, longest ${r.power.longestMin} min, ${dur(r.power.batterySec)} on battery in total:`);
    for (const c of cuts.slice(0, 10)) {
      lines.push(`  • ${when(c.start)}, ${c.end === null ? `still going (${c.minutes} min so far)` : `${c.minutes} min`}`);
    }
    if (cuts.length > 10) lines.push(`  • and ${cuts.length - 10} more`);
  }

  const up = r.series.filter((p) => p.w > 0 || p.v !== null);
  if (up.length) {
    const avgW = Math.round(up.reduce((s, p) => s + p.w, 0) / up.length);
    const peakW = Math.max(...up.map((p) => p.maxW));
    lines.push(`- Wattage: average ${avgW} W, peak ${peakW} W.`);
    const withV = up.filter((p) => p.v !== null);
    if (withV.length) {
      const avgV = Math.round(withV.reduce((s, p) => s + (p.v ?? 0), 0) / withV.length);
      const lo = Math.min(...withV.map((p) => p.minV ?? p.v!));
      const hi = Math.max(...withV.map((p) => p.maxV ?? p.v!));
      lines.push(`- Voltage: average ${avgV} V, lowest ${lo} V, highest ${hi} V.`);
    }
  }
  if (quality.length) {
    const kinds = ["low", "high", "sag"].map((k) => [k, quality.filter((q) => q.type === k).length] as const).filter(([, n]) => n);
    lines.push(`- ${quality.length} voltage problem${quality.length === 1 ? "" : "s"} (${kinds.map(([k, n]) => `${n} ${k}`).join(", ")}).`);
  }
  if (hubDown.length) {
    lines.push(`- The hub itself was off ${hubDown.length} time${hubDown.length === 1 ? "" : "s"} (${hubDown.reduce((s, o) => s + o.minutes, 0)} min), so readings have gaps then.`);
  }
  const c = report.cycle;
  lines.push(`- Billing cycle ${c.start} to ${c.end}: ${c.units} units so far (about ₹${c.bill.total}); on track for ${c.projectedUnits} units, about ₹${c.projectedBill.total}.`);
  return lines.join("\n");
}

type SwitchRow = { deviceName: string; name: string; onMs: number; watts: number | null; kwh: number; cost: number; learning: boolean };
type CostReport = {
  rooms: { name: string; switches: SwitchRow[] }[];
  switchesKwh: number;
  switchesCost: number;
  other: { kwh: number; cost: number } | null;
};

/** Each switch that was on over the last `hours`: on-time, wattage, units and cost, costliest first. */
export function switchesText(cost: CostReport, hours: number): string {
  const rows = cost.rooms.flatMap((r) => r.switches.map((s) => ({ ...s, room: r.name })));
  if (!rows.length) return `No switch was on over the ${span(hours)} (or there is no switch history yet; it needs the gateway).`;
  rows.sort((a, b) => b.cost - a.cost || b.onMs - a.onMs);
  const lines = [`Switches over the ${span(hours)}, costliest first:`];
  for (const s of rows.slice(0, 25)) {
    const usage = s.watts === null ? "wattage still being learned" : `about ${s.watts} W, ${s.kwh} units, ₹${s.cost}`;
    lines.push(`- ${s.room} · ${s.name}: on ${dur(s.onMs / 1000)}, ${usage}`);
  }
  if (rows.length > 25) lines.push(`- and ${rows.length - 25} more`);
  lines.push(`Switches in total: ${cost.switchesKwh} units (₹${cost.switchesCost}).`);
  if (cost.other) lines.push(`Everything else on the mains (not a smart switch): ${cost.other.kwh} units (₹${cost.other.cost}).`);
  return lines.join("\n");
}

type OnGroup = { roomName: string; rows: { name: string; deviceName: string; speed?: string }[] };
type OfflineGroup = { roomName: string; devices: { name: string }[] };

/** The exact "what's on" answer: the same rows as the app's "N on" sheet, read live. */
export function whatsOnText(on: OnGroup[], offline: OfflineGroup[]): string {
  const count = on.reduce((n, g) => n + g.rows.length, 0);
  const label = (r: OnGroup["rows"][number]) =>
    `${r.name === r.deviceName ? r.name : `${r.deviceName} · ${r.name}`}${r.speed ? ` at ${r.speed}%` : ""}`;
  const lines = count
    ? [`On right now (${count}):`, ...on.map((g) => `- ${g.roomName}: ${g.rows.map(label).join("; ")}`), "Everything else is off. (Protected always-on switches are not counted.)"]
    : ["Nothing is on right now. (Protected always-on switches are not counted.)"];
  if (offline.length) lines.push(`Not answering, state unknown: ${offline.map((g) => `${g.roomName}: ${g.devices.map((d) => d.name).join(", ")}`).join("; ")}`);
  return lines.join("\n");
}
