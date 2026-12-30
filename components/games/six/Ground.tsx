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
/** A picture standing on the grass: how wide and high it is in metres, and how far below the grass it starts. */
function put(e: HTMLElement | null, x: number, z: number, w: number, y = 0, dip = 0.05) {
  if (!e) return;
  // Its size from the style it was given: asking the page for it makes a TV lay everything out again, every frame.
  const wide = parseFloat(e.style.width), [px, py, s] = at(x, y - dip, z);
  e.style.transform = `translate3d(${px - wide / 2}px, ${py - parseFloat(e.style.height)}px, 0) scale(${(s * w) / wide})`;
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

const show = (e: HTMLElement | null, on: boolean) => { const v = on ? "visible" : "hidden"; if (e && e.style.visibility !== v) e.style.visibility = v; };

/** `ball` and `hit` say everything: where each thing is follows from the hub's clock, which `skew` turns this screen's into. */
export function Ground({ ball, hit, look, moving, skew }: { ball: Ball | null; hit: Hit | null; look: "fast" | "spin"; moving: boolean; skew: number }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const get = (n: string) => box.current!.querySelector<HTMLElement>(`[data-n="${n}"]`);
    const [run, bowl, stumps, out, red, dark] = ["run", "bowl", "stumps", "out", "ball", "dark"].map(get), bats = ["stance", "left", "mid", "right"].map(get);
    const men = [-1, 0, 1].map((d) => [get(`field${d}`), get(`up${d}`)]);
    let id = 0;
    // These stay where they are.
    put(bowl, BOWLER.x, BOWLER.z, 2.03); put(stumps, 0, 2.3, 1.48, 0, 0.23); put(out, 0, 2.3, 1.48, 0, 0.23);
    bats.forEach((e) => put(e, BAT.x, BAT.z, 4.2, 0, 0.1));
    men.forEach(([stand], i) => put(stand, ...FIELD[i - 1], 2.03));
    const draw = () => {
      const now = Date.now() - skew, before = ball ? ball.t0 - now : RUN * 2, p = ball ? (now - ball.t0) / ball.ms : -1, after = hit ? now - hit.at : -1;
      const hitIt = !!hit && hit.swung && hit.how !== "missed" && after >= 0, bowled = hit?.out === "bowled" && after > 60;
      // Up to the crease in small steps, over with the arm, and there to watch.
      const step = Math.max(0, Math.min(1, before / RUN));
      show(run, before > 130); show(bowl, before <= 130);
      if (before > 130) put(run, mix(BOWLER.x, 2.2, step), mix(BOWLER.z, -17, step), 2.03, before < RUN && before > 0 ? Math.abs(Math.sin(now / 75)) * 0.16 : 0);
      if (run && before > 130 && before < RUN && Math.sin(now / 75) < 0) run.style.transform += " scaleX(-1)";
      // The bat answers the tap at once, even one that is early.
      const swung = hit?.swung && after < 1_500;
      bats.forEach((e, i) => { show(e, i === (swung ? hit!.dir + 2 : 0)); });
      show(stumps, !bowled); show(out, bowled);
      men.forEach(([stand, up], i) => {
        const d = (i - 1) as Dir, there = !!ball?.field.includes(d), joy = there && hit?.out === "caught" && hit.dir === d && after > 1_300;
        show(stand, there && !joy); show(up, joy);
        if (joy) put(up, ...FIELD[d], 2.03, Math.abs(Math.sin(now / 130)) * 0.5);
      });
      const pos = !ball || p < 0 ? null : hitIt ? going(hit!, ball, after / 1000) : bowled ? null : p < 1.5 ? coming(ball, p) : null;
      show(red, !!pos); show(dark, !!pos);
      if (pos && red && dark) {
        const [x, y, s] = at(...pos), r = Math.max(9, s * 0.2), [gx, gy, gs] = at(pos[0], 0.01, pos[2]), w = Math.max(9, gs * 0.24);
        red.style.transform = `translate3d(${x - 40}px, ${y - 40}px, 0) scale(${r / 80}) rotate(${now % 100_000}deg)`;
        dark.style.transform = `translate3d(${gx - 40}px, ${gy - 40}px, 0) scale(${w / 80}, ${w / 260})`;
      }
      if (moving) id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [ball, hit, moving, skew]);
  const it = (n: string, src: string, w: number, h: number) => <span key={n} data-n={n} className="sx-it" style={{ width: w, height: h, backgroundImage: `url("/games/six/${src}.webp")` }} />;
  return (
    <div ref={box} aria-hidden>
      {[-1, 0, 1].map((d) => [it(`field${d}`, "field", 90, 120), it(`up${d}`, "up", 90, 120)])}
      {it("run", `${look}-run`, 180, 240)}{it("bowl", `${look}-bowl`, 180, 240)}
      <span data-n="dark" className="sx-it sx-dark" />
      {it("stumps", "stumps", 240, 270)}{it("out", "out", 240, 270)}
      {it("stance", "bat-stance", 630, 480)}{it("left", "bat-left", 630, 480)}{it("mid", "bat-mid", 630, 480)}{it("right", "bat-right", 630, 480)}
      {it("ball", "ball", 80, 80)}
    </div>
  );
}
