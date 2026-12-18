"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Plus, Trash2 } from "lucide-react";

type Slab = { upTo: number | null; rate: number };
type Tariff = { slabs: Slab[]; fixedPerKw: number; sanctionedKw: number; taxPct: number; cycleDay: number; freeUnits: number };

// Settings card: the electricity tariff behind the Energy screen's bill estimate.
// Starts from Bescom domestic figures; copy the real ones from a bill.
export default function TariffSettings() {
  const [t, setT] = useState<Tariff | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/energy/tariff")
      .then((r) => r.json())
      .then((d) => setT(d.tariff))
      .catch(() => setMsg("Couldn't load the tariff."));
  }, []);

  if (!t) return msg ? <p className="text-sm text-slate-500">{msg}</p> : <Loader2 size={16} className="animate-spin text-slate-400" />;

  const set = (k: keyof Tariff, v: number) => setT({ ...t, [k]: v });
  const setSlab = (i: number, k: keyof Slab, v: number) => setT({ ...t, slabs: t.slabs.map((s, j) => (j === i ? { ...s, [k]: v } : s)) });

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/energy/tariff", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(t),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Couldn't save");
      setT(d.tariff);
      setMsg("Saved.");
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const field = (label: string, k: keyof Tariff, step = "any") => (
    <label className="text-sm text-slate-600 dark:text-slate-300">
      <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
      <input type="number" step={step} min={0} value={t[k] as number} onChange={(e) => set(k, Number(e.target.value))} className="field w-32" />
    </label>
  );

  return (
    <div>
      <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
        Used for the bill estimate on the Energy screen. Rates start as Bescom&apos;s standard domestic tariff for
        2026-27 (₹5.80 a unit plus 35 paise pension surcharge, ₹150 per kW, 9% tax). Set your sanctioned load,
        meter reading day and any Gruha Jyothi free units from your bill.
      </p>

      <p className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">Energy charge per unit (kWh)</p>
      <div className="mb-3 space-y-2">
        {t.slabs.map((s, i) => {
          const last = i === t.slabs.length - 1;
          const from = i === 0 ? 0 : (t.slabs[i - 1].upTo ?? 0);
          return (
            <div key={i} className="flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <span className="w-28">
                {last ? (i === 0 ? "All units" : `Above ${from}`) : `${from} to`}
              </span>
              {!last && (
                <input type="number" min={1} value={s.upTo ?? ""} onChange={(e) => setSlab(i, "upTo", Number(e.target.value))} className="field w-24" aria-label="Slab upper limit in units" />
              )}
              <span>units at ₹</span>
              <input type="number" step="0.01" min={0} value={s.rate} onChange={(e) => setSlab(i, "rate", Number(e.target.value))} className="field w-24" aria-label="Rate per unit" />
              {t.slabs.length > 1 && (
                <button
                  onClick={() => {
                    const slabs = t.slabs.filter((_, j) => j !== i);
                    slabs[slabs.length - 1] = { ...slabs[slabs.length - 1], upTo: null };
                    setT({ ...t, slabs });
                  }}
                  aria-label="Remove slab"
                  className="icon-btn h-8 w-8"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          );
        })}
        <button
          onClick={() => {
            const slabs = t.slabs.slice();
            const prev = slabs.length > 1 ? (slabs[slabs.length - 2].upTo ?? 0) : 0;
            slabs[slabs.length - 1] = { ...slabs[slabs.length - 1], upTo: prev + 100 };
            slabs.push({ upTo: null, rate: slabs[slabs.length - 1].rate });
            setT({ ...t, slabs });
          }}
          className="btn-ghost text-sm"
        >
          <Plus size={14} /> Add a slab
        </button>
      </div>

      <div className="mb-3 flex flex-wrap gap-3">
        {field("Fixed charge, ₹ per kW", "fixedPerKw")}
        {field("Sanctioned load, kW", "sanctionedKw")}
        {field("Electricity tax, %", "taxPct")}
        {field("Meter reading day", "cycleDay", "1")}
        {field("Free units (Gruha Jyothi), 0 = none", "freeUnits", "1")}
      </div>

      <button onClick={save} disabled={busy} className="btn-primary">
        {busy ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
        Save
      </button>
      {msg && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{msg}</p>}
    </div>
  );
}
