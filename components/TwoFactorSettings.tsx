"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, ShieldCheck, Smartphone } from "lucide-react";
import { BackupCodes, CodeStep, type Challenge } from "./TwoFactorSteps";

interface Status {
  required: boolean;
  enrolled: boolean;
  backupLeft: number;
}

/**
 * Settings > Sign-in security. Everyone: set up an authenticator app (or move it
 * to a new phone). Admins: require one for every account. Turning that on signs
 * out every other session; this device gets a fresh one from the hub.
 */
export default function TwoFactorSettings({ isAdmin }: { isAdmin: boolean }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/auth/2fa/settings");
    if (res.ok) setStatus(await res.json());
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function startSetup() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/2fa/enroll", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't start setup");
      setChallenge(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function setRequired(required: boolean) {
    if (required && !confirm("Everyone, you included on other devices, will need to sign in again with an authenticator code. Turn it on?")) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/2fa/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ required }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't change it");
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!status) return <Loader2 size={16} className="animate-spin text-slate-400" />;

  if (codes) {
    return <BackupCodes codes={codes} onContinue={() => { setCodes(null); load(); }} />;
  }

  if (challenge) {
    return (
      <div className="space-y-3">
        <CodeStep
          challenge={challenge}
          onDone={(body) => {
            setChallenge(null);
            if (body.backupCodes) setCodes(body.backupCodes);
            else load();
          }}
          onExpired={() => {
            setChallenge(null);
            setError("That took too long. Try again.");
          }}
        />
        <button type="button" onClick={() => setChallenge(null)} className="btn-ghost w-full justify-center">
          Cancel
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <Smartphone size={18} className="mt-0.5 shrink-0 text-slate-400" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium text-slate-800 dark:text-slate-200">
            {status.enrolled ? "Authenticator app is set up" : "No authenticator app yet"}
          </p>
          <p className="text-slate-500 dark:text-slate-400">
            {status.enrolled
              ? `${status.backupLeft} backup code${status.backupLeft === 1 ? "" : "s"} left. Setting up a new phone signs out your other devices.`
              : "Sign-in will ask for a 6-digit code from your phone."}
          </p>
        </div>
        <button type="button" onClick={startSetup} disabled={busy} className="btn-ghost shrink-0">
          {status.enrolled ? "New phone" : "Set up"}
        </button>
      </div>

      {isAdmin && (
        <label className="flex items-start gap-3 border-t border-white/50 pt-4 dark:border-white/10">
          <ShieldCheck size={18} className="mt-0.5 shrink-0 text-slate-400" />
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-medium text-slate-800 dark:text-slate-200">
              Require for everyone
            </span>
            <span className="block text-slate-500 dark:text-slate-400">
              Every account signs in with a password and a code, on the web and in
              the apps. People without an app set it up at their next sign-in.
            </span>
          </span>
          <input
            type="checkbox"
            checked={status.required}
            disabled={busy}
            onChange={(e) => setRequired(e.target.checked)}
            className="mt-1 h-5 w-5 shrink-0 accent-emerald-500"
          />
        </label>
      )}

      {error && <p className="text-sm text-red-500">{error}</p>}
    </div>
  );
}
