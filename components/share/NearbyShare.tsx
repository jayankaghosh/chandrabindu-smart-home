"use client";

import { useEffect, useRef, useState } from "react";
import { Laptop, Send, Smartphone, Tablet, Download, X, Wifi } from "lucide-react";
import LanOnly from "../drive/LanOnly";
import { fmtSize } from "../drive/DriveViewer";
import GuestName, { GUEST_KEY, guestNameError } from "./GuestName";
import { useNearbyShare } from "./useNearbyShare";
import type { FileRow, Peer } from "./shareClient";

const DeviceIcon = ({ d }: { d: Peer["device"] }) => {
  const I = d === "phone" ? Smartphone : d === "tablet" ? Tablet : Laptop;
  return <I size={22} className="shrink-0 text-slate-500 dark:text-slate-300" />;
};

const GuestPill = () => <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">Guest</span>;

function rowStatus(f: FileRow) {
  if (f.status === "waiting") return "Waiting";
  if (f.status === "active") return `${f.size ? Math.floor((f.done / f.size) * 100) : 100}% · ${fmtSize(f.speed)}/s`;
  if (f.status === "done") return "Done";
  if (f.status === "cancelled") return "Cancelled";
  return "Failed";
}

function Rows({ files, onCancel, onBig }: { files: FileRow[]; onCancel: (id: string) => void; onBig: (id: string, ok: boolean) => void }) {
  if (!files.length) return null;
  return (
    <ul className="flex flex-col gap-2">
      {files.map((f) => (
        <li key={f.id} className="card flex flex-col gap-2 p-3">
          <div className="flex items-center gap-3">
            {f.dir === "receive" ? <Download size={18} className="shrink-0 text-slate-400" /> : <Send size={18} className="shrink-0 text-slate-400" />}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{f.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {fmtSize(f.size)} · {f.status === "warn" ? "Waiting" : rowStatus(f)}
              </p>
            </div>
            {(f.status === "waiting" || f.status === "active") && (
              <button className="icon-btn !h-8 !w-8" aria-label={`Cancel ${f.name}`} onClick={() => onCancel(f.id)}>
                <X size={15} />
              </button>
            )}
          </div>
          {f.status === "active" && (
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-300/50 dark:bg-white/10">
              <div className="h-full rounded-full bg-teal-500 transition-all" style={{ width: `${f.size ? (f.done / f.size) * 100 : 100}%` }} />
            </div>
          )}
          {f.status === "warn" && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-amber-700 dark:text-amber-300">This file is over 2 GB. A phone browser may not be able to save it.</p>
              <div className="flex gap-2">
                <button className="btn-primary" onClick={() => onBig(f.id, true)}>Receive anyway</button>
                <button className="btn-ghost" onClick={() => onBig(f.id, false)}>Skip</button>
              </div>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function NearbyShare({ account }: { account: string | null }) {
  const { client, state, peers, files, start } = useNearbyShare();
  const [net, setNet] = useState<{ home: boolean; lanUrl: string | null } | null>(null);
  const [guest, setGuest] = useState<string | null>(null);
  const [guestLoaded, setGuestLoaded] = useState(false);
  const [role, setRole] = useState<"send" | "receive" | null>(null);
  const [drag, setDrag] = useState(false);
  const pick = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/net").then((r) => r.json()).then(setNet).catch(() => setNet({ home: true, lanUrl: null }));
    setGuest(localStorage.getItem(GUEST_KEY));
    setGuestLoaded(true);
  }, []);

  if (!state || !net || !guestLoaded) return null;
  const lanUrl = state.lanUrl ?? net.lanUrl;
  if (!net.home || state.error === "lanOnly") return <LanOnly lanUrl={lanUrl} href={lanUrl ? `${lanUrl.replace(/\/$/, "")}/share` : undefined} />;

  const nameProblem = !account && (state.error === "nameTaken" || state.error === "badName") ? state.error : null;
  if (!account && (!guest || nameProblem)) {
    return (
      <GuestName
        initial={guest ?? ""}
        error={guestNameError(nameProblem)}
        onDone={(n) => {
          localStorage.setItem(GUEST_KEY, n);
          setGuest(n);
          if (role) start(role, n);
        }}
      />
    );
  }

  const go = (r: "send" | "receive") => {
    setRole(r);
    start(r, guest ?? undefined);
  };
  const addFiles = (list: FileList | File[] | null) => list && client?.addFiles(Array.from(list));
  const notice = state.notice && <p className="card p-3 text-center text-sm text-slate-700 dark:text-slate-200">{state.notice}</p>;
  const rows = <Rows files={files} onCancel={(id) => client?.cancel(id)} onBig={(id, ok) => client?.resolveBig(id, ok)} />;
  const leave = (
    <button className="btn-ghost self-center" onClick={() => client?.leave()}>
      Back
    </button>
  );

  if (state.phase === "idle" || state.phase === "starting") {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4">
        {state.error === "busy" && <p className="card p-3 text-center text-sm">Too many devices are using Nearby Share right now.</p>}
        {state.error === "network" && <p className="card p-3 text-center text-sm">Can&apos;t reach the hub.</p>}
        <div className="grid grid-cols-2 gap-3">
          <button className="btn-primary !py-6 text-base" disabled={state.phase === "starting"} onClick={() => go("send")}>Send</button>
          <button className="btn-ghost !py-6 text-base" disabled={state.phase === "starting"} onClick={() => go("receive")}>Receive</button>
        </div>
      </div>
    );
  }

  if (state.phase === "connected") {
    const name = state.partner?.name;
    return (
      <div
        className={`mx-auto flex max-w-md flex-col gap-3 rounded-3xl ${drag ? "ring-2 ring-teal-400" : ""}`}
        onDragOver={(e) => { if (state.role === "send") { e.preventDefault(); setDrag(true); } }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (state.role === "send") addFiles(e.dataTransfer.files); }}
      >
        <p className="text-center text-base font-medium text-slate-800 dark:text-slate-100">Connected to {name}</p>
        {state.relay && <p className="flex items-center justify-center gap-2 rounded-xl bg-amber-500/15 p-2 text-sm text-amber-800 dark:text-amber-200"><Wifi size={15} />Sending through the hub (slower)</p>}
        {state.role === "send" && (
          <>
            <input ref={pick} type="file" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            <button className="btn-primary" onClick={() => pick.current?.click()}>Add files</button>
          </>
        )}
        {rows}
        <button className="btn-ghost" onClick={() => client?.close()}>Close connection</button>
      </div>
    );
  }

  if (state.phase === "waiting") {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4 text-center">
        <p className="card p-6 text-base text-slate-800 dark:text-slate-100">Waiting for {state.partner?.name} to accept</p>
        <button className="btn-ghost" onClick={() => client?.close()}>Cancel</button>
      </div>
    );
  }

  if (state.role === "receive") {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-3">
        {notice}
        {state.requests.map((r) => (
          <div key={r.peerId} className="card flex flex-col gap-3 p-4">
            <p className="flex items-center gap-2 text-base text-slate-800 dark:text-slate-100">
              <DeviceIcon d={r.device} />
              {r.name} wants to send you files
            </p>
            <div className="flex gap-2">
              <button className="btn-primary flex-1" onClick={() => client?.answer(r.peerId, true)}>Accept</button>
              <button className="btn-ghost flex-1" onClick={() => client?.answer(r.peerId, false)}>Decline</button>
            </div>
          </div>
        ))}
        {!state.requests.length && (
          <div className="card p-6 text-center">
            <p className="text-base font-medium text-slate-800 dark:text-slate-100">Waiting for someone to send</p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Visible as {state.self?.name}</p>
          </div>
        )}
        {rows}
        {leave}
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-3">
      {notice}
      {peers.length === 0 ? (
        <p className="card p-6 text-center text-sm text-slate-600 dark:text-slate-300">Looking for devices. Ask the other person to open Nearby Share and tap Receive.</p>
      ) : (
        peers.map((p) => (
          <button key={p.peerId} className="card flex items-center gap-3 p-4 text-left transition hover:bg-white/70 dark:hover:bg-white/[0.1]" onClick={() => client?.request(p.peerId)}>
            <DeviceIcon d={p.device} />
            <span className="min-w-0 flex-1 truncate text-base font-medium text-slate-800 dark:text-slate-100">{p.name}</span>
            {p.guest && <GuestPill />}
          </button>
        ))
      )}
      {rows}
      {leave}
    </div>
  );
}
