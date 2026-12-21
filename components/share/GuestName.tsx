"use client";

import { useState } from "react";

export const GUEST_KEY = "share-guest-name";

export const guestNameError = (code: string | null) =>
  code === "nameTaken" ? "That name belongs to someone in the house. Pick another." : code === "badName" ? "Use 1 to 24 letters, numbers or spaces." : null;

/** Name prompt for guests on /share; the hub appends "(guest)" and checks it. */
export default function GuestName({ initial, error, onDone }: { initial: string; error: string | null; onDone: (name: string) => void }) {
  const [name, setName] = useState(initial);
  return (
    <form
      className="card mx-auto flex max-w-sm flex-col gap-3 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        const n = name.trim();
        if (n) onDone(n);
      }}
    >
      <label htmlFor="share-name" className="text-sm font-medium text-slate-700 dark:text-slate-200">
        Your name
      </label>
      <input id="share-name" className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus autoComplete="nickname" />
      {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      <button type="submit" className="btn-primary" disabled={!name.trim()}>
        Continue
      </button>
    </form>
  );
}
