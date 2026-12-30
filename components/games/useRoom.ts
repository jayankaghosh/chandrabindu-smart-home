"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** The hub is heard from every 10 seconds, even when nothing changes. */
const SILENT_MS = 22_000;

/** This screen's picture of the room, sent by the hub each time it changes. `onBeat` must stay the same function. `again` asks for a new stream (after joining). */
export function useRoom<T extends { endsAt: number | null }>(query: string, onBeat?: () => void): { room: T | null; lost: boolean; again: () => void } {
  const [room, setRoom] = useState<T | null>(null);
  const [lost, setLost] = useState(false);
  const [turn, setTurn] = useState(0);
  const again = useCallback(() => setTurn((n) => n + 1), []);

  useEffect(() => {
    let retry: ReturnType<typeof setTimeout> | undefined;
    let silent: ReturnType<typeof setTimeout> | undefined;
    const heard = () => {
      clearTimeout(silent);
      silent = setTimeout(() => { setLost(true); again(); }, SILENT_MS);
    };
    let skew = Infinity;
    let feed: { id: string; items: unknown[] } | null = null;
    const es = new EventSource(`/api/games/events?${query}`);
    heard();
    es.addEventListener("beat", () => { heard(); onBeat?.(); });
    es.onmessage = (e) => {
      heard();
      const { now, feed: more, ...m } = JSON.parse(e.data) as T & { now: number; feed?: { id: string; from: number; items: unknown[] } };
      if (more) {
        if (!more.from || !feed) feed = { id: more.id, items: more.items };
        else feed.items.push(...more.items);
      }
      // The message that travelled fastest tells the time best.
      skew = Math.min(skew, Date.now() - now);
      // A phone's own time can be minutes off, so the clock is moved into it.
      setRoom({ ...(m as unknown as T), skew, feed, endsAt: m.endsAt === null ? null : (m.endsAt as number) + skew });
      setLost(false);
    };
    es.onerror = () => {
      setLost(true);
      // A refused stream isn't tried again by the browser.
      if (es.readyState === EventSource.CLOSED) retry = setTimeout(again, 3000);
    };
    // A phone that slept can come back with a stream that looks open and is dead.
    let hid = 0;
    const onShow = () => {
      if (document.hidden) hid = Date.now();
      else if (hid && Date.now() - hid > 1500) again();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("online", again);
    return () => {
      clearTimeout(retry);
      clearTimeout(silent);
      es.close();
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("online", again);
    };
  }, [query, turn, again, onBeat]);

  return { room, lost, again };
}

/** Returns what is wrong in plain words, or null. */
export async function ask(path: "host" | "join" | "act", body: unknown): Promise<string | null> {
  try {
    const res = await fetch(`/api/games/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) return null;
    return (await res.json().catch(() => null))?.error ?? "That didn't work. Try again.";
  } catch {
    return "Can't reach the hub. Is this device on the home Wi-Fi?";
  }
}

/** Keeps the function the same between draws while always running the newest one. */
export function useLatest<A extends unknown[]>(f: (...a: A) => void): (...a: A) => void {
  const ref = useRef(f);
  ref.current = f;
  return useCallback((...a: A) => ref.current(...a), []);
}
