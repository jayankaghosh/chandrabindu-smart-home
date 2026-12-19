"use client";

import { useEffect, useState } from "react";
import type { Estimate } from "@/lib/switchCost";

type Estimates = Record<string, Estimate>;

// One shared copy of /api/wattage for every component on the page, refreshed at most once a minute.
let cache: { at: number; data: Estimates } | null = null;
let inflight: Promise<Estimates> | null = null;
const listeners = new Set<(e: Estimates) => void>();

function load(force = false): Promise<Estimates> {
  if (!force && cache && Date.now() - cache.at < 60_000) return Promise.resolve(cache.data);
  inflight ??= fetch("/api/wattage")
    .then((r) => (r.ok ? r.json() : { estimates: {} }))
    .then((j) => {
      cache = { at: Date.now(), data: j.estimates ?? {} };
      listeners.forEach((l) => l(cache!.data));
      return cache.data;
    })
    .catch(() => cache?.data ?? {})
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** After an admin saves a manual wattage. */
export const reloadWattage = () => load(true);

export function useWattage(): Estimates | null {
  const [data, setData] = useState<Estimates | null>(cache?.data ?? null);
  useEffect(() => {
    listeners.add(setData);
    load().then(setData);
    const t = setInterval(() => load(), 60_000);
    return () => {
      listeners.delete(setData);
      clearInterval(t);
    };
  }, []);
  return data;
}

const fmtW = (w: number) => `${w < 10 ? Math.round(w * 10) / 10 : Math.round(w)} W`;

/** "≈ 40 W", "≈ 40 W (learning…)", "Learning its wattage…", or per speed for a fan. */
export function wattageLine(est: Estimates | null, deviceId: string, code: string, levels?: string[]): string | null {
  if (!est) return null;
  if (levels) {
    const parts = levels.filter((l) => l !== "0").flatMap((l) => {
      const e = est[`${deviceId}::${code}::${l}`];
      return e?.watts != null ? [`${l}: ${fmtW(e.watts)}`] : [];
    });
    return parts.length ? `≈ ${parts.join(" · ")}` : "Learning its wattage…";
  }
  const e = est[`${deviceId}::${code}`];
  if (e?.watts == null) return "Learning its wattage…";
  return `≈ ${fmtW(e.watts)}${e.source === "learning" ? " (learning…)" : e.source === "manual" ? " (set by admin)" : ""}`;
}
