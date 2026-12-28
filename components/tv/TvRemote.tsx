"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, FastForward, Home, Minus, Play, Plus, Power, Rewind, Undo2, VolumeX, X, type LucideIcon } from "lucide-react";
import type { Tv, TvKey } from "@/lib/tvs";
import TvSetPicker from "./TvSetPicker";

/** One TV's remote, once the TV set has passed its check (TvSetPicker). Each press goes to the TV over the hub (POST /api/tvs/[id]/key). */
export default function TvRemote({ tv, canSetUp, onChange, onClose }: { tv: Tv; canSetUp: boolean; onChange: (tv: Tv) => void; onClose: () => void }) {
  const [choosing, setChoosing] = useState(canSetUp && tv.set.state === "unchecked");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Only the remote closes, not the panel or room under it.
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  async function press(key: TvKey) {
    navigator.vibrate?.(10);
    try {
      const res = await fetch(`/api/tvs/${encodeURIComponent(tv.id)}/key`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
      setError(res.ok ? null : ((await res.json().catch(() => null))?.error ?? "That didn't work. Try again."));
    } catch {
      setError("The hub can't be reached.");
    }
  }

  const key = (k: TvKey, label: string, Icon: LucideIcon, className = "h-14 w-full rounded-2xl") => (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => void press(k)}
      className={`tile-off flex items-center justify-center transition active:scale-90 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-400/60 ${className}`}
    >
      <Icon size={24} />
    </button>
  );
  /** A quarter of the ring round OK. */
  const side = (k: TvKey, label: string, Icon: LucideIcon, className: string) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => void press(k)}
      className={`absolute inset-0 flex transition-colors active:bg-slate-900/15 focus:outline-none focus-visible:bg-brand-400/40 dark:active:bg-white/20 ${className}`}
    >
      <Icon size={28} />
    </button>
  );

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-md" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`${tv.name} remote`} onClick={(e) => e.stopPropagation()} className="card m-auto w-full max-w-xs p-5">
        <div className="mb-5 flex items-center justify-between gap-3">
          {tv.set.state === "ok" && !choosing ? key("power", "Power", Power, "h-12 w-12 shrink-0 rounded-full !text-rose-500") : <span className="w-12 shrink-0" />}
          <div className="min-w-0 text-center">
            <p className="truncate font-semibold text-slate-900 dark:text-slate-100">{tv.name}</p>
            {tv.model && tv.model !== tv.name && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{tv.model}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="icon-btn !h-12 !w-12 shrink-0">
            <X size={20} />
          </button>
        </div>

        {tv.set.note && !choosing && (
          <div className="py-6 text-center">
            <p className="text-slate-600 dark:text-slate-300">{tv.set.note}{tv.set.state === "unchecked" && !canSetUp && " Ask an admin to open it once."}</p>
            {canSetUp && <button type="button" onClick={() => setChoosing(true)} className="btn-primary mt-5 h-12 w-full">Check another TV</button>}
          </div>
        )}
        {choosing ? <TvSetPicker tv={tv} onDone={(t) => { setChoosing(false); setError(null); if (t) onChange(t); }} /> : tv.set.state === "ok" && <>
        <div className="tile-off relative mx-auto mb-5 aspect-square w-full max-w-[232px] overflow-hidden rounded-full">
          {side("up", "Up", ChevronUp, "items-start justify-center pt-3 [clip-path:polygon(0_0,100%_0,50%_50%)]")}
          {side("right", "Right", ChevronRight, "items-center justify-end pr-3 [clip-path:polygon(100%_0,100%_100%,50%_50%)]")}
          {side("down", "Down", ChevronDown, "items-end justify-center pb-3 [clip-path:polygon(100%_100%,0_100%,50%_50%)]")}
          {side("left", "Left", ChevronLeft, "items-center justify-start pl-3 [clip-path:polygon(0_100%,0_0,50%_50%)]")}
          <button
            type="button"
            onClick={() => void press("ok")}
            className="absolute inset-[25%] flex items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-400 text-xl font-semibold text-white shadow-lg transition active:scale-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-400/60 dark:from-white dark:to-white dark:text-slate-900"
          >
            OK
          </button>
        </div>

        <div className="grid grid-cols-6 gap-2">
          <div className="col-span-3">{key("back", "Back", Undo2)}</div>
          <div className="col-span-3">{key("home", "Home", Home)}</div>
          <div className="col-span-2">{key("rewind", "Rewind", Rewind)}</div>
          <div className="col-span-2">{key("playPause", "Play or pause", Play)}</div>
          <div className="col-span-2">{key("forward", "Fast forward", FastForward)}</div>
          <div className="col-span-2">{key("volumeDown", "Volume down", Minus)}</div>
          <div className="col-span-2">{key("mute", "Mute or unmute", VolumeX)}</div>
          <div className="col-span-2">{key("volumeUp", "Volume up", Plus)}</div>
        </div>
        {canSetUp && (
          <button type="button" onClick={() => setChoosing(true)} className="mx-auto mt-3 block rounded-lg px-3 py-2 text-sm text-slate-500 underline-offset-4 hover:underline dark:text-slate-400">
            {tv.set.name ? `Plugged into ${tv.set.name}. Change` : "Change the TV it is plugged into"}
          </button>
        )}
        <p role="status" className="mt-3 text-center text-sm text-rose-600 empty:hidden dark:text-rose-400">{error}</p>
        </>}
      </div>
    </div>,
    document.body,
  );
}
