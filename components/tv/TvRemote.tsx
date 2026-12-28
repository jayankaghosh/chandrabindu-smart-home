"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, FastForward, Home, Minus, Play, Plus, Power, Rewind, VolumeX, X, type LucideIcon } from "lucide-react";
import type { Tv, TvKey } from "@/lib/tvs";

/** One TV's remote. Each press goes to the TV over the hub (POST /api/tvs/[id]/key). */
export default function TvRemote({ tv, onClose }: { tv: Tv; onClose: () => void }) {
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
  const arrow = "h-full w-full rounded-2xl";

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-md" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`${tv.name} remote`} onClick={(e) => e.stopPropagation()} className="card m-auto w-full max-w-xs p-5">
        <div className="mb-5 flex items-center justify-between gap-3">
          {key("power", "Power", Power, "h-12 w-12 shrink-0 rounded-full !text-rose-500")}
          <div className="min-w-0 text-center">
            <p className="truncate font-semibold text-slate-900 dark:text-slate-100">{tv.name}</p>
            {tv.model && tv.model !== tv.name && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{tv.model}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="icon-btn !h-12 !w-12 shrink-0">
            <X size={20} />
          </button>
        </div>

        <div className="mx-auto mb-5 grid aspect-square w-full max-w-[232px] grid-cols-3 grid-rows-3 gap-2">
          <span />
          {key("up", "Up", ChevronUp, arrow)}
          <span />
          {key("left", "Left", ChevronLeft, arrow)}
          <button
            type="button"
            onClick={() => void press("ok")}
            className="flex h-full w-full items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-400 text-lg font-semibold text-white shadow-lg transition active:scale-90 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-400/60 dark:from-white dark:to-white dark:text-slate-900"
          >
            OK
          </button>
          {key("right", "Right", ChevronRight, arrow)}
          <span />
          {key("down", "Down", ChevronDown, arrow)}
          <span />
        </div>

        <div className="grid grid-cols-6 gap-2">
          <div className="col-span-3">{key("back", "Back", ArrowLeft)}</div>
          <div className="col-span-3">{key("home", "Home", Home)}</div>
          <div className="col-span-2">{key("rewind", "Rewind", Rewind)}</div>
          <div className="col-span-2">{key("playPause", "Play or pause", Play)}</div>
          <div className="col-span-2">{key("forward", "Fast forward", FastForward)}</div>
          <div className="col-span-2">{key("volumeDown", "Volume down", Minus)}</div>
          <div className="col-span-2">{key("mute", "Mute or unmute", VolumeX)}</div>
          <div className="col-span-2">{key("volumeUp", "Volume up", Plus)}</div>
        </div>
        <p role="status" className="mt-3 text-center text-sm text-rose-600 empty:hidden dark:text-rose-400">{error}</p>
      </div>
    </div>,
    document.body,
  );
}
