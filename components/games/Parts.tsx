"use client";

import { useEffect, useState, type CSSProperties } from "react";
import type { Person, Qr } from "./types";

/** A player's selfie in a circle, or their first letter. */
export function Face({ p, size, style }: { p: Person; size: number; style?: CSSProperties }) {
  const photo = p.photo ? { backgroundImage: `url("/api/games/photo/${p.id}?v=${p.photo}")` } : null;
  return (
    <span className="gn-face" aria-hidden style={{ width: size, height: size, fontSize: size * 0.45, ...style, ...photo }}>
      {photo ? null : [...p.name][0]?.toUpperCase()}
    </span>
  );
}

/** Counts down to `endsAt`. Only this is drawn again each second, never the page around it. */
export function Clock({ endsAt, idle = "" }: { endsAt: number | null; idle?: string }) {
  const [, tick] = useState(0);
  const left = endsAt === null ? null : Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
  useEffect(() => {
    if (endsAt === null) return;
    const ms = endsAt - Date.now();
    if (ms <= 0) return;
    const t = setTimeout(() => tick((n) => n + 1), (ms % 1000) + 15);
    return () => clearTimeout(t);
  });
  return <>{left === null ? idle : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}</>;
}

export function QrCode({ qr, size }: { qr: Qr | null; size: number }) {
  if (!qr) return <span style={{ display: "block", width: size, height: size, background: "#fff" }} />;
  return (
    <svg width={size} height={size} viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`} shapeRendering="crispEdges" role="img" aria-label="QR code to join" style={{ display: "block", background: "#fff" }}>
      <path d={qr.path} fill="#111" />
    </svg>
  );
}
/** The address people can type instead: without the http:// they don't need. */
export const typed = (qr: Qr | null) => qr?.url.replace(/^http:\/\//, "") ?? "";
export const listNames = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
