"use client";

import { useEffect, useState } from "react";
import { BatteryCharging, Loader2, Zap } from "lucide-react";

type Bill = { energy: number; fixed: number; tax: number; total: number; free: boolean };
type Report = {
  deviceId: string;
  isMains: boolean;
  recordingSince: number | null;
  days: { date: string; kwh: number; downMin: number }[];
  today: number;
  last7: number;
  last30: number;
  cycle: { start: string; end: string; units: number; projectedUnits: number; bill: Bill; projectedBill: Bill };
  cuts: { start: number; minutes: number }[];
  range: { from: string; to: string; days: { date: string; kwh: number }[]; units: number; bill: Bill } | null;
};

const pad = (n: number) => String(n).padStart(2, "0");
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
const kwh = (n: number) => `${n.toLocaleString("en-IN", { maximumFractionDigits: n < 10 ? 2 : 1 })} kWh`;
const dateLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString([], { day: "numeric", month: "short" });
const duration = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} m` : `${m} min`);

const card = "rounded-[22px] bg-white/55 p-4 backdrop-blur-xl dark:bg-white/[0.06]";

// Energy through the mains plug: units per day, this billing cycle with an
// estimated Bescom bill, and power cuts. Used by Sleek and inside a Nebula panel.
export default function SleekEnergy() {
  const [report, setReport] = useState<Report | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const today = isoDay(new Date());
  const [from, setFrom] = useState(() => isoDay(new Date(Date.now() - 6 * 86_400_000)));
  const [to, setTo] = useState(today);

  useEffect(() => {
    const load = () =>
      fetch(`/api/energy?from=${from}&to=${to}`)
        .then((r) => r.json())
        .then((d) => setReport(d.report ?? null))
        .catch(() => setError("Couldn't load energy use."));
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [from, to]);

  if (error) return <p className="py-10 text-center text-slate-500">{error}</p>;
  if (report === undefined) return <Loader2 className="mx-auto my-12 animate-spin text-slate-400" />;
  if (report === null) {
    return <p className="py-10 text-center text-slate-500 dark:text-slate-400">No power-monitoring plug in the house yet.</p>;
  }

  const max = Math.max(...report.days.map((d) => d.kwh), 0.01);
  const c = report.cycle;
  const cutMinutes = report.cuts.reduce((a, x) => a + x.minutes, 0);

  return (
    <div className="space-y-4 text-slate-700 dark:text-slate-200">
      <p className="px-1 text-sm text-slate-500 dark:text-slate-400">
        {report.isMains
          ? "Measured by the mains plug feeding the inverter: every backed-up circuit plus battery charging. Anything wired straight to the board isn't included, so this is part of your Bescom bill, not all of it."
          : "Measured by the first power-monitoring plug. Choose the mains plug in Settings to track the house supply."}
        {!report.recordingSince && " Recording has just started; check back in a day."}
      </p>

      <div className={card}>
        <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-400">
          This billing cycle · {dateLabel(c.start)} to {dateLabel(c.end)}
        </p>
        <div className="mt-2 flex flex-wrap items-end gap-x-8 gap-y-3">
          <div>
            <p className="text-sm text-slate-500 dark:text-slate-400">Estimated bill so far</p>
            <p className="text-4xl font-semibold tabular-nums text-slate-800 dark:text-white">{rupees(c.bill.total)}</p>
            <p className="text-sm tabular-nums text-slate-500 dark:text-slate-400">{kwh(c.units)}</p>
          </div>
          <div>
            <p className="text-sm text-slate-500 dark:text-slate-400">At this rate, full cycle</p>
            <p className="text-2xl font-semibold tabular-nums">{rupees(c.projectedBill.total)}</p>
            <p className="text-sm tabular-nums text-slate-500 dark:text-slate-400">{kwh(c.projectedUnits)}</p>
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          {c.bill.free
            ? "Within your free units so far."
            : `Energy ${rupees(c.bill.energy)} · fixed ${rupees(c.bill.fixed)} · tax ${rupees(c.bill.tax)}. Rates from Settings › Electricity tariff.`}
          {report.recordingSince && report.recordingSince > new Date(`${c.start}T00:00:00`).getTime() &&
            ` Recording started ${new Date(report.recordingSince).toLocaleDateString([], { day: "numeric", month: "short" })}, so "so far" counts from then and the full cycle is projected from that rate.`}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {[
          ["Today", report.today],
          ["7 days", report.last7],
          ["30 days", report.last30],
        ].map(([label, v]) => (
          <div key={label as string} className={card}>
            <p className="text-sm text-slate-500 dark:text-slate-400">{label}</p>
            <p className="text-lg font-semibold tabular-nums sm:text-xl">{kwh(v as number)}</p>
          </div>
        ))}
      </div>

      {report.range && (
        <div className={card}>
          <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-400">Between dates</p>
          <div className="mt-2 flex flex-wrap items-end gap-3">
            <label className="text-sm text-slate-500 dark:text-slate-400">
              <span className="mb-1 block text-xs">From</span>
              <input type="date" value={from} max={today} onChange={(e) => e.target.value && setFrom(e.target.value)} className="field" />
            </label>
            <label className="text-sm text-slate-500 dark:text-slate-400">
              <span className="mb-1 block text-xs">To</span>
              <input type="date" value={to} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} className="field" />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2">
            <div>
              <p className="text-sm text-slate-500 dark:text-slate-400">Used</p>
              <p className="text-2xl font-semibold tabular-nums text-slate-800 dark:text-white">{kwh(report.range.units)}</p>
            </div>
            <div>
              <p className="text-sm text-slate-500 dark:text-slate-400">Cost</p>
              <p className="text-2xl font-semibold tabular-nums text-slate-800 dark:text-white">{rupees(report.range.bill.total)}</p>
            </div>
            <div>
              <p className="text-sm text-slate-500 dark:text-slate-400">Per day</p>
              <p className="text-2xl font-semibold tabular-nums">{kwh(report.range.units / report.range.days.length)}</p>
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {report.range.days.length} {report.range.days.length === 1 ? "day" : "days"}, {dateLabel(report.range.from)} to {dateLabel(report.range.to)}.{" "}
            {report.range.bill.free
              ? "Within the free units for that many days."
              : `Energy ${rupees(report.range.bill.energy)} · fixed ${rupees(report.range.bill.fixed)} · tax ${rupees(report.range.bill.tax)}; the monthly fixed charge is counted for ${report.range.days.length} of 30 days.`}
            {report.recordingSince && report.recordingSince > new Date(`${report.range.from}T00:00:00`).getTime() &&
              ` Recording started ${dateLabel(isoDay(new Date(report.recordingSince)))}, so earlier days show nothing.`}
          </p>
        </div>
      )}

      <div className={card}>
        <p className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-slate-400">Units per day, last 30 days</p>
        <div className="flex h-32 items-end gap-[3px]" role="img" aria-label="Units per day for the last 30 days">
          {report.days.map((d) => (
            <div key={d.date} className="flex h-full flex-1 flex-col justify-end" title={`${dateLabel(d.date)}: ${kwh(d.kwh)}`}>
              <div
                className={`w-full rounded-t ${d.kwh ? "bg-gradient-to-t from-amber-500 to-amber-300 dark:from-white/70 dark:to-white" : "bg-slate-300/40 dark:bg-white/10"}`}
                style={{ height: `${Math.max((d.kwh / max) * 100, 2)}%` }}
              />
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] text-slate-400">
          <span>{dateLabel(report.days[0].date)}</span>
          <span>Today</span>
        </div>
      </div>

      <div className={card}>
        <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wide text-slate-400">
          <BatteryCharging size={14} /> Power cuts, last 30 days
        </p>
        {report.cuts.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            <Zap size={13} className="mr-1 inline text-emerald-500" />
            None recorded.
          </p>
        ) : (
          <>
            <p className="mb-2 text-sm">
              {report.cuts.length} {report.cuts.length === 1 ? "cut" : "cuts"}, {duration(cutMinutes)} on the inverter in total.
            </p>
            <ul className="space-y-1 text-sm tabular-nums text-slate-500 dark:text-slate-400">
              {report.cuts.slice(0, 8).map((x) => (
                <li key={x.start} className="flex justify-between">
                  <span>{new Date(x.start).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                  <span>{duration(x.minutes)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
