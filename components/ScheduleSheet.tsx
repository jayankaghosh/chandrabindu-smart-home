"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { AlarmClock, Clock, Loader2, X } from "lucide-react";
import type { DeviceFunction, UiDevice } from "@/lib/types";
import { scheduleTarget } from "@/lib/scheduleRules";
import { enumLabel } from "./sleek/labels";
import { actionLabel, cancelSchedule, createSchedule, relTime, useNow, useSchedules } from "./schedules";

const DELAYS = [
  { min: 15, label: "15 min" },
  { min: 30, label: "30 min" },
  { min: 60, label: "1 h" },
  { min: 120, label: "2 h" },
  { min: 240, label: "4 h" },
];

const chip = (active: boolean) =>
  `rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
    active
      ? "bg-brand-500 text-white dark:bg-white dark:text-slate-900"
      : "bg-black/[0.04] text-slate-600 hover:bg-black/[0.08] dark:bg-white/10 dark:text-slate-300"
  }`;
const label = "mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500";

/** Small clock badge with the pending count, for a tile corner. */
export function ScheduleBadge({ count, className = "" }: { count: number; className?: string }) {
  if (!count) return null;
  return (
    <span
      title={`${count} scheduled`}
      aria-label={`${count} scheduled`}
      className={`pointer-events-none absolute z-20 flex h-6 items-center gap-0.5 rounded-full bg-white px-1.5 text-[11px] font-bold text-sky-600 shadow ring-1 ring-black/5 dark:bg-slate-800 dark:text-sky-300 dark:ring-white/10 ${className}`}
    >
      <Clock size={12} />
      {count}
    </span>
  );
}

// One control's pending schedules plus an add form. Portalled to the body so
// a transformed ancestor (Nebula, framer) can't trap the fixed overlay.
export default function ScheduleSheet({ device, fn, onClose }: { device: UiDevice; fn: DeviceFunction; onClose: () => void }) {
  const target = scheduleTarget(device, fn);
  const now = useNow();
  const pending = useSchedules().filter((s) => s.deviceId === device.id && s.code === target?.code);
  const [delay, setDelay] = useState<number | "custom">(60);
  const [hours, setHours] = useState("1");
  const [minutes, setMinutes] = useState("0");
  const [value, setValue] = useState<boolean | string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!target) return null;

  const options: { value: boolean | string; label: string }[] =
    target.type === "Boolean"
      ? [
          { value: true, label: "Turn on" },
          { value: false, label: "Turn off" },
        ]
      : (target.range ?? []).map((v) => ({ value: v, label: v === "0" ? "Off" : `On · ${enumLabel(v, target)}` }));
  const delayMin = delay === "custom" ? (Number(hours) || 0) * 60 + (Number(minutes) || 0) : delay;

  async function save() {
    if (value === null || !target) return;
    setBusy(true);
    setError(null);
    try {
      await createSchedule({ deviceId: device.id, code: target.code, value, delayMin: Math.round(delayMin) });
      setValue(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function cancel(id: string) {
    try {
      await cancelSchedule(id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/60 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-label={`Schedule ${target.name}`}
        onClick={(e) => e.stopPropagation()}
        className="card max-h-[90vh] w-full max-w-md overflow-y-auto rounded-b-none rounded-t-3xl p-6 sm:rounded-3xl"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-400">Schedule</p>
            <p className="truncate text-lg font-semibold text-slate-900 dark:text-slate-100">
              {target.name} <span className="font-normal text-slate-400">· {device.name}</span>
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className="icon-btn">
            <X size={16} />
          </button>
        </div>

        {pending.length > 0 && (
          <ul className="mb-5 space-y-2">
            {pending.map((s) => (
              <li key={s.id} className="flex items-center gap-3 rounded-2xl bg-black/[0.03] px-3 py-2.5 dark:bg-white/[0.06]">
                <AlarmClock size={16} className="shrink-0 text-sky-500" />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    {actionLabel(target, s.value)} {relTime(s.runAt, now)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Set by {s.createdBy}</p>
                </div>
                <button onClick={() => cancel(s.id)} className="btn-ghost !px-3 !py-1.5 text-sm">
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        )}

        <span className={label}>In</span>
        <div className="mb-3 flex flex-wrap gap-2">
          {DELAYS.map((d) => (
            <button key={d.min} onClick={() => setDelay(d.min)} className={chip(delay === d.min)}>
              {d.label}
            </button>
          ))}
          <button onClick={() => setDelay("custom")} className={chip(delay === "custom")}>
            Custom
          </button>
        </div>
        {delay === "custom" && (
          <div className="mb-3 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <input type="number" min={0} max={168} value={hours} onChange={(e) => setHours(e.target.value)} className="field !w-20 !py-2" aria-label="Hours" />
            h
            <input type="number" min={0} max={59} value={minutes} onChange={(e) => setMinutes(e.target.value)} className="field !w-20 !py-2" aria-label="Minutes" />
            min
          </div>
        )}

        <span className={`${label} mt-4`}>Then</span>
        <div className="mb-5 flex flex-wrap gap-2">
          {options.map((o) => (
            <button key={String(o.value)} onClick={() => setValue(o.value)} className={chip(value === o.value)}>
              {o.label}
            </button>
          ))}
        </div>

        {error && <p className="mb-3 text-sm text-red-500">{error}</p>}
        <button onClick={save} disabled={busy || value === null || delayMin < 1} className="btn-primary w-full justify-center">
          {busy ? <Loader2 size={16} className="animate-spin" /> : <AlarmClock size={16} />}
          Save
        </button>
      </div>
    </div>,
    document.body,
  );
}
