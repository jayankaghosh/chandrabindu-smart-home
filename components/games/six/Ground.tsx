"use client";

import { useEffect, useRef } from "react";
import { KINDS, type Ball, type Dir, type Hit } from "@/lib/games/six";

// The ground, seen from behind the batter. The stadium is one picture; everything on it is a small picture put where a
// camera at the same spot would see it, so the ball really comes at you.
const TILT = Math.atan(0.0825), COS = Math.cos(TILT), SIN = Math.sin(TILT), ZOOM = 1648;
/** Metres (across, up, away from the TV is less) to a place on the 1280x720 page, and how many pixels a metre is there. */
function at(x: number, y: number, z: number): [number, number, number] {
  const up = y - 2.4, deep = 12 - z, f = COS * deep - SIN * up;
  return [640 + (ZOOM * x) / f, 360 - (ZOOM * (COS * up + SIN * deep)) / f, ZOOM / f];
}
/** What is where: from the page's corner, and how much wider, taller and turned round its middle. */
type Place = [x: number, y: number, sx: number, sy: number, turn: number];
const PICS = { field0: ["field", 90, 120], up0: ["up", 90, 120], field1: ["field", 90, 120], up1: ["up", 90, 120], field2: ["field", 90, 120], up2: ["up", 90, 120], run: ["run", 180, 240], bowl: ["bowl", 180, 240], dark: ["", 80, 80], stumps: ["stumps", 240, 270], out: ["out", 240, 270], stance: ["bat-stance", 630, 480], left: ["bat-left", 630, 480], mid: ["bat-mid", 630, 480], right: ["bat-right", 630, 480], ball: ["ball", 80, 80] } as const;
export type Name = keyof typeof PICS;
export const NAMES = Object.keys(PICS) as Name[];
/** Its picture and size. */
export const pic = (n: Name, look: string): { src: string; w: number; h: number } => ({ src: PICS[n][0] && `/games/six/${n === "run" || n === "bowl" ? `${look}-` : ""}${PICS[n][0]}.webp`, w: PICS[n][1], h: PICS[n][2] });
/** A picture standing on the grass: how wide it is in metres, and how far below the grass it starts. */
function stand(n: Name, x: number, z: number, w: number, y = 0, dip = 0.05): Place {
  const [, wide, high] = PICS[n], [px, py, s] = at(x, y - dip, z), k = (s * w) / wide;
  return [px - wide / 2, py - high + (high / 2) * (1 - k), k, k, 0];
}
const BAT = { x: -0.95, z: 2 }, HAND = { x: 0.45, y: 2.35, z: -8.6 }, BOWLER = { x: 0.95, z: -9 }, RUN = 1_300;
const FIELD: Record<string, [number, number]> = { "-1": [-10.5, -21], "0": [5.2, -25], "1": [10.5, -21] };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where the ball is `p` of the way to the bat (it may go on past 1). */
function coming(b: Ball, p: number): [number, number, number] {
  const c = KINDS[b.kind].bounce, wide = b.wide ? 2.6 : 1, a = b.from * 0.62 * wide, e = b.line * 0.62 * wide;
  const high = b.kind === "bouncer" ? 1.95 : b.kind === "yorker" ? 0.12 : 0.78, z = mix(HAND.z, 1.7, p);
  // Spin turns where it bounces; swing bends all the way.
  const x = b.kind === "swing" ? mix(mix(HAND.x, a, Math.min(1, p * 1.6)), e, p * p) : p < c ? mix(HAND.x, mix(HAND.x, a, 1), p / c) : mix(a, e, (p - c) / (1 - c));
  const y = p < c ? mix(HAND.y, 0.07, (p / c) ** 1.35) : 0.07 + high * Math.sin(Math.min(1.75, (p - c) / Math.max(0.08, 1 - c)) * (Math.PI / 2) * 0.92);
  return [x, Math.max(0.07, y), z];
}
/** Where it goes once it has been hit, `s` seconds on. */
function going(h: Hit, b: Ball, s: number): [number, number, number] | null {
  const d: Dir = h.dir, from: [number, number, number] = [b.line * 0.5, 0.9, 1.6], far = (x: number, z: number, secs: number, high: number): [number, number, number] | null => {
    const t = s / secs;
    return t > 1 ? null : [mix(from[0], x, t), mix(from[1], 0.1, t) + high * 4 * t * (1 - t), mix(from[2], z, t)];
  };
  const [fx, fz] = FIELD[d];
  if (h.how === "six") return far(d * 27, -66, 2.3, 15);
  if (h.how === "four") return far(d * 20 + (d ? 0 : 4), -48, 1.7, 1.2);
  if (h.how === "two") return far(d * 13 + (d ? d * 5 : 5), -30, 1.9, 1.6);
  if (h.how === "one") return far(fx, fz + 0.4, 1.1, 0.8);
  if (h.how === "stopped") return h.out ? far(fx, fz, 1.5, 7) : far(fx, fz + 0.4, 1.4, 0.6);
  return h.how === "edge" ? far(b.line <= 0 ? -6 : 6, 7, 0.7, 1.4) : null;
}

/** Where everything is at this moment of the hub's clock. What isn't in it isn't seen. */
export function where(ball: Ball | null, hit: Hit | null, now: number): Partial<Record<Name, Place>> {
  const all: Partial<Record<Name, Place>> = {};
  const before = ball ? ball.t0 - now : RUN * 2, p = ball ? (now - ball.t0) / ball.ms : -1, after = hit ? now - hit.at : -1;
  const hitIt = !!hit && hit.swung && hit.how !== "missed" && after >= 0, bowled = hit?.out === "bowled" && after > 60;
  // Up to the crease in small steps, over with the arm, and there to watch.
  const step = Math.max(0, Math.min(1, before / RUN)), runs = before > 0 && before < RUN;
  if (before > 130) {
    const r = stand("run", mix(BOWLER.x, 2.2, step), mix(BOWLER.z, -17, step), 2.03, runs ? Math.abs(Math.sin(now / 75)) * 0.16 : 0);
    if (runs && Math.sin(now / 75) < 0) r[2] = -r[2];
    all.run = r;
  } else all.bowl = stand("bowl", BOWLER.x, BOWLER.z, 2.03);
  // The bat answers the tap at once, even one that is early.
  const bat = (["left", "mid", "right"] as const)[hit?.swung && after < 1_500 ? hit.dir + 1 : -1] ?? "stance";
  all[bat] = stand(bat, BAT.x, BAT.z, 4.2, 0, 0.1);
  const post = bowled ? "out" : "stumps";
  all[post] = stand(post, 0, 2.3, 1.48, 0, 0.23);
  for (const d of [-1, 0, 1] as Dir[]) {
    if (!ball?.field.includes(d)) continue;
    const joy = hit?.out === "caught" && hit.dir === d && after > 1_300, n = `${joy ? "up" : "field"}${d + 1}` as Name;
    all[n] = stand(n, ...FIELD[d], 2.03, joy ? Math.abs(Math.sin(now / 130)) * 0.5 : 0);
  }
  const pos = !ball || p < 0 ? null : hitIt ? going(hit!, ball, after / 1000) : bowled ? null : p < 1.5 ? coming(ball, p) : null;
  if (pos) {
    const [x, y, s] = at(...pos), r = Math.max(9, s * 0.2), [gx, gy, gs] = at(pos[0], 0.01, pos[2]), w = Math.max(9, gs * 0.24);
    all.ball = [x - 40, y - 40, r / 80, r / 80, now - ball!.t0];
    all.dark = [gx - 40, gy - 40, w / 80, w / 260, 0];
  }
  return all;
}

/** `ball` and `hit` say everything: where each thing is follows from the hub's clock, which `skew` turns this screen's into. */
export function Ground({ ball, hit, look, moving, skew }: { ball: Ball | null; hit: Hit | null; look: "fast" | "spin"; moving: boolean; skew: number }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const all = [...box.current!.children] as HTMLElement[];
    let id = 0;
    const draw = () => {
      const now = where(ball, hit, Date.now() - skew);
      NAMES.forEach((n, i) => {
        const p = now[n], e = all[i].style, v = p ? "visible" : "hidden", to = p && `translate3d(${p[0]}px, ${p[1]}px, 0) rotate(${p[4]}deg) scale(${p[2]}, ${p[3]})`;
        if (e.visibility !== v) e.visibility = v;
        if (to && e.transform !== to) e.transform = to;
      });
      if (moving) id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [ball, hit, moving, skew]);
  return <div ref={box} aria-hidden>{NAMES.map((n) => { const { src, w, h } = pic(n, look); return <span key={n} className={`sx-it${src ? "" : " sx-dark"}`} style={{ width: w, height: h, backgroundImage: src ? `url("${src}")` : undefined }} />; })}</div>;
}
