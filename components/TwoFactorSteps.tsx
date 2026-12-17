"use client";

import { useState } from "react";
import { Check, Copy, KeyRound, Loader2 } from "lucide-react";

/** What the hub sends for the code step (login, or setting up from Settings). */
export interface Challenge {
  twoFactor: "verify" | "setup";
  challenge: string;
  secret?: string;
  otpauthUrl?: string;
  qr?: string;
}

/** The signed-in body /api/auth/2fa returns. */
export interface TwoFactorDone {
  backupCodes?: string[];
  backupLeft?: number;
}

/**
 * Asks for a code against a challenge. For setup it first shows the QR and the
 * secret to type in. Calls `onDone` once the hub accepts the code (the session
 * cookie is set by then), or `onExpired` when the challenge is too old.
 */
export function CodeStep({
  challenge,
  onDone,
  onExpired,
}: {
  challenge: Challenge;
  onDone: (body: TwoFactorDone) => void;
  onExpired: () => void;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setup = challenge.twoFactor === "setup";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/2fa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challenge: challenge.challenge, code }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return onDone(data);
      if (data.expired) return onExpired();
      setError(data.error || "That code didn't work");
      setCode("");
    } catch {
      setError("Network error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {setup && (
        <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
          <p>
            Scan this with an authenticator app (Google Authenticator, Microsoft
            Authenticator, 1Password, Authy…), then type the 6-digit code it shows.
          </p>
          {challenge.qr && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={challenge.qr}
              alt="QR code for your authenticator app"
              className="mx-auto h-48 w-48 rounded-xl bg-white p-2"
            />
          )}
          {challenge.secret && (
            <p className="text-center text-xs text-slate-500 dark:text-slate-400">
              Can&apos;t scan? Enter this key:
              <span className="mt-1 block select-all break-all font-mono text-sm tracking-wider text-slate-800 dark:text-slate-100">
                {challenge.secret.replace(/(.{4})/g, "$1 ").trim()}
              </span>
            </p>
          )}
        </div>
      )}
      {!setup && (
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Open your authenticator app and type the 6-digit code for this home.
          Lost your phone? Type one of your backup codes instead.
        </p>
      )}
      <div className="relative">
        <KeyRound
          size={16}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
        />
        <input
          autoFocus
          inputMode={setup ? "numeric" : "text"}
          autoComplete="one-time-code"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="field pl-10 text-center font-mono tracking-[0.3em]"
          placeholder={setup ? "123456" : "123456 or backup code"}
        />
      </div>
      {error && <p className="text-sm text-red-500">{error}</p>}
      <button type="submit" disabled={busy || code.trim().length < 6} className="btn-primary w-full py-3">
        {busy && <Loader2 size={16} className="animate-spin" />}
        {setup ? "Turn on" : "Verify"}
      </button>
    </form>
  );
}

/** Shows the ten backup codes once, with copy, until they say they've saved them. */
export function BackupCodes({ codes, onContinue }: { codes: string[]; onContinue: () => void }) {
  const [copied, setCopied] = useState(false);

  function copy() {
    const text = codes.join("\n");
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => setCopied(true));
      return;
    }
    // navigator.clipboard needs HTTPS; the hub is often plain HTTP on the LAN.
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
    setCopied(true);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Keep these backup codes somewhere safe. Each one signs you in once if you
        lose your phone. They won&apos;t be shown again.
      </p>
      <ul className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100/70 p-3 font-mono text-sm text-slate-800 dark:bg-white/[0.06] dark:text-slate-100">
        {codes.map((c) => (
          <li key={c} className="select-all text-center">{c}</li>
        ))}
      </ul>
      <div className="flex gap-2">
        <button type="button" onClick={copy} className="btn-ghost flex-1 justify-center">
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? "Copied" : "Copy"}
        </button>
        <button type="button" onClick={onContinue} className="btn-primary flex-1">
          I&apos;ve saved them
        </button>
      </div>
    </div>
  );
}
