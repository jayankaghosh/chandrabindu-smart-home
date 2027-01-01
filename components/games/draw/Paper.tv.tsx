// For the TV apps: the newest strokes go as lines the app draws at once. Older ones become one picture, so that a full sheet
// doesn't get heavier with every stroke.
import { useRef } from "react";
import { HIGH, INKS, WIDE, type Piece } from "./Paper";
export * from "./Paper";

const BRUSH = [13, 34], LIVE = 260;
const n1 = (n: number) => Math.round(n * 10) / 10;

export function Paper({ feed, width, label }: { feed: { id: string; items: Piece[] } | null; width: number; label: string }) {
  const k = width / WIDE, h = Math.round(HIGH * k), old = useRef({ id: "", n: 0, svg: "" });
  if (feed && old.current.id !== feed.id) old.current = { id: feed.id, n: 0, svg: "" };
  const line = (p: Piece) => p.slice(3).map((v) => n1(v * k)), items = feed?.items ?? [], o = old.current;
  // How many points are drawn as lines; once there are many, all but the last piece go into the picture.
  let live = 0;
  for (let i = o.n; i < items.length; i++) live += items[i].length;
  if (live > LIVE) for (; o.n < items.length - 1; o.n++) {
    const p = items[o.n], l = line(p), d = l.length > 2 ? l.reduce((s, v, i) => s + (i % 2 ? `,${v}` : `${i ? "L" : "M"}${v}`), "") : `M${l[0]},${l[1]}h0.1`;
    o.svg += `<path d="${d}" fill="none" stroke="${INKS[p[1]]}" stroke-width="${n1(BRUSH[p[2]] * k)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  const lines = items.slice(o.n).map((p) => [INKS[p[1]], n1(BRUSH[p[2]] * k), ...line(p)]);
  return <div role="img" aria-label={label} data-ink={{ older: o.svg ? { svg: o.svg } : null, lines }} style={{ width, height: h }} />;
}
