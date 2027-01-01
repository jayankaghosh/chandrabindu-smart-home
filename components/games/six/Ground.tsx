"use client";

import { useEffect, useRef } from "react";
import { KINDS, type Ball, type Dir, type Hit } from "@/lib/games/six";
import { joints, MEETS, spot, type P3, type Stroke } from "./Batter";
import { at, laid, PIECES, SIZES, type Place } from "./space";

// The ground, seen from just behind the stumps. Everything but the picture of it is worked out from the hub's clock: the ball
// flies the way a ball does, and the batter is made of joints (Batter.ts), so nothing ever jumps from one drawing to another.
const OTHERS = { bowler: ["bowler", 60, 110], arm: ["bowler-arm", 14, 88], empty: ["bowler-arm-empty", 14, 88], dark: ["", 80, 80] } as const, FRONT = { post0: ["post", 24, 176], post1: ["post", 24, 176], post2: ["post", 24, 176], bail0: ["bail", 36, 10], bail1: ["bail", 36, 10], ball: ["ball", 80, 80] } as const;
const PICS: Record<string, readonly [string, number, number]> = { ...OTHERS, ...Object.fromEntries(PIECES.map((n) => [n, [n, SIZES[n][0], SIZES[n][1] + 2 * SIZES[n][2]] as const])), ...FRONT };
/** The furthest away first. */
export const NAMES = Object.keys(PICS);
/** Its picture and size. */
export const pic = (n: string): { src: string; w: number; h: number } => ({ src: PICS[n][0] && `/games/six/${PICS[n][0]}.webp`, w: PICS[n][1], h: PICS[n][2] });

const HAND: P3 = [0.36, 1.92, -19.6], RUN = 1_000, LINE = [-0.4, 0, 0.44];
// Past the bat the ball takes its time: a late press still has to find it there.
const PAST = 0.45;
const mix = (a: number, b: number, t: number) => a + (b - a) * t, held = (t: number) => Math.max(0, Math.min(1, t)), soft = (t: number) => held(t) ** 2 * (3 - 2 * held(t));

/** Where the ball is `p` of the way to the bat; it may go on past 1. */
function coming(b: Ball, p: number): P3 {
  const c = KINDS[b.kind].bounce, a = LINE[b.from + 1], e = LINE[b.line + 1], up = b.kind === "bouncer" ? 1.3 : b.kind === "yorker" ? 0.16 : b.line ? 0.72 : 0.5;
  // Spin turns where it bounces; swing bends all the way.
  const x = b.kind === "swing" ? mix(mix(HAND[0], a, Math.min(1, p * 1.5)), e, p * p) : p < c ? mix(HAND[0], a, p / c) : mix(a, e, (p - c) / (1 - c));
  const q = (p - c) / (1 - c), y = p < c ? mix(HAND[1], 0.06, (p / c) ** 1.5) : 0.06 + up * q * Math.max(0.5, 1.35 - 0.35 * q);
  return [x, y, mix(HAND[2], -1.35, p)];
}
/** The stroke for the side that was pressed, and for how high the ball is. */
const strokeOf = (h: Hit, b: Ball): Stroke => (h.dir < 0 ? "pull" : !h.dir ? "straight" : b.line > 0 && b.kind !== "yorker" && b.kind !== "slower" ? "cut" : "drive");
const SPOT = Object.fromEntries((["pull", "straight", "drive", "cut"] as const).map((s) => [s, spot(s)])) as Record<Stroke, P3>;
/** Off the bat: metres a second (across, up, away is less), and then it falls. */
function going(h: Hit, b: Ball, from: P3, s: number): P3 | null {
  const d: Dir = h.dir, side = b.n % 2 ? 1 : -1, cut = strokeOf(h, b) === "cut";
  const air = (x: number, y: number, z: number, secs: number): P3 | null => (s > secs ? null : [from[0] + x * s, Math.max(0.06, from[1] + y * s - 4.9 * s * s), from[2] + z * s]);
  // Along the grass it skips, and slows down.
  const grass = (x: number, z: number, secs: number): P3 | null => { const t = (1 - Math.exp(-0.55 * s)) / 0.55; return s > secs ? null : [from[0] + x * t, mix(from[1], 0.06, held(s * 5)) + 0.9 * Math.abs(Math.sin(s * 6)) * Math.exp(-2.4 * s), Math.min(2.6, from[2] + z * t)]; };
  if (h.how === "edge") return air(h.out ? 1.2 : side * 3.4, 2.2, 13, 0.34);
  if (h.out) return air(d ? d * 7.6 : side * 6.6, 10.6, -18.5, 2.1);
  if (h.runs === 6) return d < 0 ? air(-19, 12, -19, 2.4) : !d ? air(side * 2.6, 15, -32, 2.5) : cut ? air(23, 9, -13, 2) : air(15, 14, -29, 2.4);
  const k = h.runs === 4 ? 1 : h.runs === 2 ? 0.62 : 0.4;
  return d < 0 ? grass(-24 * k, -20 * k, 2.2) : !d ? grass(side * 4.4 * k, -46 * k, 2.2) : cut ? grass(26 * k, -12 * k, 2.2) : grass(20 * k, -36 * k, 2.2);
}

/** A flat picture standing at a place: its middle there, and how high it is in metres. */
function stand(n: string, p: P3, high: number, turn = 0): Place { const [, w, h] = PICS[n], [x, y, s] = at(p), k = (s * high) / h; return [x - w / 2, y - h / 2, k, k, turn]; }

/** Where everything is at this moment of the hub's clock. What isn't in it isn't seen. */
export function where(ball: Ball | null, hit: Hit | null, now: number): Record<string, Place> {
  const all: Record<string, Place> = {}, since = ball ? now - ball.t0 : -1e6, meets = ball ? ball.t0 + ball.ms : 0, q = ball ? since / ball.ms : -1, p = q > 1 ? 1 + (q - 1) * PAST : q;
  // A few easy steps, the arm over, and on down the pitch.
  const t = held((since + RUN) / RUN), on = held(since / 500), z = HAND[2] - 3.2 * (1 - t) + 1.2 * soft(on), bob = since > -RUN && since < 500 ? Math.abs(Math.sin((since / 1000) * 9.5)) * 0.07 : 0, lean = 10 * soft(on) * (1 - 0.6 * held((since - 900) / 600));
  all.bowler = stand("bowler", [0.55 + 0.5 * (1 - t), 0.92 + bob, z], 1.9, lean);
  const over = since < -420 ? 20 * Math.sin(Math.max(-RUN, since) / 90) : since < 0 ? mix(20 * Math.sin(-420 / 90), 180, soft((since + 420) / 420) * 0.5 + held((since + 420) / 420) * 0.5) : mix(180, 335, 1 - (1 - held(since / 380)) ** 2);
  all[p < 0 ? "arm" : "empty"] = stand("arm", [0.36 + 0.5 * (1 - t) + 0.12 * soft(on), 1.28 + bob - 0.1 * soft(on), z + 0.01], 1.5, over);

  const stroke = hit?.swung ? strokeOf(hit, ball!) : null, met = !!hit && hit.swung && hit.how !== "missed";
  const thru = ball ? meets + ((ball.ms * 1.35) / 18.25 / PAST) : 0, bowled = !!ball && ball.line === 0 && !met && now > thru, gone = now - thru;
  // The bat is up by the time the ball is half way, and comes through to be there when the ball is.
  const wait = hit && met ? hit.at - hit.tap : MEETS, swung = hit && stroke ? now - hit.tap : -1, ms = swung < 0 ? -1 : swung < wait ? (swung / wait) * MEETS : swung - wait + MEETS;
  const sad = bowled && gone > 260 && ms < 0, up = since < -200 ? 0 : held((since + 200) / 480) * (hit ? 1 - held((now - hit.at - 300) / 500) : 1);
  const body = joints(sad ? "out" : stroke, sad ? gone - 260 : ms, up, 0);
  for (const n of PIECES) all[n] = laid(n, body[n]);

  // Three stumps and two bails. The middle one goes, and takes the rest with it.
  const g = bowled ? Math.min(gone, 900) / 1000 : 0;
  [-0.115, 0, 0.115].forEach((x, i) => {
    const mid = i === 1, n = `post${i}`;
    all[n] = stand(n, mid ? [x + 0.5 * g, 0.355 + 2.6 * g - 4.9 * g * g, 1.5 * g] : [x + (i - 1) * 0.05 * held(g * 8), 0.355, 0], 0.71, mid ? 330 * g : (i - 1) * 13 * held(g * 8));
  });
  [-0.0575, 0.0575].forEach((x, i) => { all[`bail${i}`] = stand("bail0", [x + (i ? 1.7 : -1.3) * g, Math.max(0.03, 0.725 + 3.4 * g - 4.9 * g * g), 0.9 * g], 0.032, (i ? 1 : -1) * 620 * g); });

  let pos: P3 | null = null;
  if (ball && p >= 0) {
    if (met && now >= hit!.at) pos = going(hit!, ball, SPOT[stroke!], (now - hit!.at) / 1000);
    else if (bowled) pos = gone < 420 ? [0.35 * gone / 420, 0.45 * (1 - gone / 420) + 0.06, 1.2 * gone / 420] : null;
    else if (p < 1.24) {
      pos = coming(ball, met ? Math.min(p, 1.06) : p);
      // The last of its way bends to the middle of the bat.
      if (met) { const k = soft((now - hit!.tap) / (hit!.at - hit!.tap)), m = SPOT[stroke!]; pos = pos.map((v, i) => mix(v, m[i], k)) as P3; }
    }
  }
  if (pos) {
    all.ball = stand("ball", pos, 0.15, since * 0.9);
    // Never too small to follow.
    const r = Math.max(all.ball[2], 14 / 80); all.ball[2] = all.ball[3] = r;
    const [x, y, s] = at([pos[0], 0.005, pos[2]]), w = Math.max(15, s * 0.17);
    all.dark = [x - 40, y - 40, w / 80, w / 260, 0];
  }
  return all;
}

/** `ball` and `hit` say everything: where each thing is follows from the hub's clock, which `skew` turns this screen's into. */
export function Ground({ ball, hit, moving, skew }: { ball: Ball | null; hit: Hit | null; moving: boolean; skew: number }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const all = [...box.current!.children] as HTMLElement[];
    let id = 0;
    const draw = () => {
      const now = where(ball, hit, Date.now() - skew);
      NAMES.forEach((n, i) => {
        const p = now[n], e = all[i].style, v = p ? "visible" : "hidden", to = p && `translate3d(${p[0].toFixed(2)}px, ${p[1].toFixed(2)}px, 0) rotate(${p[4].toFixed(2)}deg) scale(${p[2].toFixed(4)}, ${p[3].toFixed(4)})`;
        if (e.visibility !== v) e.visibility = v;
        if (to && e.transform !== to) e.transform = to;
      });
      if (moving) id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [ball, hit, moving, skew]);
  return <div ref={box} aria-hidden>{NAMES.map((n) => { const { src, w, h } = pic(n); return <span key={n} className={`sx-it${src ? "" : " sx-dark"}`} style={{ width: w, height: h, backgroundImage: src ? `url("${src}")` : undefined }} />; })}</div>;
}
