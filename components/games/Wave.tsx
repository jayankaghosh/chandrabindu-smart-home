"use client";

import { useRef } from "react";
import type { HostPerson } from "./types";

const WAVE: Record<string, string> = { laugh: "😂", clap: "👏", heart: "❤️", party: "🥳" };

/** The hello someone just sent from their phone. Shown on their face, on the shelf and in a lobby. */
export function Wave({ p }: { p: HostPerson }) {
  const start = useRef(p.wave?.n);
  if (!p.wave || p.wave.n === start.current) return null;
  return <span key={p.wave.n} className="gn-wave" aria-hidden>{WAVE[p.wave.what]}</span>;
}
