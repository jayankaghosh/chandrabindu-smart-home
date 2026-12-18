"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, CheckCircle2, Zap } from "lucide-react";
import type { Room } from "@/lib/types";
import { READING_TYPE } from "@/lib/powerReadings";

// Settings card: choose the mains power plug (an energy-monitoring plug on a
// grid-only socket). Admin-only. Its readings show on every screen, its being
// unreachable means the grid is out. Only the superadmin can switch it off, from the top bar.
export default function MainsSettings() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [mains, setMains] = useState<{ deviceId: string } | null>(null);
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/rooms")
      .then((r) => r.json())
      .then((d) => {
        setRooms(d.rooms ?? []);
        setMains(d.mains ?? null);
      })
      .catch(() => {});
  }, []);

  const options = useMemo(
    () =>
      rooms.flatMap((room) =>
        room.devices
          .filter((d) => d.functions.some((f) => f.type === READING_TYPE))
          .map((d) => ({ deviceId: d.id, label: `${room.name} · ${d.name}` })),
      ),
    [rooms],
  );

  const current = !mains
    ? "None"
    : (options.find((o) => o.deviceId === mains.deviceId)?.label ?? "A device that is no longer in the catalog");

  async function save(deviceId: string | null) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/mains", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Couldn't save");
      setMains(d.mains ?? null);
      setChoice("");
      setMsg("Saved. Reload other open screens to see the change.");
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
        A power-monitoring plug on a socket fed only by the grid. It leaves its room and lives in the
        top bar of every screen, with its voltage and power. When it can&apos;t be reached for 30
        seconds, the grid is out and the house is on the inverter. It stays on: only the superadmin
        can switch it off, from the top bar, and nothing else (routines, automations, the assistant)
        ever can.
      </p>

      <div className="mb-3 flex items-center gap-2 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
        <Zap size={16} className="shrink-0" />
        <span>
          Current: <b>{current}</b>
        </span>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm text-slate-600 dark:text-slate-300">
          <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Mains power plug</span>
          <select value={choice} onChange={(e) => setChoice(e.target.value)} disabled={busy} className="field w-72 max-w-full">
            <option value="">{options.length ? "Select a plug…" : "No power-monitoring plugs found"}</option>
            {options.map((o) => (
              <option key={o.deviceId} value={o.deviceId}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <button onClick={() => save(choice)} disabled={busy || !choice} className="btn-primary">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
          Save
        </button>
        {mains && (
          <button onClick={() => save(null)} disabled={busy} className="btn-ghost">
            No mains plug
          </button>
        )}
      </div>
      {msg && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{msg}</p>}
    </div>
  );
}
