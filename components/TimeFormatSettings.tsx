"use client";

import { useEffect, useState } from "react";
import { setTimeFormat, type TimeFormat } from "./clock";

export default function TimeFormatSettings() {
  const [format, setFormat] = useState<TimeFormat | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    fetch("/api/profile").then((r) => r.json()).then((p) => setFormat(p.timeFormat === "24" ? "24" : "12"), () => setError(true));
  }, []);

  async function pick(f: TimeFormat) {
    const was = format;
    setFormat(f);
    setError(false);
    const res = await fetch("/api/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ timeFormat: f }) }).catch(() => null);
    if (res?.ok) return setTimeFormat(f);
    setFormat(was);
    setError(true);
  }

  return (
    <div>
      <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">How times are shown to you in Theatre, on the TVs and on this website.</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Time format">
        {([["12", "12-hour", "6:30 PM"], ["24", "24-hour", "18:30"]] as const).map(([f, label, sample]) => (
          <button key={f} type="button" disabled={!format} aria-pressed={format === f} onClick={() => pick(f)} className={format === f ? "btn-primary" : "btn-ghost"}>
            {label} <span className="ml-1.5 opacity-70">{sample}</span>
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-500">That couldn&apos;t be saved or read. Try again.</p>}
    </div>
  );
}
