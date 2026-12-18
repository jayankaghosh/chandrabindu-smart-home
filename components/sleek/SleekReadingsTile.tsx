"use client";

import { Zap } from "lucide-react";
import type { DeviceFunction } from "@/lib/types";
import { formatReading } from "@/lib/powerReadings";

// Live power readings of an energy-monitoring plug: what it draws now, big,
// with voltage and current beside it. Read-only, so no press feedback.
export default function SleekReadingsTile({
  readings,
  values,
  offline,
}: {
  readings: DeviceFunction[];
  values: Record<string, unknown>;
  offline?: boolean;
}) {
  const power = readings.find((f) => f.code === "cur_power");
  const others = readings.filter((f) => f !== power);
  const drawing = typeof values.cur_power === "number" && values.cur_power > 0;

  return (
    <div
      className={`tile-off flex h-full items-center gap-4 rounded-[26px] p-5 ${offline ? "opacity-50" : ""}`}
      aria-label="Live power readings"
    >
      <span
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
          drawing ? "bg-amber-400/20 text-amber-500 dark:bg-white/15 dark:text-white" : "bg-black/[0.04] text-slate-400 dark:bg-white/10"
        }`}
      >
        <Zap size={22} />
      </span>
      {power && (
        <div className="min-w-0">
          <p className="text-[26px] font-semibold leading-tight tabular-nums text-slate-800 dark:text-white">
            {formatReading(power, values[power.code])}
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400">{drawing ? "Using now" : "Not drawing power"}</p>
        </div>
      )}
      {others.length > 0 && (
        <dl className="ml-auto grid shrink-0 gap-1 text-right">
          {others.map((f) => (
            <div key={f.code}>
              <dt className="text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500">{f.name}</dt>
              <dd className="text-[15px] font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                {formatReading(f, values[f.code])}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
