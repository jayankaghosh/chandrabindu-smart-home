"use client";

import { useEffect, useRef, useState } from "react";

const DOTS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
export const ROLL_MS = 650;

/** A die that tumbles whenever `rolls` goes up, and lands on `n`. `settled` says it has. */
export function useDie(n: number, rolls: number): { face: number; settled: boolean } {
  const seen = useRef(rolls);
  const [face, setFace] = useState(n);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (seen.current === rolls) return setFace(n);
    setBusy(true);
    const spin = setInterval(() => setFace((f) => 1 + ((f + 1 + Math.floor(Math.random() * 4)) % 6)), 90);
    const stop = setTimeout(() => { seen.current = rolls; clearInterval(spin); setFace(n); setBusy(false); }, ROLL_MS);
    return () => { clearInterval(spin); clearTimeout(stop); };
  }, [n, rolls]);
  return { face, settled: !busy && seen.current === rolls };
}

export function Die({ n, size, rolling, tilt = 0 }: { n: number; size: number; rolling?: boolean; tilt?: number }) {
  return (
    <div style={{ transform: `rotate(${tilt}deg)`, flex: "none" }}>
      <div className={`ld-die ${rolling ? "rolling" : ""}`} role="img" aria-label={rolling ? "Rolling" : `The dice show ${n}`} style={{ width: size, height: size, padding: size * 0.12, borderRadius: size * 0.2 }}>
        {Array.from({ length: 9 }, (_, i) => <span key={i} className={DOTS[n].includes(i) ? "dot" : ""} />)}
      </div>
    </div>
  );
}
