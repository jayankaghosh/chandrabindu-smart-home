"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, MonitorSmartphone, Copy, Check, Tv, Send } from "lucide-react";

interface Device {
  id: string;
  client: string;
  label: string;
  ip: string | null;
  linkedAt: number;
  seenAt: number;
}

const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
/** The hub notes a device's use every 10 minutes. */
const lastUsed = (t: number) => (Date.now() - t < 11 * 60_000 ? "in use now" : `last used ${new Date(t).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`);

// Mints a short-lived pairing code (POST /api/pairing/code) the user enters on
// an external client (the Telegram bot, a TV app, a POS terminal, …) to link it
// to their account. The password is never typed into that client — it exchanges
// this code for a session token server-side.
export default function DevicePairing() {
  const [code, setCode] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [revoking, setRevoking] = useState<string | null>(null);

  const loadDevices = useCallback(async () => {
    const res = await fetch("/api/pairing/devices").catch(() => null);
    if (res?.ok) setDevices((await res.json()).devices);
  }, []);
  // While a code is up, the device that uses it appears by itself.
  useEffect(() => {
    loadDevices();
    if (!code) return;
    const t = setInterval(loadDevices, 4000);
    return () => clearInterval(t);
  }, [code, loadDevices]);

  async function revoke(d: Device) {
    if (!confirm(`Sign out ${d.label}? It will need a new code to sign in again.`)) return;
    setRevoking(d.id);
    setError(null);
    try {
      const res = await fetch(`/api/pairing/devices?id=${encodeURIComponent(d.id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || "Could not sign it out");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRevoking(null);
      loadDevices();
    }
  }

  useEffect(() => {
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  function startCountdown(expiresAt: number) {
    if (timer.current) clearInterval(timer.current);
    const tick = () => {
      const left = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left <= 0) {
        if (timer.current) clearInterval(timer.current);
        setCode(null);
      }
    };
    tick();
    timer.current = setInterval(tick, 1000);
  }

  async function generate() {
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      const res = await fetch("/api/pairing/code", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not generate a code");
      setCode(data.code);
      startCountdown(data.expiresAt);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard may be unavailable over plain HTTP — ignore */
    }
  }

  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div>
      <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
        Link an external client — the Telegram bot, a TV, a POS terminal — to your
        account. Generate a code and enter it on the device (for the Telegram bot,
        send{" "}
        <code className="rounded bg-slate-200/60 px-1 py-0.5 text-xs dark:bg-white/10">
          /pair &lt;code&gt;
        </code>
        ). The code is single-use and expires shortly. The device gets standard access, even
        from an admin account: it can control the house but not change its setup.
      </p>

      {code ? (
        <div className="flex items-center gap-3">
          <span className="font-mono text-2xl font-semibold tracking-[0.3em] text-slate-900 dark:text-slate-100">
            {code}
          </span>
          <button type="button" onClick={copy} className="icon-btn" title="Copy code">
            {copied ? <Check size={16} /> : <Copy size={16} />}
          </button>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            expires in {mins}:{secs}
          </span>
        </div>
      ) : (
        <button
          type="button"
          onClick={generate}
          disabled={loading}
          className="btn-primary"
        >
          {loading ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <MonitorSmartphone size={15} />
          )}
          Generate pairing code
        </button>
      )}

      {error && (
        <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error}</p>
      )}

      {devices.length > 0 && (
        <div className="mt-5 border-t border-white/50 pt-4 dark:border-white/10">
          <p className="mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">Your linked devices</p>
          <ul className="space-y-2">
            {devices.map((d) => {
              const Icon = d.client === "telegram" ? Send : Tv;
              return (
                <li key={d.id} className="flex items-center gap-3 rounded-xl border border-white/60 bg-white/50 px-3 py-2.5 backdrop-blur-md dark:border-white/10 dark:bg-white/[0.06]">
                  <Icon size={16} className="shrink-0 text-slate-400" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{d.label}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Linked {day(d.linkedAt)}, {lastUsed(d.seenAt)}
                      {d.ip ? ` · ${d.ip}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => revoke(d)}
                    disabled={revoking === d.id}
                    aria-label={`Revoke ${d.label}`}
                    className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-500/10 dark:text-rose-400"
                  >
                    {revoking === d.id ? <Loader2 size={13} className="animate-spin" /> : "Revoke"}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
