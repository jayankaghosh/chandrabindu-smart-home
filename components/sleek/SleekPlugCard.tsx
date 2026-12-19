"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Check, Pencil, Plug, Power, ShieldAlert, ShieldCheck, Star, X } from "lucide-react";
import type { UiDevice } from "@/lib/types";
import { isChildLock } from "@/lib/panelLock";
import PanelLockToggle from "../PanelLockToggle";
import { ReadingsChip } from "./SleekReadings";
import { scheduleTarget } from "@/lib/scheduleRules";
import { favKey } from "../favKey";
import { useLongPress } from "../useLongPress";
import { useScheduleCounts } from "../schedules";
import ScheduleSheet, { ScheduleBadge } from "../ScheduleSheet";

// A one-outlet smart plug as one card: its name, on/off, a small readings
// chip (tap for the full popup) and its button lock. Not a panel of switches.
export default function SleekPlugCard({
  device,
  values,
  reachable,
  isAdmin,
  canEdit,
  isFavourite,
  onCommand,
  onToggleFavourite,
  onEdit,
  onOpenReadings,
}: {
  device: UiDevice;
  values: Record<string, unknown>;
  reachable: boolean | null;
  isAdmin: boolean;
  canEdit: boolean;
  isFavourite: boolean;
  onCommand: (code: string, value: unknown) => void;
  onToggleFavourite: (code: string) => void;
  onEdit: () => void;
  onOpenReadings: () => void;
}) {
  const [confirm, setConfirm] = useState<boolean | null>(null);
  const sw = device.functions.find((f) => f.type === "Boolean" && !isChildLock(f.code));
  const lockFn = device.functions.find((f) => isChildLock(f.code));
  const target = sw ? scheduleTarget(device, sw) : null;
  const [scheduling, setScheduling] = useState(false);
  const press = useLongPress(target ? () => setScheduling(true) : undefined);
  const scheduled = useScheduleCounts().get(favKey(device.id, sw?.code ?? "")) ?? 0;
  if (!sw) return null;

  const offline = reachable === false;
  const on = values[sw.code] === true;
  const alwaysOn = sw.superProtected === true; // the lifeline or the mains plug
  const blocked = offline || alwaysOn || (!!sw.protected && !isAdmin);

  function toggle() {
    if (blocked) return;
    if (sw!.protected) setConfirm(!on);
    else onCommand(sw!.code, !on);
  }

  const status = offline ? "Not reachable" : alwaysOn ? (device.mains ? "On · mains, always on" : "On · always on") : on ? "On" : "Off";

  return (
    <div className="relative sm:max-w-md">
      {scheduling && <ScheduleSheet device={device} fn={sw} onClose={() => setScheduling(false)} />}
      <ScheduleBadge count={target ? scheduled : 0} className="-right-1.5 -top-1.5" />
      <div
        {...press}
        className={`relative overflow-hidden rounded-[26px] p-4 transition-colors sm:max-w-md ${
          on && !offline ? "bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-lg shadow-emerald-500/20 dark:from-white dark:to-slate-200 dark:text-slate-900" : "tile-off"
        }`}
      >
        <div className="flex items-center gap-3">
          <span
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
              on && !offline ? "bg-white/25 dark:bg-slate-900/10" : "bg-slate-200/70 text-slate-500 dark:bg-white/10 dark:text-slate-300"
            }`}
          >
            <Plug size={24} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-[15px] font-semibold leading-tight">{device.name}</p>
              {canEdit && (
                <button onClick={onEdit} aria-label={`Edit ${device.name}`} className="rounded-lg p-1 opacity-70 hover:opacity-100">
                  <Pencil size={13} />
                </button>
              )}
            </div>
            <p className={`text-sm ${on && !offline ? "opacity-90" : "text-slate-400 dark:text-slate-500"}`}>{status}</p>
          </div>
          {alwaysOn ? (
            <span
              title="Can't be turned off"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-black/10 dark:bg-slate-900/10"
            >
              <ShieldCheck size={22} />
            </span>
          ) : (
            <motion.button
              whileTap={{ scale: 0.92 }}
              onClick={toggle}
              disabled={blocked}
              aria-label={on ? `Turn ${device.name} off` : `Turn ${device.name} on`}
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition disabled:opacity-50 ${
                on ? "bg-white/25 dark:bg-slate-900/10" : "bg-slate-200/70 text-slate-600 dark:bg-white/10 dark:text-slate-200"
              }`}
            >
              <Power size={22} />
            </motion.button>
          )}
        </div>

        <div className="-mx-4 -mb-4 mt-4 flex flex-wrap items-center gap-2 bg-white/85 px-4 py-2.5 text-slate-600 dark:bg-slate-900/85 dark:text-slate-300">
          <ReadingsChip device={device} values={values} offline={offline} onOpen={onOpenReadings} />
          {lockFn && (
            <PanelLockToggle
              locked={values[lockFn.code] === true}
              isAdmin={isAdmin}
              disabled={offline}
              single
              onToggle={(v) => onCommand(lockFn.code, v)}
            />
          )}
          <button
            onClick={() => onToggleFavourite(sw.code)}
            aria-label={isFavourite ? "Remove from favourites" : "Add to favourites"}
            className="ml-auto rounded-full p-1.5 opacity-80 hover:opacity-100"
          >
            <Star size={16} className={isFavourite ? "fill-amber-400 text-amber-400" : ""} />
          </button>
        </div>
      </div>

      {confirm !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm" onClick={() => setConfirm(null)}>
          <div className="card w-full max-w-sm animate-scale-in p-6" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <ShieldAlert size={20} className="text-amber-500" />
              <h2 className="text-lg font-semibold">Protected plug</h2>
            </div>
            <p className="mb-5 text-sm text-slate-600 dark:text-slate-300">
              “{device.name}” is protected. Turn it <b>{confirm ? "on" : "off"}</b>?
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirm(null)} className="btn-ghost">
                <X size={15} /> Cancel
              </button>
              <button
                onClick={() => {
                  onCommand(sw.code, confirm);
                  setConfirm(null);
                }}
                className="btn-primary"
              >
                <Check size={15} /> Yes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
