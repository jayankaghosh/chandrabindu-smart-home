"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Loader2, Lock, Power, PowerOff, RotateCw, X } from "lucide-react";
import type { Room } from "@/lib/types";
import type { DeviceStatusState } from "../useHomeData";
import { offlineDevices, whatsOn, type WhatsOnRow } from "@/lib/onCount";
import { enumLabel } from "./labels";

// Sheets behind the home status chips. Portalled to <body> so Nebula's
// transformed ancestors can't trap the fixed overlay.
function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/60 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-md flex-col rounded-t-[28px] bg-white shadow-2xl dark:bg-slate-900 sm:rounded-[28px]"
      >
        <div className="flex items-center justify-between gap-3 p-6 pb-3">
          <h2 className="text-lg font-semibold text-slate-800 dark:text-white">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-black/[0.04] text-slate-500 hover:bg-black/[0.08] dark:bg-white/10 dark:text-slate-300"
          >
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4">{children}</div>
        {footer && <div className="border-t border-black/5 p-4 dark:border-white/10">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

function RoomHeading({ name }: { name: string }) {
  return <p className="mb-2 mt-3 text-[13px] font-semibold uppercase tracking-wide text-slate-400">{name}</p>;
}

const rowCls = "flex items-center gap-3 rounded-2xl bg-black/[0.03] px-4 py-3 dark:bg-white/[0.06]";
const keyOf = (r: WhatsOnRow) => `${r.deviceId}:${r.code}`;

export function WhatsOnSheet({
  rooms,
  statusByDevice,
  sendCommand,
  appLocked,
  onClose,
}: {
  rooms: Room[] | null;
  statusByDevice: Record<string, DeviceStatusState>;
  sendCommand: (deviceId: string, code: string, value: unknown) => Promise<void>;
  appLocked?: boolean;
  onClose: () => void;
}) {
  const groups = useMemo(() => whatsOn(rooms, statusByDevice), [rooms, statusByDevice]);
  const rows = groups.flatMap((g) => g.rows);
  const actionable = rows.filter((r) => !r.locked);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  // sendCommand reverts the optimistic off on failure, so a sent row that is still listed failed.
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);

  const listed = rows.map(keyOf).join(",");
  useEffect(() => {
    const keys = new Set(listed.split(","));
    setSent((s) => (Array.from(s).every((k) => keys.has(k)) ? s : new Set(Array.from(s).filter((k) => keys.has(k)))));
  }, [listed, sent]);

  const turnOff = (list: WhatsOnRow[]) =>
    Promise.all(
      list.map(async (r) => {
        const k = keyOf(r);
        setBusy((s) => new Set(s).add(k));
        setSent((s) => {
          const n = new Set(s);
          n.delete(k);
          return n;
        });
        await sendCommand(r.deviceId, r.code, r.offValue);
        setBusy((s) => {
          const n = new Set(s);
          n.delete(k);
          return n;
        });
        setSent((s) => new Set(s).add(k));
      }),
    );

  return (
    <Sheet
      title={rows.length ? `What's on · ${rows.length}` : "What's on"}
      onClose={onClose}
      footer={
        actionable.length >= 2 ? (
          confirm ? (
            <div className="text-center">
              <p className="mb-1 font-semibold text-slate-800 dark:text-white">Turn off {actionable.length} things?</p>
              <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">Only what's listed here. Protected switches stay on.</p>
              <div className="flex justify-center gap-2">
                <button onClick={() => setConfirm(false)} className="btn-ghost">
                  Cancel
                </button>
                <button
                  onClick={() => {
                    setConfirm(false);
                    turnOff(actionable);
                  }}
                  disabled={appLocked}
                  className="btn-primary"
                >
                  <PowerOff size={15} /> Turn all off
                </button>
              </div>
            </div>
          ) : (
            <button onClick={() => setConfirm(true)} disabled={appLocked} className="btn-primary w-full justify-center">
              <PowerOff size={15} /> Turn all off
            </button>
          )
        ) : undefined
      }
    >
      {rows.length === 0 && <p className="py-8 text-center text-slate-500 dark:text-slate-400">Everything is off.</p>}
      {groups.map((g) => (
        <div key={g.roomId}>
          <RoomHeading name={g.roomName} />
          <div className="space-y-2">
            {g.rows.map((r) => {
              const k = keyOf(r);
              return (
                <div key={k} className={rowCls}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-800 dark:text-white">{r.name}</p>
                    <p className="truncate text-sm text-slate-500 dark:text-slate-400">
                      {r.deviceName}
                      {r.speed !== undefined && ` · ${enumLabel(r.speed, { code: r.code, name: r.name, type: "Enum" })}`}
                    </p>
                    {sent.has(k) && !busy.has(k) && <p className="text-sm text-red-500">Couldn&apos;t turn it off. Try again.</p>}
                  </div>
                  {r.locked ? (
                    <span aria-label="Room locked" title="Room locked" className="flex h-9 w-9 items-center justify-center text-slate-400">
                      <Lock size={16} />
                    </span>
                  ) : (
                    <button
                      onClick={() => turnOff([r])}
                      disabled={busy.has(k) || appLocked}
                      aria-label={`Turn off ${r.name}`}
                      className="flex shrink-0 items-center gap-1.5 rounded-xl bg-black/[0.06] px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-black/[0.1] disabled:opacity-50 dark:bg-white/10 dark:text-slate-100"
                    >
                      {busy.has(k) ? <Loader2 size={14} className="animate-spin" /> : <Power size={14} />}
                      Turn off
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </Sheet>
  );
}

export function OfflineSheet({
  rooms,
  statusByDevice,
  fetchDeviceStatus,
  onClose,
}: {
  rooms: Room[] | null;
  statusByDevice: Record<string, DeviceStatusState>;
  fetchDeviceStatus: (id: string, fresh?: boolean) => Promise<boolean>;
  onClose: () => void;
}) {
  const groups = useMemo(() => offlineDevices(rooms, statusByDevice), [rooms, statusByDevice]);
  const count = groups.reduce((n, g) => n + g.devices.length, 0);
  const [checking, setChecking] = useState<Set<string>>(new Set());

  const check = async (id: string) => {
    setChecking((s) => new Set(s).add(id));
    await fetchDeviceStatus(id, true);
    setChecking((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });
  };

  return (
    <Sheet
      title={count ? `Offline · ${count}` : "Offline"}
      onClose={onClose}
      footer={
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Offline usually means the panel lost power or Wi-Fi. They come back on their own once it&apos;s restored.
        </p>
      }
    >
      {count === 0 && <p className="py-8 text-center text-slate-500 dark:text-slate-400">Everything is online.</p>}
      {groups.map((g) => (
        <div key={g.roomId}>
          <RoomHeading name={g.roomName} />
          <div className="space-y-2">
            {g.devices.map((d) => (
              <div key={d.id} className={rowCls}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-800 dark:text-white">{d.name}</p>
                  {d.controls.length > 0 && <p className="truncate text-sm text-slate-500 dark:text-slate-400">{d.controls.join(" · ")}</p>}
                </div>
                <button
                  onClick={() => check(d.id)}
                  disabled={checking.has(d.id)}
                  aria-label={`Check ${d.name} again`}
                  className="flex shrink-0 items-center gap-1.5 rounded-xl bg-black/[0.06] px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-black/[0.1] disabled:opacity-50 dark:bg-white/10 dark:text-slate-100"
                >
                  {checking.has(d.id) ? <Loader2 size={14} className="animate-spin" /> : <RotateCw size={14} />}
                  Check again
                </button>
              </div>
            ))}
          </div>
        </div>
      ))}
    </Sheet>
  );
}
