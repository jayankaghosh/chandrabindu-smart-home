// The way: planks across a street, seen from almost behind the ball (80 degrees). The ball only goes up and down; the planks
// and the marks on the road come nearer and get bigger. What is shown is a moment old (LAG), so that the next place is
// always known by then and nothing ever jumps.
import { useEffect, useRef, type CSSProperties } from "react";
import type { Run } from "@/lib/games/sing";

export const LAG = 240;
const GAP = 960, AT = 560, END_X = 7.7, FAR = 1800, TURN = (80 * Math.PI) / 180, EYE = 495, SEEN = 5.5;
/** Where a note is on the page. The holes in the pictures of the planks (public/games/sing/far*.webp, near*.webp) are at the same places. */
export const high = (y: number) => 560 - y * 29;

type Spot = [number, number, number];
export function place(trail: Spot[], t: number): [number, number] {
  const i = trail.findIndex((p) => p[0] >= t);
  if (i <= 0) { const p = trail[i < 0 ? trail.length - 1 : 0]; return [p[1], p[2]]; }
  const a = trail[i - 1], b = trail[i], k = (t - a[0]) / (b[0] - a[0] || 1);
  return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

/** Something that stands in the street: its picture, how far along, and how far under its middle the eye's own height is. */
export interface Thing { key: string; src: string; x: number; under: number; style: CSSProperties }
const wood = (half: "far" | "near", course: number[]): Thing[] => [...course, null].map((c, i): Thing => ({
  key: half + i, src: `/games/sing/${c === null ? `gate-${half}` : half + c}.webp`, x: c === null ? END_X : i, under: 65,
  style: { position: "absolute", left: AT - 130, top: EYE - 425, width: 260, height: 720 },
})).reverse();
const MARKS = Array.from({ length: 30 }, (_, i): Thing => ({ key: `m${i}`, src: "/games/sing/mark.webp", x: i / 2 - 1.75, under: -200, style: { position: "absolute", left: AT - 290, top: EYE + 165, width: 580, height: 70 } }));
/** The ball flies through between the far half of each plank and the near half. */
export const things = (course: number[]) => ({ behind: [...MARKS, ...wood("far", course)], before: wood("near", course) });

/** How a thing looks from where the ball is: moved by, size, and how clearly it is seen. */
export function seen(o: Thing, ball: number): { x: number; y: number; k: number; o: number } {
  const gone = o.src.endsWith("mark.webp") ? GAP : 60, away = Math.max(-gone - 150, (o.x - ball) * GAP), k = FAR / (FAR + away * Math.sin(TURN));
  return { x: away * Math.cos(TURN) * k, y: o.under * (1 - k), k, o: Math.max(0, away < -gone ? 1 + (away + gone) / 150 : Math.min(1, (SEEN - away / GAP) * 1.5)) };
}

/* eslint-disable @next/next/no-img-element */
export const BALL_BOX = { position: "absolute", left: AT - 43, top: -43, width: 86, height: 86 } as const;
export const Shade = () => <img src="/games/sing/shade.webp" alt="" style={{ position: "absolute", left: AT - 40, top: 676, width: 80, height: 28 }} />;

export function Ground({ run, course, moving, skew }: { run: Pick<Run, "trail">; course: number[]; moving: boolean; skew: number }) {
  const all = useRef(new Map<string, HTMLImageElement>()), ball = useRef<HTMLImageElement>(null), trail = useRef(run.trail), way = course.join();
  trail.current = run.trail;
  const { behind, before } = things(course);
  useEffect(() => {
    let id = 0;
    const l = things(way.split(",").map(Number)), list = [...l.behind, ...l.before];
    const draw = () => {
      const [x, y] = place(trail.current, Date.now() - skew - LAG);
      for (const o of list) {
        const e = all.current.get(o.key)!, s = seen(o, x);
        e.style.opacity = s.o.toFixed(3);
        if (s.o) e.style.transform = `translate3d(${s.x.toFixed(2)}px, ${s.y.toFixed(2)}px, 0) scale(${s.k.toFixed(4)})`;
      }
      ball.current!.style.transform = `translate3d(0, ${high(y).toFixed(1)}px, 0)`;
      if (moving) id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [way, moving, skew]);
  const put = (o: Thing) => <img key={o.key} ref={(e) => { if (e) all.current.set(o.key, e); }} className="sg-move" src={o.src} alt="" style={o.style} />;
  return (
    <div aria-hidden>
      {behind.map(put)}
      <Shade />
      <img ref={ball} className="sg-move" src="/games/sing/ball.webp" alt="" style={BALL_BOX} />
      {before.map(put)}
    </div>
  );
}
