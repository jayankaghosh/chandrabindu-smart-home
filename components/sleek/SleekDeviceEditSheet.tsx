"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Loader2, X, Check, ShieldAlert, Zap } from "lucide-react";
import type { UiDevice } from "@/lib/types";
import { CONTROLLABLE } from "./labels";
import { isFanLevel } from "@/lib/onCount";
import { reloadWattage, useWattage } from "../useWattage";

// Edit-Mode sheet for one device: rename it, move it to another room, relabel
// its controls, mark controls protected, and set a control's wattage by hand
// (blank = use the learned figure). Saves via the existing admin APIs
// (PATCH /api/devices/[id] for name/room/labels; PUT …/protect per changed
// control), then calls onSaved() so the caller can reload.
export default function SleekDeviceEditSheet({
  device,
  rooms,
  onClose,
  onSaved,
}: {
  device: UiDevice;
  rooms: { id: string; name: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const controls = device.functions.filter((f) => CONTROLLABLE.includes(f.type));

  const [name, setName] = useState(device.name);
  const [roomId, setRoomId] = useState(device.roomId);
  // Per-control label + protected, seeded from current values so we can diff.
  const initialLabels: Record<string, string> = {};
  const initialProtected: Record<string, boolean> = {};
  for (const f of controls) {
    initialLabels[f.code] = f.name;
    initialProtected[f.code] = !!f.protected;
  }
  const [labels, setLabels] = useState<Record<string, string>>(initialLabels);
  const [protectedMap, setProtectedMap] = useState<Record<string, boolean>>(initialProtected);
  // Manual wattage per "code" or "code::speed", as typed; seeded once the estimates load.
  const est = useWattage();
  const wattKeys = controls.flatMap((f) =>
    f.type === "Boolean" ? [f.code] : isFanLevel(f) ? (f.range ?? []).filter((l) => l !== "0").map((l) => `${f.code}::${l}`) : [],
  );
  const [initialWatts, setInitialWatts] = useState<Record<string, string> | null>(null);
  const [watts, setWatts] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!est || initialWatts) return;
    const seed: Record<string, string> = {};
    for (const k of wattKeys) {
      const e = est[`${device.id}::${k}`];
      seed[k] = e?.source === "manual" && e.watts !== null ? String(e.watts) : "";
    }
    setInitialWatts(seed);
    setWatts(seed);
    // wattKeys derives from the device, which doesn't change while the sheet is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [est, initialWatts]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      // Only send control labels the user actually changed (avoid pinning
      // every default label as an override).
      const changedLabels: Record<string, string> = {};
      for (const f of controls) {
        if (labels[f.code] !== initialLabels[f.code]) changedLabels[f.code] = labels[f.code];
      }
      const res = await fetch(`/api/devices/${device.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, roomId, controls: changedLabels }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Couldn't save changes");
      }
      // Protected flags: PUT only the ones that changed.
      for (const f of controls) {
        if (protectedMap[f.code] !== initialProtected[f.code]) {
          const pr = await fetch(`/api/devices/${device.id}/protect`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code: f.code, protected: protectedMap[f.code] }),
          });
          if (!pr.ok) {
            const d = await pr.json().catch(() => ({}));
            throw new Error(d.error || "Couldn't update protection");
          }
        }
      }
      for (const k of wattKeys) {
        if (!initialWatts || (watts[k] ?? "").trim() === (initialWatts[k] ?? "")) continue;
        const [code, level] = k.split("::");
        const v = (watts[k] ?? "").trim();
        const wr = await fetch("/api/wattage", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceId: device.id, code, level, watts: v === "" ? null : Number(v) }),
        });
        if (!wr.ok) {
          const d = await wr.json().catch(() => ({}));
          throw new Error(d.error || "Couldn't save the wattage");
        }
      }
      if (wattKeys.length) reloadWattage();
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 420, damping: 32 }}
        className="card max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-b-none rounded-t-3xl p-6 sm:rounded-3xl"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">Edit device</h2>
          <button onClick={onClose} aria-label="Close" className="icon-btn">
            <X size={16} />
          </button>
        </div>

        <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
          Device name
        </label>
        <input value={name} onChange={(e) => setName(e.target.value)} className="field mb-4" placeholder="Device name" />

        <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
          Room
        </label>
        <select value={roomId} onChange={(e) => setRoomId(e.target.value)} className="field mb-5">
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>

        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">Controls</p>
        {wattKeys.length > 0 && (
          <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
            Leave a wattage blank to use what the hub learns from the mains plug (shown faded).
          </p>
        )}
        <ul className="space-y-2">
          {controls.map((f) => (
            <li
              key={f.code}
              className="rounded-2xl border border-white/50 bg-white/40 p-3 dark:border-white/10 dark:bg-white/[0.05]"
            >
              <input
                value={labels[f.code] ?? ""}
                onChange={(e) => setLabels((m) => ({ ...m, [f.code]: e.target.value }))}
                className="field mb-2 !py-2"
                placeholder={f.code}
              />
              <button
                type="button"
                onClick={() => setProtectedMap((m) => ({ ...m, [f.code]: !m[f.code] }))}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                  protectedMap[f.code]
                    ? "bg-rose-500/15 text-rose-600 dark:text-rose-300"
                    : "bg-black/[0.03] text-slate-500 dark:bg-white/[0.04] dark:text-slate-400"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <ShieldAlert size={14} />
                  Protected {protectedMap[f.code] ? "· on" : "· off"}
                </span>
                {protectedMap[f.code] && <Check size={15} />}
              </button>
              {wattKeys.some((k) => k === f.code || k.startsWith(`${f.code}::`)) && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                  <span className="flex items-center gap-1.5">
                    <Zap size={14} /> Wattage
                  </span>
                  {wattKeys
                    .filter((k) => k === f.code || k.startsWith(`${f.code}::`))
                    .map((k) => {
                      const level = k.split("::")[1];
                      const learned = est?.[`${device.id}::${k}`];
                      return (
                        <label key={k} className="flex items-center gap-1">
                          {level && <span className="text-xs">{level}</span>}
                          <input
                            type="number"
                            min={0}
                            inputMode="decimal"
                            value={watts[k] ?? ""}
                            onChange={(e) => setWatts((m) => ({ ...m, [k]: e.target.value }))}
                            placeholder={learned?.source !== "manual" && learned?.watts != null ? `${Math.round(learned.watts)}` : "auto"}
                            aria-label={`${labels[f.code] || f.code}${level ? ` speed ${level}` : ""} wattage`}
                            className="field !w-20 !py-1.5"
                          />
                          <span className="text-xs">W</span>
                        </label>
                      );
                    })}
                </div>
              )}
            </li>
          ))}
        </ul>

        {error && <p className="mt-3 text-sm text-red-500">{error}</p>}

        <div className="mt-5 flex items-center justify-end gap-2">
          <button onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button onClick={save} disabled={saving || !name.trim()} className="btn-primary">
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
            Save
          </button>
        </div>
      </motion.div>
    </div>
  );
}
