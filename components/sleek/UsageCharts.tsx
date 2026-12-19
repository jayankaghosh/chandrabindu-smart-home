"use client";

import { useRef, useState, type ReactNode } from "react";

// Small hand-drawn SVG charts for the Usage screen: one series each (so no
// legend), recessive grid, a hover readout on every chart.

const H = 140; // plot height in px
const fmtTime = (t: number, span: number) =>
  new Date(t).toLocaleString([], span > 2 * 86_400_000 ? { day: "numeric", month: "short" } : { hour: "numeric", minute: "2-digit" });
const fmtWhen = (t: number) => new Date(t).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v)!;
}

// Hover: the index of the nearest point to the pointer, by x.
function useHover(n: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [i, setI] = useState<number | null>(null);
  const move = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || n === 0) return;
    setI(Math.max(0, Math.min(n - 1, Math.round(((clientX - r.left) / r.width) * (n - 1)))));
  };
  return {
    ref,
    i,
    handlers: {
      onPointerMove: (e: React.PointerEvent) => move(e.clientX),
      onPointerDown: (e: React.PointerEvent) => move(e.clientX),
      onPointerLeave: () => setI(null),
    },
  };
}

function Tip({ x, children }: { x: number; children: ReactNode }) {
  return (
    <div
      className="pointer-events-none absolute -top-2 z-10 -translate-y-full whitespace-nowrap rounded-lg bg-slate-900/90 px-2 py-1 text-xs text-white shadow dark:bg-white/90 dark:text-slate-900"
      style={{ left: `${x}%`, transform: `translate(${x > 70 ? "-100%" : x < 30 ? "0" : "-50%"}, -100%)` }}
    >
      {children}
    </div>
  );
}

function Frame({ min = 0, max, unit, children, foot }: { min?: number; max: number; unit: string; children: ReactNode; foot: ReactNode }) {
  return (
    <div>
      <div className="relative" style={{ height: H }}>
        {[1, 0.5, 0].map((f) => (
          <div key={f} className="absolute inset-x-0 border-t border-slate-400/15 dark:border-white/10" style={{ top: `${(1 - f) * 100}%` }}>
            <span className="absolute right-0 -translate-y-full pb-0.5 text-[10px] tabular-nums text-slate-400">
              {Math.round(min + (max - min) * f)} {unit}
            </span>
          </div>
        ))}
        {children}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-slate-400">{foot}</div>
    </div>
  );
}

export type Point = { at: number; value: number | null; low?: number | null; high?: number | null };

/** A line over time with an optional low-high band (area under the line when `area`), and `shade`d spans of time. */
export function TimeChart({ points, unit, area, label, shade = [] }: { points: Point[]; unit: string; area?: boolean; label: string; shade?: { start: number; end: number }[] }) {
  const { ref, i, handlers } = useHover(points.length);
  const vals = points.flatMap((p) => [p.value, p.high]).filter((v): v is number => v != null);
  if (points.length < 2 || !vals.length) return <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">Not enough readings in this range yet.</p>;
  const lows = points.flatMap((p) => [p.value, p.low]).filter((v): v is number => v != null);
  // Voltage-like data sits far from zero: zoom the axis to its range.
  const floor = area ? 0 : Math.floor(Math.min(...lows) / 5) * 5 - 5;
  const top = area ? niceMax(Math.max(...vals)) : Math.ceil(Math.max(...vals) / 5) * 5 + 5;
  const x = (k: number) => (k / (points.length - 1)) * 100;
  const y = (v: number) => (1 - (v - floor) / (top - floor)) * 100;
  const path = (get: (p: Point) => number | null | undefined) => {
    let d = "";
    let pen = false;
    points.forEach((p, k) => {
      const v = get(p);
      if (v == null) return void (pen = false);
      d += `${pen ? "L" : "M"}${x(k)},${y(v)} `;
      pen = true;
    });
    return d;
  };
  const band = points.every((p) => p.low != null && p.high != null)
    ? `M${points.map((p, k) => `${x(k)},${y(p.high!)}`).join(" L")} L${[...points].reverse().map((p, k) => `${x(points.length - 1 - k)},${y(p.low!)}`).join(" L")} Z`
    : "";
  const line = path((p) => p.value);
  const span = points[points.length - 1].at - points[0].at;
  const h = i != null ? points[i] : null;
  // Points are spaced by index, not time, so place a time between its neighbouring points.
  const xAt = (t: number) => {
    const k = points.findIndex((p) => p.at > t);
    if (k <= 0) return k === 0 ? 0 : 100;
    const a = points[k - 1].at;
    return x(k - 1 + (t - a) / (points[k].at - a));
  };
  return (
    <Frame
      min={floor}
      max={top}
      unit={unit}
      foot={
        <>
          <span>{fmtTime(points[0].at, span)}</span>
          <span>{fmtTime(points[points.length - 1].at, span)}</span>
        </>
      }
    >
      <div ref={ref} {...handlers} className="absolute inset-0 touch-none" role="img" aria-label={label}>
        {shade.map((s) => {
          const a = xAt(s.start);
          return <div key={s.start} className="absolute inset-y-0 bg-amber-400/20 dark:bg-amber-300/15" style={{ left: `${a}%`, width: `max(${xAt(s.end) - a}%, 2px)` }} />;
        })}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full overflow-visible">
          {band && <path d={band} className={area ? "fill-amber-400/15 dark:fill-white/10" : "fill-sky-400/20 dark:fill-white/15"} />}
          {area && <path d={`${line} L100,100 L0,100 Z`} className="fill-amber-400/30 dark:fill-white/20" />}
          <path d={line} fill="none" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" className={area ? "stroke-amber-500 dark:stroke-white" : "stroke-sky-500 dark:stroke-white"} />
          {h && <line x1={x(i!)} x2={x(i!)} y1={0} y2={100} strokeWidth={1} vectorEffect="non-scaling-stroke" className="stroke-slate-400/60" />}
        </svg>
        {h && (
          <Tip x={x(i!)}>
            {fmtWhen(h.at)} · {h.value != null ? `${h.value} ${unit}` : "no reading"}
            {h.low != null && h.high != null && ` (${area ? "peak" : "range"} ${area ? h.high : `${h.low}–${h.high}`} ${unit})`}
          </Tip>
        )}
      </div>
    </Frame>
  );
}

/** Bars, one per day. */
export function DayBars({ days, label }: { days: { date: string; kwh: number }[]; label: string }) {
  const { ref, i, handlers } = useHover(days.length);
  const top = niceMax(Math.max(...days.map((d) => d.kwh), 0.01));
  const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString([], { day: "numeric", month: "short" });
  return (
    <Frame max={top} unit="kWh" foot={<><span>{day(days[0].date)}</span><span>{day(days[days.length - 1].date)}</span></>}>
      <div ref={ref} {...handlers} className="absolute inset-0 flex touch-none items-end gap-[2px]" role="img" aria-label={label}>
        {days.map((d, k) => (
          <div key={d.date} className="flex h-full flex-1 flex-col justify-end">
            <div
              className={`w-full rounded-t ${d.kwh ? (k === i ? "bg-amber-600 dark:bg-white" : "bg-amber-400 dark:bg-white/70") : "bg-slate-300/40 dark:bg-white/10"}`}
              style={{ height: `${Math.max((d.kwh / top) * 100, 1.5)}%` }}
            />
          </div>
        ))}
        {i != null && <Tip x={((i + 0.5) / days.length) * 100}>{day(days[i].date)} · {days[i].kwh} kWh</Tip>}
      </div>
    </Frame>
  );
}

/** A strip across the range: on grid, with each power cut marked. */
export function PowerStrip({ from, to, cuts }: { from: number; to: number; cuts: { start: number; end: number | null }[] }) {
  const pct = (t: number) => Math.max(0, Math.min(100, ((t - from) / (to - from)) * 100));
  return (
    <div>
      <div className="relative h-6 overflow-hidden rounded-lg bg-emerald-500/70 dark:bg-emerald-400/60" role="img" aria-label="On grid, with power cuts marked">
        {cuts.map((c) => {
          const a = pct(c.start);
          const b = pct(c.end ?? to);
          return (
            <div
              key={c.start}
              className="absolute inset-y-0 bg-amber-500 dark:bg-amber-400"
              style={{ left: `${a}%`, width: `max(${b - a}%, 3px)` }}
              title={`Power cut ${fmtWhen(c.start)}${c.end ? ` to ${fmtWhen(c.end)}` : ", still out"}`}
            />
          );
        })}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>{fmtTime(from, to - from)}</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm bg-emerald-500" /> On grid</span>
          <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm bg-amber-500" /> On battery</span>
        </span>
        <span>{fmtTime(to, to - from)}</span>
      </div>
    </div>
  );
}

/** Horizontal bars: the most-used switches by time on. */
export function TopBars({ rows }: { rows: { key: string; label: string; ms: number; sub: string }[] }) {
  const max = Math.max(...rows.map((r) => r.ms), 1);
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="mb-0.5 flex justify-between gap-3 text-sm">
            <span className="truncate text-slate-700 dark:text-slate-200">{r.label}</span>
            <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">{r.sub}</span>
          </div>
          <div className="h-2 rounded-full bg-slate-300/30 dark:bg-white/10">
            <div className="h-2 rounded-full bg-emerald-500 dark:bg-white/80" style={{ width: `${Math.max((r.ms / max) * 100, 1)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
