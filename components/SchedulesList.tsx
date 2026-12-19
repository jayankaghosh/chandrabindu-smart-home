"use client";

import { AlarmClock } from "lucide-react";
import type { Room } from "@/lib/types";
import { actionLabel, cancelSchedule, findControl, relTime, useNow, useSchedules } from "./schedules";

// Every pending schedule in the house, soonest first. Shared by all three themes.
export default function SchedulesList({ rooms }: { rooms: Room[] }) {
  const all = useSchedules();
  const now = useNow();

  if (all.length === 0) {
    return (
      <div className="mx-auto mt-10 max-w-md text-center">
        <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-sky-500/15 text-sky-500 dark:bg-white/10">
          <AlarmClock size={34} />
        </div>
        <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">Nothing scheduled</p>
        <p className="mx-auto mt-1.5 max-w-xs text-sm text-slate-500 dark:text-slate-400">
          Long-press (or right-click) a switch or fan and choose Schedule to turn it on or off later.
        </p>
      </div>
    );
  }

  return (
    <ul className="space-y-2.5">
      {all.map((s) => {
        const { room, device, fn } = findControl(rooms, s);
        return (
          <li key={s.id} className="card flex items-center gap-3 !rounded-2xl px-4 py-3">
            <AlarmClock size={18} className="shrink-0 text-sky-500" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                {actionLabel(fn, s.value)} {fn?.name ?? s.code}
                <span className="font-normal text-slate-500 dark:text-slate-400">
                  {" "}· {device?.name ?? "Removed device"}
                  {room ? ` · ${room.name}` : ""}
                </span>
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {relTime(s.runAt, now)} · set by {s.createdBy}
              </p>
            </div>
            <button onClick={() => cancelSchedule(s.id).catch(() => {})} className="btn-ghost shrink-0 !px-3 !py-1.5 text-sm">
              Cancel
            </button>
          </li>
        );
      })}
    </ul>
  );
}
