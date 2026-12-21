"use client";

import { useEffect, useState } from "react";
import { stashDriveLink } from "./drive/driveLink";
import { useRouter } from "next/navigation";
import { Loader2, Lock, User } from "lucide-react";
import { BackupCodes, CodeStep, type Challenge } from "./TwoFactorSteps";

export default function LoginForm() {
  const router = useRouter();
  useEffect(stashDriveLink, []);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Two-factor: the code step after a correct password, then the backup codes once.
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);

  function enterHome() {
    router.replace("/");
    router.refresh();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.twoFactor) {
        setChallenge(data);
        return;
      }
      if (res.ok) return enterHome();
      if (data.needsOnboarding) {
        router.replace("/onboarding");
        return;
      }
      setError(data.error || "Login failed");
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-sm animate-scale-in p-8">
        <div className="mb-7 flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt="Logo"
            className="mb-4 h-16 w-16 rounded-2xl object-cover shadow-[0_12px_30px_-8px_rgba(16,24,40,0.4)]"
          />
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Welcome back
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {backupCodes
              ? "Your authenticator is set up"
              : challenge?.twoFactor === "setup"
                ? "This home needs an authenticator app"
                : challenge
                  ? "One more step"
                  : "Sign in with your username and password"}
          </p>
        </div>

        {backupCodes ? (
          <BackupCodes codes={backupCodes} onContinue={enterHome} />
        ) : challenge ? (
          <CodeStep
            challenge={challenge}
            onDone={(body) => (body.backupCodes ? setBackupCodes(body.backupCodes) : enterHome())}
            onExpired={() => {
              setChallenge(null);
              setPassword("");
              setError("That took too long. Sign in again.");
            }}
          />
        ) : (
        <form onSubmit={onSubmit}>
        <div className="space-y-3">
          <div className="relative">
            <User
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
            />
            <input
              type="text"
              autoFocus
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="field pl-10"
              placeholder="Username (admin for the owner)"
            />
          </div>

          <div className="relative">
            <Lock
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="field pl-10"
              placeholder="Password"
            />
          </div>
        </div>

        {error && <p className="mt-3 text-sm text-red-500">{error}</p>}

        <button
          type="submit"
          disabled={loading || !username || !password}
          className="btn-primary mt-5 w-full py-3"
        >
          {loading && <Loader2 size={16} className="animate-spin" />}
          {loading ? "Signing in…" : "Sign in"}
        </button>
        </form>
        )}
      </div>
    </main>
  );
}
