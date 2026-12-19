"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";

type PQ = { lowV: number; highV: number; minSec: number; sagV: number };
const FIELDS: [keyof PQ, string][] = [
  ["lowV", "Low below (V)"],
  ["highV", "High above (V)"],
  ["minSec", "For at least (s)"],
  ["sagV", "Sudden drop of (V)"],
];

// Settings card: when the mains voltage counts as a problem (banner + Usage).
export default function PowerQualitySettings() {
  const [pq, setPq] = useState<Record<keyof PQ, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const fill = (d: PQ) => setPq({ lowV: String(d.lowV), highV: String(d.highV), minSec: String(d.minSec), sagV: String(d.sagV) });

  useEffect(() => {
    fetch("/api/power-quality")
      .then((r) => r.json())
      .then(fill)
      .catch(() => setMsg("Couldn't load the voltage limits."));
  }, []);

  if (!pq) return msg ? <p className="text-sm text-slate-500">{msg}</p> : <Loader2 size={16} className="animate-spin text-slate-400" />;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/power-quality", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(FIELDS.map(([k]) => [k, Number(pq![k])]))),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Couldn't save");
      fill(d);
      setMsg("Saved.");
    } catch (e2) {
      setMsg((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
        The mains plug watches the supply voltage. Low or high voltage lasting this long, or a sudden drop, shows a
        banner on every screen and is listed in Usage. Nothing is switched off.
      </p>
      <form onSubmit={save} className="flex flex-wrap items-end gap-3">
        {FIELDS.map(([k, label]) => (
          <label key={k} className="text-sm text-slate-600 dark:text-slate-300">
            <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
            <input value={pq[k]} onChange={(e) => setPq({ ...pq, [k]: e.target.value })} inputMode="numeric" className="field w-28" />
          </label>
        ))}
        <button type="submit" disabled={busy} className="btn-primary">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
          Save
        </button>
      </form>
      {msg && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{msg}</p>}
    </div>
  );
}
