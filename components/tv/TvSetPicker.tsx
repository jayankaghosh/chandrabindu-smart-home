"use client";

import { useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import type { Tv } from "@/lib/tvs";

interface Choice { id: string; name: string; detail: string; works: boolean }

/** Which TV set a stick is plugged into: what the hub finds on the network, each already checked (GET/PUT /api/tvs/[id]/set). */
export default function TvSetPicker({ tv, onDone }: { tv: Tv; onDone: (tv?: Tv) => void }) {
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const url = `/api/tvs/${encodeURIComponent(tv.id)}/set`;

  useEffect(() => {
    let live = true;
    setChoices(null);
    setError(null);
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => live && setChoices(d.choices))
      .catch(() => live && setError("The TVs couldn't be checked. Try again."));
    return () => { live = false; };
  }, [url, round]);

  async function choose(choice: string) {
    setSaving(choice);
    setError(null);
    try {
      const res = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ choice }) });
      const d = await res.json().catch(() => null);
      if (res.ok) return onDone(d.tv);
      setError(d?.error ?? "That didn't work. Try again.");
    } catch {
      setError("The hub can't be reached.");
    }
    setSaving(null);
  }

  return (
    <div>
      <p className="font-semibold text-slate-900 dark:text-slate-100">First, which TV is it plugged into?</p>
      <p className="mb-4 mt-1 text-sm text-slate-500 dark:text-slate-400">Each TV is checked to see if it can be controlled from here. It has to be on, and on the same Wi-Fi as the hub.</p>
      {!choices && !error && (
        <p role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500 dark:text-slate-400"><Loader2 size={18} className="animate-spin" /> Checking the TVs on your Wi-Fi…</p>
      )}
      <div className="space-y-2">
        {choices?.map((c) => (
          <button
            key={c.id}
            type="button"
            disabled={!!saving}
            onClick={() => void choose(c.id)}
            className="tile-off flex w-full items-center gap-3 rounded-2xl p-3.5 text-left transition active:scale-[0.98] disabled:opacity-60 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-400/60"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{c.name}</span>
              <span className={`block text-xs ${c.works ? "text-emerald-700 dark:text-emerald-400" : "text-slate-500 dark:text-slate-400"}`}>{c.detail}</span>
            </span>
            {saving === c.id && <Loader2 size={18} className="shrink-0 animate-spin" />}
          </button>
        ))}
      </div>
      <p role="alert" className="mt-3 text-center text-sm text-rose-600 empty:hidden dark:text-rose-400">{error}</p>
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={() => onDone()} className="tile-off h-12 flex-1 rounded-2xl font-medium">Back</button>
        <button type="button" disabled={(!choices && !error) || !!saving} onClick={() => setRound(round + 1)} className="tile-off flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl font-medium disabled:opacity-60"><RefreshCw size={16} /> Check again</button>
      </div>
    </div>
  );
}
