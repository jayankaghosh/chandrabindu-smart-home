"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BatteryCharging, Maximize2, Power, ShieldCheck, X, Zap } from "lucide-react";
import type { UiDevice } from "@/lib/types";
import { formatReading, READING_TYPE } from "@/lib/powerReadings";
import { usingNow } from "@/lib/switchCost";
import { useWattage } from "../useWattage";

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
  children,
}: {
  device: UiDevice;
  values: Record<string, unknown>;
  reachable: boolean | null;
  title?: string;
  note?: string;
  onClose: () => void;
  children?: ReactNode;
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
        {children}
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

// The gateway already waits out silence from the mains plug and checks it with a fresh connection; this only rides out a flicker on the live stream.
const OUT_AFTER_MS = 500;

type MainsState = "grid" | "off" | "out" | "checking";

// The mains plug's state ("out" about a minute after the power goes; shorter gaps are ignored), and when it went down.
function useMainsState(reachable: boolean | null | undefined): { state: MainsState; since: number | null } {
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
  if (reachable === true) return { state: "grid", since: null };
  if (downSince !== null && Date.now() - downSince >= OUT_AFTER_MS) return { state: "out", since: downSince };
  return { state: "checking", since: null };
}

export type MainsInfo = {
  device: UiDevice;
  /** The plug's on/off switch code. */
  code: string | null;
  /** Only the superadmin may switch the mains plug, from here. */
  canSwitch: boolean;
  send: (value: boolean) => void;
  values: Record<string, unknown>;
  reachable: boolean | null;
  state: MainsState;
  since: number | null;
  /** Every device's live values, for "Using now". */
  statusByDevice: Record<string, { values?: Record<string, unknown> }>;
};

// The mains plug and its live state, or null when none is chosen.
export function useMains(
  device: UiDevice | null,
  statusByDevice: Record<string, { reachable: boolean | null; values: Record<string, unknown> }>,
  { canSwitch, sendCommand }: { canSwitch: boolean; sendCommand: (deviceId: string, code: string, value: unknown) => void },
): MainsInfo | null {
  const st = device ? statusByDevice[device.id] : undefined;
  const live = useMainsState(device ? (st?.reachable ?? null) : null);
  if (!device) return null;
  const code = device.functions.find((f) => f.type === "Boolean" && f.code !== "child_lock")?.code ?? null;
  const values = st?.values ?? {};
  // Reachable but switched off: the grid is there, the plug just isn't passing it on.
  const state: MainsState = live.state === "grid" && code && values[code] === false ? "off" : live.state;
  return {
    device,
    code,
    canSwitch,
    send: (v) => code && sendCommand(device.id, code, v),
    values,
    reachable: st?.reachable ?? null,
    state,
    since: live.since,
    statusByDevice,
  };
}

// The lights and fans on now, by their learned wattage, and the rest of the mains reading.
function UsingNow({ info }: { info: MainsInfo }) {
  const est = useWattage();
  const power = info.device.functions.find((f) => f.code === "cur_power");
  const raw = power ? info.values[power.code] : undefined;
  if (!est || info.state !== "grid") return null;
  const mainsW = typeof raw === "number" ? raw / 10 ** (power?.scale ?? 0) : null;
  const u = usingNow(info.statusByDevice, est, info.device.id, mainsW);
  return (
    <div className="mt-3 rounded-2xl bg-black/[0.03] p-4 dark:bg-white/[0.06]">
      <p className="text-sm text-slate-500 dark:text-slate-400">Using now</p>
      <p className="font-semibold tabular-nums text-slate-800 dark:text-white">
        Lights & fans ≈ {u.watts} W{u.other !== null && <> · other ≈ {u.other} W</>}
      </p>
      {u.unknown > 0 && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {u.unknown} switch{u.unknown === 1 ? " is" : "es are"} on whose wattage is still being learned.
        </p>
      )}
    </div>
  );
}

function MainsPopup({ info, onClose }: { info: MainsInfo; onClose: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const at = info.since ? new Date(info.since).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
  const on = info.state !== "off";
  return (
    <ReadingsPopup
      device={info.device}
      values={info.values}
      reachable={info.reachable}
      title="Mains power"
      note={
        info.state === "out"
          ? `The mains plug can't be reached${at ? ` since ${at}` : ""}, so the grid supply is out. The house is running on the inverter.`
          : info.state === "off"
            ? "The mains plug is switched off, so the house is running on the inverter."
            : info.state === "grid"
              ? "On grid. Live, updating every second."
              : "Checking the mains plug…"
      }
      onClose={onClose}
    >
      <UsingNow info={info} />
      {info.code && info.state !== "out" && (
        <div className="mt-3 rounded-2xl bg-black/[0.03] p-4 dark:bg-white/[0.06]">
          {!confirm ? (
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-slate-500 dark:text-slate-400">Mains plug</p>
                <p className="font-semibold text-slate-800 dark:text-white">{on ? "On" : "Off"}</p>
              </div>
              {info.canSwitch ? (
                <button
                  onClick={() => (on ? setConfirm(true) : info.send(true))}
                  className={on ? "btn-ghost" : "btn-primary"}
                >
                  <Power size={15} /> {on ? "Turn off" : "Turn on"}
                </button>
              ) : (
                <span className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400">
                  <ShieldCheck size={15} /> Only the superadmin can switch it
                </span>
              )}
            </div>
          ) : (
            <div>
              <p className="mb-3 text-sm text-slate-700 dark:text-slate-200">
                Turn the mains plug off? The inverter stops taking power from the grid and the house runs on battery
                until you turn it back on here.
              </p>
              <div className="flex justify-end gap-2">
                <button onClick={() => setConfirm(false)} className="btn-ghost">
                  <X size={15} /> Cancel
                </button>
                <button
                  onClick={() => {
                    info.send(false);
                    setConfirm(false);
                  }}
                  className="btn-primary"
                >
                  <Power size={15} /> Turn off
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </ReadingsPopup>
  );
}

// A small top-bar button on every screen: a bolt with a status dot (and the
// voltage on wider screens). Tap for the full readings.
export function MainsButton({ info, className }: { info: MainsInfo; className: string }) {
  const [open, setOpen] = useState(false);
  const volts = info.device.functions.find((f) => f.code === "cur_voltage");
  const label =
    info.state === "out"
      ? "Mains out, on inverter"
      : info.state === "off"
        ? "Mains plug switched off, on inverter"
        : info.state === "grid"
          ? "Mains power: on grid"
          : "Mains power: checking";
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label={label} title={label} className={`${className} relative sm:w-auto sm:gap-1.5 sm:px-3`}>
        <Zap size={16} className={info.state === "out" || info.state === "off" ? "text-amber-500" : ""} />
        {info.state === "grid" && volts && (
          <span className="hidden text-xs font-semibold tabular-nums sm:inline">{formatReading(volts, info.values[volts.code])}</span>
        )}
        <span
          className={`absolute right-1.5 top-1.5 h-2 w-2 rounded-full ring-2 ring-white dark:ring-slate-900 ${
            info.state === "out" || info.state === "off" ? "bg-amber-500" : info.state === "grid" ? "bg-emerald-500" : "bg-slate-400"
          }`}
        />
      </button>
      {open && <MainsPopup info={info} onClose={() => setOpen(false)} />}
    </>
  );
}

// Shown only while the grid is out: a slim amber strip under the top bar.
export function MainsBanner({ info, className = "" }: { info: MainsInfo; className?: string }) {
  const [open, setOpen] = useState(false);
  if (info.state !== "out" && info.state !== "off") return null;
  const at = info.since ? new Date(info.since).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={`flex w-full items-center justify-center gap-2 bg-amber-500 px-4 py-1.5 text-sm font-semibold text-white ${className}`}
      >
        <BatteryCharging size={15} />
        {info.state === "off" ? "Mains plug switched off · on inverter" : <>Mains out · on inverter{at && ` since ${at}`}</>}
      </button>
      {open && <MainsPopup info={info} onClose={() => setOpen(false)} />}
    </>
  );
}
