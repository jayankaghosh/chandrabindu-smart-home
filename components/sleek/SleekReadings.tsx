"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BatteryCharging, Maximize2, X, Zap } from "lucide-react";
import type { UiDevice } from "@/lib/types";
import { formatReading, READING_TYPE } from "@/lib/powerReadings";

// Energy is a per-report increment, not a running total, so it isn't shown yet.
export const readingsOf = (device: UiDevice) =>
  device.functions.filter((f) => f.type === READING_TYPE && f.code !== "add_ele");

// A small "⚡ 412 W" chip for a device card's header; tap to open the full popup.
export function ReadingsChip({
  device,
  values,
  offline,
  onOpen,
}: {
  device: UiDevice;
  values: Record<string, unknown>;
  offline?: boolean;
  onOpen: () => void;
}) {
  const power = readingsOf(device).find((f) => f.code === "cur_power");
  if (!power) return null;
  return (
    <button
      onClick={onOpen}
      aria-label={`${device.name} power readings`}
      className={`flex items-center gap-1.5 rounded-full bg-black/[0.04] px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-600 transition hover:bg-black/[0.08] dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15 ${offline ? "opacity-50" : ""}`}
    >
      <Zap size={12} className="text-amber-500 dark:text-white" />
      {formatReading(power, values[power.code])}
      <Maximize2 size={11} className="text-slate-400" />
    </button>
  );
}

// Full readings for one device, live. While it is open it asks the hub to
// re-measure every second (the hub drops back to every 5 s once it closes).
export function ReadingsPopup({
  device,
  values,
  reachable,
  title,
  note,
  onClose,
}: {
  device: UiDevice;
  values: Record<string, unknown>;
  reachable: boolean | null;
  title?: string;
  note?: string;
  onClose: () => void;
}) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const watch = () => fetch(`/api/devices/${device.id}/readings`, { method: "POST" }).catch(() => undefined);
    watch();
    const t = setInterval(watch, 3000);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    return () => {
      clearInterval(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [device.id]);

  const readings = readingsOf(device);
  const power = readings.find((f) => f.code === "cur_power");
  const others = readings.filter((f) => f !== power);

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/60 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={`${title ?? device.name} readings`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-[28px] bg-white p-6 shadow-2xl dark:bg-slate-900 sm:rounded-[28px]"
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-400">{title ?? "Power readings"}</p>
            <p className="text-lg font-semibold text-slate-800 dark:text-white">{device.name}</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-black/[0.04] text-slate-500 hover:bg-black/[0.08] dark:bg-white/10 dark:text-slate-300"
          >
            <X size={18} />
          </button>
        </div>
        {power && (
          <div className="mb-4 rounded-2xl bg-black/[0.03] p-5 dark:bg-white/[0.06]">
            <p className="text-sm text-slate-500 dark:text-slate-400">{power.name}</p>
            <p className="text-4xl font-semibold tabular-nums text-slate-800 dark:text-white">
              {formatReading(power, values[power.code])}
            </p>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          {others.map((f) => (
            <div key={f.code} className="rounded-2xl bg-black/[0.03] p-4 dark:bg-white/[0.06]">
              <p className="text-sm text-slate-500 dark:text-slate-400">{f.name}</p>
              <p className="text-2xl font-semibold tabular-nums text-slate-800 dark:text-white">{formatReading(f, values[f.code])}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <span
            className={`h-2 w-2 rounded-full ${reachable === false ? "bg-amber-500" : reachable ? "bg-emerald-500" : "bg-slate-400"}`}
          />
          {note ?? (reachable === false ? "Not reachable right now" : reachable ? "Live, updating every second" : "Waiting for the device")}
        </p>
      </div>
    </div>,
    document.body,
  );
}

const OUT_AFTER_MS = 30_000; // a Wi-Fi blip or gateway restart isn't a power cut

// The mains plug's state, with a 30 s grace before "out": "grid" | "out" | "checking".
export function useMainsState(reachable: boolean | null | undefined): "grid" | "out" | "checking" {
  const [downSince, setDownSince] = useState<number | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    if (reachable === false) setDownSince((d) => d ?? Date.now());
    else setDownSince(null);
  }, [reachable]);
  useEffect(() => {
    if (downSince === null) return;
    const t = setTimeout(() => tick((n) => n + 1), OUT_AFTER_MS - (Date.now() - downSince) + 50);
    return () => clearTimeout(t);
  }, [downSince]);
  if (reachable === true) return "grid";
  if (downSince !== null && Date.now() - downSince >= OUT_AFTER_MS) return "out";
  return "checking";
}

// Floating mains status on every screen: grid power and voltage, or "Mains out".
export function MainsPill({
  device,
  values,
  reachable,
}: {
  device: UiDevice;
  values: Record<string, unknown>;
  reachable: boolean | null | undefined;
}) {
  const [open, setOpen] = useState(false);
  const state = useMainsState(reachable);
  const fn = (code: string) => device.functions.find((f) => f.code === code);
  const power = fn("cur_power");
  const volts = fn("cur_voltage");

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="Mains power"
        className={`fixed bottom-5 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold tabular-nums shadow-lg backdrop-blur-md transition ${
          state === "out"
            ? "bg-amber-500 text-white"
            : "bg-white/80 text-slate-700 dark:bg-slate-900/80 dark:text-slate-200"
        }`}
      >
        {state === "out" ? (
          <>
            <BatteryCharging size={14} /> Mains out · on inverter
          </>
        ) : state === "grid" ? (
          <>
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            On grid
            {power && <span>· {formatReading(power, values[power.code])}</span>}
            {volts && <span>· {formatReading(volts, values[volts.code])}</span>}
          </>
        ) : (
          <>
            <span className="h-2 w-2 rounded-full bg-slate-400" /> Mains · checking
          </>
        )}
      </button>
      {open && (
        <ReadingsPopup
          device={device}
          values={values}
          reachable={reachable ?? null}
          title="Mains power"
          note={
            state === "out"
              ? "The mains plug can't be reached, so the grid supply is out. The house is running on the inverter."
              : state === "grid"
                ? "On grid. Live, updating every second."
                : "Checking the mains plug…"
          }
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

// The mains pill wired to the shared live data: renders nothing until a mains plug is chosen.
export function MainsStatus({
  rooms,
  mains,
  statusByDevice,
}: {
  rooms: { devices: UiDevice[] }[] | null;
  mains: { deviceId: string } | null;
  statusByDevice: Record<string, { reachable: boolean | null; values: Record<string, unknown> }>;
}) {
  const device = mains && rooms?.flatMap((r) => r.devices).find((d) => d.id === mains.deviceId);
  if (!device) return null;
  const st = statusByDevice[device.id];
  return <MainsPill device={device} values={st?.values ?? {}} reachable={st?.reachable} />;
}
