"use client";

import { useEffect, useState } from "react";
import { BatteryCharging, Loader2, Power, Zap } from "lucide-react";

// One screen for usage over a range: power used through the mains plug and
// what it cost, power cuts, the billing cycle, and on/off time per switch.
// Used by Sleek and inside Nebula's Usage panel.

type Bill = { energy: number; fixed: number; tax: number; total: number; free: boolean };
type Energy = {
  isMains: boolean;
  recordingSince: number | null;
  cycle: { start: string; end: string; units: number; projectedUnits: number; bill: Bill; projectedBill: Bill };
  cuts: { start: number; minutes: number }[];
  range: { from: number; to: number; days: { date: string; kwh: number }[]; units: number; bill: Bill } | null;
};
interface Control {
  code: string;
  name: string;
  protected: boolean;
  onMs: number;
  offMs: number;
  toggles: number;
  hasData: boolean;
}
interface RoomUsage {
  id: string;
  name: string;
  devices: { id: string; name: string; controls: Control[] }[];
}

const DAY = 86_400_000;
const RANGES = [
  { key: "1d", label: "Last 1 day", days: 1 },
  { key: "7d", label: "7 days", days: 7 },
  { key: "30d", label: "30 days", days: 30 },
] as const;
type RangeKey = (typeof RANGES)[number]["key"] | "custom";

const pad = (n: number) => String(n).padStart(2, "0");
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
const kwh = (n: number) => `${n.toLocaleString("en-IN", { maximumFractionDigits: n < 10 ? 2 : 1 })} kWh`;
const dateLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString([], { day: "numeric", month: "short" });
const minutes = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} m` : `${m} min`);
function fmtDur(ms: number): string {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

const card = "rounded-[22px] bg-white/55 p-4 backdrop-blur-xl dark:bg-white/[0.06]";
const heading = "text-[13px] font-semibold uppercase tracking-wide text-slate-400";
const chip = (active: boolean) =>
  `rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
    active
      ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
      : "border border-white/60 bg-white/50 text-slate-600 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-300"
  }`;

export default function SleekUsage() {
  const today = isoDay(new Date());
  const [range, setRange] = useState<RangeKey>("1d");
  const [customFrom, setCustomFrom] = useState(() => isoDay(new Date(Date.now() - 6 * DAY)));
  const [customTo, setCustomTo] = useState(today);
  const [energy, setEnergy] = useState<Energy | null | undefined>(undefined);
  const [rooms, setRooms] = useState<RoomUsage[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // The span asked for, in ms. Custom dates run from the start of the first day to the end of the last (or now).
  function span(): [number, number] {
    const now = Date.now();
    if (range !== "custom") return [now - RANGES.find((r) => r.key === range)!.days * DAY, now];
    let a = new Date(`${customFrom}T00:00:00`).getTime();
    let b = new Date(`${customTo}T00:00:00`).getTime();
    if (a > b) [a, b] = [b, a];
    const end = new Date(b);
    end.setDate(end.getDate() + 1);
    return [a, Math.min(end.getTime(), now)];
  }
  const [from, to] = span();

  useEffect(() => {
    let gone = false;
    const load = async () => {
      const [f, t] = span();
      try {
        const [e, u] = await Promise.all([
          fetch(`/api/energy?from=${f}&to=${t}`).then((r) => r.json()),
          fetch(`/api/usage?from=${f}&to=${t}`).then((r) => r.json()),
        ]);
        if (gone) return;
        setEnergy(e.report ?? null);
        setRooms(u.rooms ?? []);
        setError(null);
      } catch {
        if (!gone) setError("Couldn't load usage.");
      } finally {
        if (!gone) setLoading(false);
      }
    };
    setLoading(true);
    load();
    const timer = setInterval(load, 60_000);
    return () => {
      gone = true;
      clearInterval(timer);
    };
    // span() reads these
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, customFrom, customTo]);

  const r = energy?.range;
  const cuts = (energy?.cuts ?? []).filter((c) => c.start >= from && c.start < to);
  const cutMinutes = cuts.reduce((a, x) => a + x.minutes, 0);
  const max = Math.max(...(r?.days ?? []).map((d) => d.kwh), 0.01);
  const spanDays = Math.max((to - from) / DAY, 1 / 24);

  return (
    <div className="space-y-4 text-slate-700 dark:text-slate-200">
      <div className="flex flex-wrap gap-2">
        {RANGES.map((x) => (
          <button key={x.key} onClick={() => setRange(x.key)} className={chip(range === x.key)}>
            {x.label}
          </button>
        ))}
        <button onClick={() => setRange("custom")} className={chip(range === "custom")}>
          Custom
        </button>
      </div>

      {range === "custom" && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-slate-500 dark:text-slate-400">
            <span className="mb-1 block">From</span>
            <input type="date" value={customFrom} max={today} onChange={(e) => e.target.value && setCustomFrom(e.target.value)} className="field !py-2" />
          </label>
          <label className="text-xs text-slate-500 dark:text-slate-400">
            <span className="mb-1 block">To</span>
            <input type="date" value={customTo} max={today} onChange={(e) => e.target.value && setCustomTo(e.target.value)} className="field !py-2" />
          </label>
        </div>
      )}

      {error && <p className="text-sm text-red-500">{error}</p>}
      {loading && energy === undefined ? (
        <div className="flex justify-center py-16 text-slate-400">
          <Loader2 className="animate-spin" />
        </div>
      ) : (
        <>
          {energy && r && (
            <div className={card}>
              <p className={heading}>Power used</p>
              <div className="mt-2 flex flex-wrap gap-x-8 gap-y-2">
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Used</p>
                  <p className="text-3xl font-semibold tabular-nums text-slate-800 dark:text-white">{kwh(r.units)}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Cost</p>
                  <p className="text-3xl font-semibold tabular-nums text-slate-800 dark:text-white">{rupees(r.bill.total)}</p>
                </div>
                {spanDays >= 2 && (
                  <div>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Per day</p>
                    <p className="text-3xl font-semibold tabular-nums">{kwh(r.units / spanDays)}</p>
                  </div>
                )}
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {r.bill.free
                  ? "Within the free units for this many days."
                  : `Energy ${rupees(r.bill.energy)} · fixed ${rupees(r.bill.fixed)} · tax ${rupees(r.bill.tax)}, with the monthly fixed charge counted for ${spanDays < 1 ? `${Math.round(spanDays * 24)} hours` : `${Math.round(spanDays)} of 30 days`}.`}
                {energy.recordingSince && energy.recordingSince > from && ` Recording started ${new Date(energy.recordingSince).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}, so earlier time shows nothing.`}
                {energy.isMains
                  ? " Measured by the mains plug feeding the inverter: backed-up circuits plus battery charging, not loads wired straight to the board."
                  : " Measured by the first power-monitoring plug; choose the mains plug in Settings to track the house supply."}
              </p>

              {spanDays >= 2 && (
                <>
                  <div className="mt-4 flex h-28 items-end gap-[3px]" role="img" aria-label="Units per day">
                    {r.days.map((d) => (
                      <div key={d.date} className="flex h-full flex-1 flex-col justify-end" title={`${dateLabel(d.date)}: ${kwh(d.kwh)}`}>
                        <div
                          className={`w-full rounded-t ${d.kwh ? "bg-gradient-to-t from-amber-500 to-amber-300 dark:from-white/70 dark:to-white" : "bg-slate-300/40 dark:bg-white/10"}`}
                          style={{ height: `${Math.max((d.kwh / max) * 100, 2)}%` }}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="mt-1.5 flex justify-between text-[11px] text-slate-400">
                    <span>{dateLabel(r.days[0].date)}</span>
                    <span>{dateLabel(r.days[r.days.length - 1].date)}</span>
                  </div>
                </>
              )}
            </div>
          )}

          {energy && (
            <div className={card}>
              <p className={`${heading} mb-2 flex items-center gap-2`}>
                <BatteryCharging size={14} /> Power cuts
              </p>
              {cuts.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  <Zap size={13} className="mr-1 inline text-emerald-500" />
                  None recorded in this range.
                </p>
              ) : (
                <>
                  <p className="mb-2 text-sm">
                    {cuts.length} {cuts.length === 1 ? "cut" : "cuts"}, {minutes(cutMinutes)} on the inverter in total.
                  </p>
                  <ul className="space-y-1 text-sm tabular-nums text-slate-500 dark:text-slate-400">
                    {cuts.slice(0, 8).map((x) => (
                      <li key={x.start} className="flex justify-between">
                        <span>{new Date(x.start).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                        <span>{minutes(x.minutes)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          {energy && (
            <div className={card}>
              <p className={heading}>
                This billing cycle · {dateLabel(energy.cycle.start)} to {dateLabel(energy.cycle.end)}
              </p>
              <div className="mt-2 flex flex-wrap gap-x-8 gap-y-2">
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Bill so far</p>
                  <p className="text-2xl font-semibold tabular-nums">{rupees(energy.cycle.bill.total)}</p>
                  <p className="text-sm tabular-nums text-slate-500 dark:text-slate-400">{kwh(energy.cycle.units)}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">At this rate, full cycle</p>
                  <p className="text-2xl font-semibold tabular-nums">{rupees(energy.cycle.projectedBill.total)}</p>
                  <p className="text-sm tabular-nums text-slate-500 dark:text-slate-400">{kwh(energy.cycle.projectedUnits)}</p>
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Rates from Settings › Electricity tariff.</p>
            </div>
          )}

          <div>
            <p className={`${heading} mb-2 px-1`}>Switches, on and off time</p>
            {rooms && rooms.length > 0 ? (
              <div className="space-y-5">
                {rooms.map((room) => (
                  <div key={room.id}>
                    <h3 className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">{room.name}</h3>
                    <div className="space-y-2">
                      {room.devices.flatMap((d) =>
                        d.controls.map((c) => (
                          <div
                            key={`${d.id}:${c.code}`}
                            className="flex items-center justify-between gap-3 rounded-2xl border border-white/60 bg-white/50 px-4 py-3 dark:border-white/10 dark:bg-white/[0.06]"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {d.name} · {c.name}
                                {c.protected && <span className="ml-1 text-xs text-amber-500">[P]</span>}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {c.hasData ? `${c.toggles} toggle${c.toggles === 1 ? "" : "s"}` : "no activity recorded"}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-3 text-sm">
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                                <Power size={13} /> {fmtDur(c.onMs)}
                              </span>
                              <span className="text-slate-400 dark:text-slate-500">off {fmtDur(c.offMs)}</span>
                            </div>
                          </div>
                        )),
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No switch activity for this range yet. History records going forward once the gateway is running.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
