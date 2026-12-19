"use client";

// Shared client state for one-time schedules: one fetch + 15s poll for the
// whole page however many tiles subscribe, refreshed right after any change.

import { useEffect, useState, useSyncExternalStore } from "react";
import type { DeviceFunction, Room, Schedule, UiDevice } from "@/lib/types";
import { enumLabel } from "./sleek/labels";
import { favKey } from "./favKey";

const EMPTY: Schedule[] = [];
let list: Schedule[] = EMPTY;
const subs = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

async function refresh(): Promise<void> {
  try {
    const r = await fetch("/api/schedules");
    if (!r.ok) return;
    list = (await r.json()).schedules ?? EMPTY;
    subs.forEach((f) => f());
  } catch {
    /* offline: keep the last list */
  }
}

function subscribe(cb: () => void): () => void {
  subs.add(cb);
  if (subs.size === 1) {
    void refresh();
    timer = setInterval(() => document.visibilityState === "visible" && void refresh(), 15_000);
  }
  return () => {
    subs.delete(cb);
    if (subs.size === 0) clearInterval(timer);
  };
}

/** Pending schedules, soonest first, kept fresh while anything shows them. */
export function useSchedules(): Schedule[] {
  return useSyncExternalStore(subscribe, () => list, () => EMPTY);
}

/** Pending count per `deviceId::code`. */
export function useScheduleCounts(): Map<string, number> {
  const all = useSchedules();
  const m = new Map<string, number>();
  for (const s of all) m.set(favKey(s.deviceId, s.code), (m.get(favKey(s.deviceId, s.code)) ?? 0) + 1);
  return m;
}

async function send(url: string, init: RequestInit): Promise<void> {
  const r = await fetch(url, init);
  const d = await r.json().catch(() => ({}));
  await refresh();
  if (!r.ok) throw new Error(d.error || "Something went wrong");
}

export function createSchedule(body: { deviceId: string; code: string; value: boolean | string; delayMin: number }) {
  return send("/api/schedules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

export function cancelSchedule(id: string) {
  return send(`/api/schedules/${id}`, { method: "DELETE" });
}

/** A clock that ticks every `ms`, for relative times. */
export function useNow(ms = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** "in 1 h 20 min", "in 2 d 3 h", "any moment". */
export function relTime(runAt: number, now: number): string {
  const min = Math.round((runAt - now) / 60_000);
  if (min < 1) return "any moment";
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  const parts = d ? [`${d} d`, h && `${h} h`] : [h && `${h} h`, m && `${m} min`];
  return `in ${parts.filter(Boolean).join(" ")}`;
}

export function actionLabel(fn: DeviceFunction | undefined, value: unknown): string {
  if (typeof value === "boolean") return value ? "Turn on" : "Turn off";
  if (value === "0") return "Turn off";
  return `On at ${fn ? enumLabel(String(value), fn) : String(value)}`;
}

/** Where a schedule's control lives in the model (it may have been removed since). */
export function findControl(rooms: Room[], s: Schedule): { room?: Room; device?: UiDevice; fn?: DeviceFunction } {
  for (const room of rooms)
    for (const device of room.devices)
      if (device.id === s.deviceId) return { room, device, fn: device.functions.find((f) => f.code === s.code) };
  return {};
}
