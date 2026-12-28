"use client";

import { useState } from "react";
import { Check, Loader2, Smartphone, Tv } from "lucide-react";
import { signInUrl } from "./pages";

/** The page of a TV's sign-in QR: opens the app, or approves here for a browser that is signed in. */
export default function ApproveDevice({ id, device, waiting, username }: { id: string; device: { name: string; ip: string | null } | null; waiting: boolean; username: string | null }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function approve() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/pairing/approve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || "That didn't work. Try again.");
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const note = "text-sm text-slate-500 dark:text-slate-400";
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-sm animate-scale-in p-8 text-center">
        <span className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl bg-brand-500/10 text-brand-600 dark:bg-white/10 dark:text-white">
          {done ? <Check size={30} /> : <Tv size={30} />}
        </span>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">{done ? "Signed in" : waiting ? "Sign in this TV?" : "This QR code has expired"}</h1>
        {done ? (
          <p className={`mt-2 ${note}`}>Look at the TV: it opens in a moment. You can sign it out in Settings, Link a device.</p>
        ) : !waiting ? (
          <p className={`mt-2 ${note}`}>Scan the new one on the TV.</p>
        ) : (
          <>
            {device && (
              <p className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                {device.name}
                {device.ip && <span className={`block font-normal ${note}`}>{device.ip}</span>}
              </p>
            )}
            <p className={`mb-6 mt-2 ${note}`}>Only do this for a TV in front of you. It can control the house and play films, but not change the setup.</p>
            <div className="flex flex-col gap-3">
              <a href={`chandrabindu://link/${id}`} className={username ? "btn-ghost py-3" : "btn-primary py-3"}>
                <Smartphone size={16} /> Open in the app
              </a>
              {username ? (
                <button type="button" onClick={approve} disabled={busy} className="btn-primary py-3">
                  {busy && <Loader2 size={16} className="animate-spin" />} Sign it in as {username}
                </button>
              ) : (
                <a href={signInUrl(`/link/${id}`)} className="btn-ghost py-3">Sign in here instead</a>
              )}
            </div>
          </>
        )}
        {error && <p className="mt-4 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      </div>
    </main>
  );
}
