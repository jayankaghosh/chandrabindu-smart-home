"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Loader2,
  UserPlus,
  UserCheck,
  UserX,
  Trash2,
  KeyRound,
  ShieldCheck,
  Smartphone,
  X,
  Check,
} from "lucide-react";

interface PublicUser {
  username: string;
  createdAt: number;
  role: "admin" | "user";
  twoFactor: boolean;
  disabled: boolean;
}

const ROLES = [
  { value: "user", label: "Standard" },
  { value: "admin", label: "Admin" },
] as const;

export default function UsersManager() {
  const [users, setUsers] = useState<PublicUser[] | null>(null);
  const [me, setMe] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Add-user form
  const [newName, setNewName] = useState("");
  const [newPass, setNewPass] = useState("");
  const [newRole, setNewRole] = useState<PublicUser["role"]>("user");
  const [adding, setAdding] = useState(false);

  // Per-user password reset
  const [resetFor, setResetFor] = useState<string | null>(null);
  const [resetPass, setResetPass] = useState("");
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/users");
    if (!res.ok) return;
    const data = await res.json();
    setUsers(data.users);
    setMe(String(data.me ?? "").toLowerCase());
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setAdding(true);
    setError(null);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: newName, password: newPass, role: newRole }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add user");
      setNewName("");
      setNewPass("");
      setNewRole("user");
      load();
    } catch (e2) {
      setError((e2 as Error).message);
    } finally {
      setAdding(false);
    }
  }

  async function remove(username: string) {
    setBusy(username);
    setError(null);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(username)}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to remove user");
      load();
    } catch (e2) {
      setError((e2 as Error).message);
    } finally {
      setBusy(null);
    }
  }

  /** A role change or an authenticator reset; reloads the list either way. */
  async function change(username: string, path: string, init: RequestInit, failure: string) {
    setBusy(username);
    setError(null);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(username)}${path}`, init);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || failure);
      load();
    } catch (e2) {
      setError((e2 as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const setRole = (u: PublicUser, role: PublicUser["role"]) =>
    change(u.username, "", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    }, "Failed to change the role");

  const setDisabled = (u: PublicUser, disabled: boolean) => {
    if (disabled && !confirm(`Turn off ${u.username}? They'll be signed out everywhere and can't sign in until you turn them on again. Nothing they saved is deleted.`)) return;
    change(u.username, "", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ disabled }),
    }, disabled ? "Failed to turn them off" : "Failed to turn them on");
  };

  const resetTwoFactor = (u: PublicUser) => {
    if (!confirm(`Reset ${u.username}'s authenticator? They'll be signed out and set up a new one at their next sign-in.`)) return;
    change(u.username, "/2fa", { method: "DELETE" }, "Failed to reset");
  };

  async function resetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetFor) return;
    setBusy(resetFor);
    setResetMsg(null);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(resetFor)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: resetPass }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setResetMsg("Password updated.");
      setResetPass("");
      setResetFor(null);
    } catch (e2) {
      setResetMsg((e2 as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
        Standard users can view rooms, run routines and control devices, but
        can&apos;t add or change anything. Admins can do everything the owner
        can, including managing users. A user you turn off is signed out
        everywhere and can&apos;t sign in, but keeps everything they saved for
        when you turn them on again. Nobody can turn off or delete themselves or the
        owner&apos;s <span className="font-medium text-slate-700 dark:text-slate-200">admin</span> account.
      </p>

      {/* Existing users */}
      {users && users.length > 0 && (
        <ul className="mb-4 space-y-2">
          {users.map((u) => (
            <li
              key={u.username}
              className="rounded-xl border border-white/60 dark:border-white/10 bg-white/50 dark:bg-white/[0.06] px-3 py-2.5 backdrop-blur-md"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className={`truncate text-sm font-medium text-slate-800 dark:text-slate-200 ${u.disabled ? "opacity-50" : ""}`}>
                    {u.username}
                  </span>
                  {u.disabled && (
                    <span className="shrink-0 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">Off</span>
                  )}
                  {u.username.toLowerCase() === me && (
                    <span className="text-xs text-slate-400">(you)</span>
                  )}
                  {u.twoFactor && (
                    <span title="Authenticator app set up"><Smartphone size={12} className="shrink-0 text-emerald-500" /></span>
                  )}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  {u.username.toLowerCase() === me ? (
                    <span className="px-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                      {u.role === "admin" ? "Admin" : "Standard"}
                    </span>
                  ) : (
                    <select
                      value={u.role}
                      disabled={busy === u.username}
                      onChange={(e) => setRole(u, e.target.value as PublicUser["role"])}
                      aria-label={`Role for ${u.username}`}
                      className="rounded-lg border border-white/60 bg-white/60 px-2 py-1 text-xs text-slate-700 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200"
                    >
                      {ROLES.map((r) => (
                        <option key={r.value} value={r.value}>{r.label}</option>
                      ))}
                    </select>
                  )}
                  {u.twoFactor && u.username.toLowerCase() !== me && (
                    <button
                      onClick={() => resetTwoFactor(u)}
                      disabled={busy === u.username}
                      title="Reset authenticator"
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Smartphone size={13} />
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setResetMsg(null);
                      setResetPass("");
                      setResetFor((v) => (v === u.username ? null : u.username));
                    }}
                    title="Reset password"
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
                  >
                    <KeyRound size={13} />
                  </button>
                  {u.username.toLowerCase() !== me && (
                    <button
                      onClick={() => setDisabled(u, !u.disabled)}
                      disabled={busy === u.username}
                      title={u.disabled ? "Turn on" : "Turn off"}
                      aria-label={`${u.disabled ? "Turn on" : "Turn off"} ${u.username}`}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
                    >
                      {u.disabled ? <UserCheck size={14} /> : <UserX size={14} />}
                    </button>
                  )}
                  {u.username.toLowerCase() !== me && (
                  <button
                    onClick={() => remove(u.username)}
                    disabled={busy === u.username}
                    title="Remove user"
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 transition-colors hover:bg-red-50 hover:text-red-500"
                  >
                    {busy === u.username ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Trash2 size={13} />
                    )}
                  </button>
                  )}
                </div>
              </div>

              {resetFor === u.username && (
                <form onSubmit={resetPassword} className="mt-2.5 flex items-center gap-2">
                  <input
                    type="password"
                    autoFocus
                    value={resetPass}
                    onChange={(e) => setResetPass(e.target.value)}
                    placeholder="New password (min 6 chars)"
                    className="field"
                  />
                  <button
                    type="submit"
                    disabled={busy === u.username || resetPass.length < 6}
                    className="btn-primary"
                  >
                    <Check size={14} />
                    Set
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetFor(null)}
                    className="icon-btn h-9 w-9"
                  >
                    <X size={14} />
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}

      {users && users.length === 0 && (
        <p className="mb-4 flex items-center gap-2 rounded-xl border border-white/60 dark:border-white/10 bg-white/40 dark:bg-white/[0.05] px-3 py-3 text-sm text-slate-500 dark:text-slate-400">
          <ShieldCheck size={15} />
          No users yet. Only the owner&apos;s admin account can sign in.
        </p>
      )}

      {resetMsg && <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">{resetMsg}</p>}

      {/* Add a user */}
      <form onSubmit={add} className="space-y-2.5 border-t border-white/50 dark:border-white/10 pt-4">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Add a user</p>
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          className="field"
          placeholder="Username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
        <input
          type="password"
          value={newPass}
          onChange={(e) => setNewPass(e.target.value)}
          className="field"
          placeholder="Password (min 6 chars)"
        />
        <div className="flex gap-2" role="radiogroup" aria-label="Role">
          {ROLES.map((r) => (
            <button
              key={r.value}
              type="button"
              role="radio"
              aria-checked={newRole === r.value}
              onClick={() => setNewRole(r.value)}
              className={`flex-1 rounded-xl border px-3 py-2 text-sm transition-colors ${
                newRole === r.value
                  ? "border-emerald-500 bg-emerald-500/10 font-medium text-emerald-700 dark:text-emerald-300"
                  : "border-white/60 text-slate-600 dark:border-white/10 dark:text-slate-300"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <button
          type="submit"
          disabled={adding || !newName.trim() || newPass.length < 6}
          className="btn-primary"
        >
          {adding ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <UserPlus size={15} />
          )}
          Add user
        </button>
        {error && <p className="text-sm text-red-500">{error}</p>}
      </form>
    </div>
  );
}
