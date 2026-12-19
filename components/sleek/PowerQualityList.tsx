"use client";

import { Zap } from "lucide-react";
import type { QualityEvent } from "@/lib/energyMath";

const TYPE = { low: "Low voltage", high: "High voltage", sag: "Sudden dip" };
const when = (t: number) => new Date(t).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
function lasted(ms: number) {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} m` : `${m} min`;
}

/** The Usage screen's mains voltage problems in the range, newest first (the API sorts them). */
export default function PowerQualityList({ events }: { events: QualityEvent[] }) {
  if (!events.length) {
    return (
      <p className="text-sm text-slate-500 dark:text-slate-400">
        <Zap size={13} className="mr-1 inline text-emerald-500" />
        No voltage problems in this range.
      </p>
    );
  }
  return (
    <table className="w-full text-sm tabular-nums">
      <thead>
        <tr className="text-left text-xs text-slate-400">
          <th className="pb-1 font-medium">Problem</th>
          <th className="pb-1 font-medium">Started</th>
          <th className="pb-1 font-medium">Lasted</th>
          <th className="pb-1 text-right font-medium">Worst</th>
        </tr>
      </thead>
      <tbody>
        {events.map((e) => (
          <tr key={`${e.type}-${e.start}`} className="border-t border-slate-400/15 dark:border-white/10">
            <td className="py-1.5">{TYPE[e.type]}</td>
            <td className="py-1.5">{when(e.start)}</td>
            <td className="py-1.5">{lasted(e.end - e.start)}</td>
            <td className="py-1.5 text-right">{Math.round(e.extremeV)} V</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
