"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

export const INKS = ["#1f2a44", "#e0531c", "#f2a900", "#2b8a4b", "#2374e1", "#c2185b"], INK_NAMES = ["Black", "Orange", "Yellow", "Green", "Blue", "Pink"];
export const WIDE = 1000, HIGH = 900;
const BRUSH = [13, 34];
export type Piece = number[];
export interface PaperHandle { add(p: Piece): void; canvas: HTMLCanvasElement | null }

function line(g: CanvasRenderingContext2D, p: Piece, k: number) {
  g.strokeStyle = INKS[p[1]];
  g.lineWidth = BRUSH[p[2]] * k;
  g.beginPath();
  g.moveTo(p[3] * k, p[4] * k);
  if (p.length === 5) g.lineTo(p[3] * k + 0.1, p[4] * k);
  for (let i = 5; i < p.length; i += 2) g.lineTo(p[i] * k, p[i + 1] * k);
  g.stroke();
}

/** The drawing. Only what is new is drawn; a new feed id (an undo, a clear, the next turn) starts the sheet again. */
export const Paper = forwardRef<PaperHandle, { feed: { id: string; items: Piece[] } | null; width: number; label: string; id?: string }>(function Paper({ feed, width, label }, ref) {
  const el = useRef<HTMLCanvasElement>(null);
  const seen = useRef<{ id: string | null; n: number }>({ id: null, n: 0 });
  const k = width / WIDE, h = Math.round(HIGH * k);
  const pen = () => {
    const g = el.current!.getContext("2d")!;
    g.lineCap = g.lineJoin = "round";
    return g;
  };
  useImperativeHandle(ref, () => ({ add: (p) => line(pen(), p, k), canvas: el.current }));
  // Runs after every message: the feed is one list that grows, so React can't see it change.
  useEffect(() => {
    if (!feed || !el.current) return;
    const g = pen();
    if (seen.current.id !== feed.id) {
      g.clearRect(0, 0, width, h);
      seen.current = { id: feed.id, n: 0 };
    }
    for (; seen.current.n < feed.items.length; seen.current.n++) line(g, feed.items[seen.current.n], k);
  });
  // React's double mount in development keeps the canvas but not what was counted, and a resize empties it.
  useEffect(() => () => { seen.current = { id: null, n: 0 }; }, [width]);
  return <canvas ref={el} width={width} height={h} role="img" aria-label={label} />;
});
