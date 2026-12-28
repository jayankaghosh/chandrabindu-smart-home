"use client";

import { useEffect, useState } from "react";
import { ChevronRight, Loader2, Tv as TvIcon } from "lucide-react";
import type { Tv } from "@/lib/tvs";
import TvRemote from "./TvRemote";

/** The house's TVs, each opening its remote. With `roomId`, only that room's, and nothing at all when it has none. */
export default function TvCards({ roomId, title }: { roomId?: string; title?: string }) {
  const [tvs, setTvs] = useState<Tv[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<Tv | null>(null);
  const [canSetUp, setCanSetUp] = useState(false);

  useEffect(() => {
    fetch("/api/tvs")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { setTvs(d.tvs); setCanSetUp(d.canSetUp); })
      .catch(() => setFailed(true));
  }, []);

  const shown = (tvs ?? []).filter((t) => !roomId || t.roomId === roomId);
  const note = "px-1 py-10 text-center text-slate-500 dark:text-slate-400";
  if (!shown.length) {
    if (roomId) return null;
    if (failed) return <p className={note}>The TVs couldn’t be loaded. Try again in a moment.</p>;
    if (!tvs) return <Loader2 className="mx-auto my-10 animate-spin text-slate-400" />;
    return <p className={note}>No TVs yet. Sign in to the Chandrabindu app on a TV and it shows up here.</p>;
  }
  return (
    <div>
      {title && <p className="mb-2.5 px-1 text-[13px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">{title}</p>}
      <div className={roomId ? "grid gap-3 sm:grid-cols-2" : "grid gap-3 sm:grid-cols-2 lg:grid-cols-3"}>
        {shown.map((tv) => (
          <button
            key={tv.id}
            type="button"
            onClick={() => setOpen(tv)}
            className="tile-off flex w-full items-center gap-4 rounded-[26px] p-4 text-left transition active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-400/60"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white dark:from-white dark:to-white dark:text-slate-900">
              <TvIcon size={22} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{tv.name}</span>
              <span className="block truncate text-sm text-slate-500 dark:text-slate-400">{tv.room ? tv.model || "Open the remote" : "No room picked in its settings"}</span>
            </span>
            <ChevronRight size={20} className="shrink-0 text-slate-300 dark:text-slate-600" />
          </button>
        ))}
      </div>
      {open && (
        <TvRemote
          tv={open}
          canSetUp={canSetUp}
          onChange={(tv) => { setOpen(tv); setTvs((all) => all?.map((t) => (t.id === tv.id ? tv : t)) ?? null); }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
