"use client";

import { useEffect, useState } from "react";
import { Zap } from "lucide-react";
import type { SwitchCost } from "@/lib/switchCost";

// "By switch" card of the Usage screen: what each switch used and cost in the
// range (on-time x the wattage learned from the mains plug), by room, and what
// no smart switch accounts for. Used by Sleek and inside Nebula's Usage panel.

type Report = {
  rate: number;
  rooms: { id: string; name: string; kwh: number; cost: number; switches: SwitchCost[] }[];
  switchesKwh: number;
  switchesCost: number;
  other: { kwh: number; cost: number } | null;
};

const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: n < 10 ? 2 : 0 })}`;
const kwh = (n: number) => `${n.toLocaleString("en-IN", { maximumFractionDigits: n < 10 ? 2 : 1 })} kWh`;
function dur(ms: number) {
  const m = Math.round(ms / 60_000);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

export default function SleekSwitchCost({ from, to, className }: { from: number; to: number; className: string }) {
  const [report, setReport] = useState<Report | null>(null);
  // The parent recomputes the range on every render; refetch only when it moves by a minute.
  const fromMin = Math.round(from / 60_000);
  const toMin = Math.round(to / 60_000);
  useEffect(() => {
    let gone = false;
    fetch(`/api/switch-cost?from=${fromMin * 60_000}&to=${toMin * 60_000}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: Report) => !gone && setReport(j))
      .catch(() => undefined); // the card just stays hidden
    return () => {
      gone = true;
    };
  }, [fromMin, toMin]);

  if (!report) return null;
  const anyLearning = report.rooms.some((r) => r.switches.some((s) => s.learning));
  const anyFan = report.rooms.some((r) => r.switches.some((s) => s.averaged));

  return (
    <div className={className}>
      <p className="mb-1 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wide text-slate-400">
        <Zap size={14} /> By switch
      </p>
      {report.rooms.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">No switch was on in this range, or history isn't recorded yet.</p>
      ) : (
        <>
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
            Smart switches {kwh(report.switchesKwh)} · {rupees(report.switchesCost)}
          </p>
          <div className="space-y-4">
            {report.rooms.map((room) => (
              <div key={room.id}>
                <div className="mb-1 flex items-baseline justify-between gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
                  <span className="truncate">{room.name}</span>
                  <span className="shrink-0 tabular-nums">
                    {kwh(room.kwh)} · {rupees(room.cost)}
                  </span>
                </div>
                <table className="w-full text-sm tabular-nums">
                  <tbody>
                    {room.switches.map((s) => (
                      <tr key={`${s.deviceId}:${s.code}`} className="border-t border-slate-400/15 dark:border-white/10">
                        <td className="py-1.5 pr-2">
                          <p className="truncate">
                            {s.deviceName} · {s.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {dur(s.onMs)} on · {s.watts === null ? "wattage not known yet" : `≈ ${s.watts} W`}
                            {s.learning && s.watts !== null && " · learning"}
                            {s.averaged && " · fan average"}
                          </p>
                        </td>
                        <td className="py-1.5 text-right align-top">
                          {s.watts === null ? (
                            <span className="text-slate-400">–</span>
                          ) : (
                            <>
                              <p>{rupees(s.cost)}</p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">{kwh(s.kwh)}</p>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </>
      )}
      {report.other && (
        <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-slate-400/25 pt-3 text-sm font-semibold text-slate-800 dark:border-white/15 dark:text-slate-100">
          <span>Other (not a smart switch)</span>
          <span className="shrink-0 tabular-nums">
            {kwh(report.other.kwh)} · {rupees(report.other.cost)}
          </span>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
        Wattage is learned from the mains plug each time a switch changes, at {rupees(report.rate)} a unit (energy and tax).
        {anyLearning && " Learning means fewer than 5 clean readings so far, so the figure may still move."}
        {anyFan && " A fan speed with no reading yet uses the fan's average wattage."}
        {" "}Fan time counts from when fan speeds started being recorded.
      </p>
    </div>
  );
}
