// Everything that moves is one thing to a TV: places at times, straight lines in between. Worked out here, so a TV needs to
// know nothing about css or about a game.
import { framesOf, len, splitTop, type Decl, type Style } from "./css";

/** Across, down, wider, taller, turned (degrees), how solid. Round the middle of the thing. */
export type Pose = [number, number, number, number, number, number];
/** `t0` is on the hub's clock. `loop`: starts again at the end. */
export interface Track { t0: number; t: number[]; f: Pose[]; loop?: 1 }
export const STILL: Pose = [0, 0, 1, 1, 0, 1];

export function pose(transform: string | undefined, opacity: string | undefined, w: number, h: number, origin: string | undefined, em: number): Pose {
  let m = [1, 0, 0, 1, 0, 0], turn = 0, sx = 1, sy = 1;
  const by = (n: number[]) => { const [a, b, c, d, e, f] = m, [p, q, r, s, t, u] = n; m = [a * p + c * q, b * p + d * q, a * r + c * s, b * r + d * s, a * t + c * u + e, b * t + d * u + f]; };
  for (const x of (transform ?? "none").matchAll(/([a-zA-Z0-9]+)\(((?:[^()]|\([^)]*\))*)\)/g)) {
    const a = splitTop(x[2], ","), L = (v: string | undefined, whole: number) => len(v, em, whole) ?? 0;
    switch (x[1]) {
      case "translate": case "translate3d": by([1, 0, 0, 1, L(a[0], w), L(a[1], h)]); break;
      case "translateX": by([1, 0, 0, 1, L(a[0], w), 0]); break;
      case "translateY": by([1, 0, 0, 1, 0, L(a[0], h)]); break;
      case "scale": { const p = parseFloat(a[0]), q = a[1] === undefined ? p : parseFloat(a[1]); sx *= p; sy *= q; by([p, 0, 0, q, 0, 0]); break; }
      case "scaleX": { const p = parseFloat(a[0]); sx *= p; by([p, 0, 0, 1, 0, 0]); break; }
      case "scaleY": { const p = parseFloat(a[0]); sy *= p; by([1, 0, 0, p, 0, 0]); break; }
      case "rotate": { const r = parseFloat(a[0]) * (/turn/.test(a[0]) ? 360 : /rad/.test(a[0]) ? 180 / Math.PI : 1), c = Math.cos((r * Math.PI) / 180), s = Math.sin((r * Math.PI) / 180); turn += r; by([c, s, -s, c, 0, 0]); break; }
    }
  }
  // Turned and made bigger round another point than the middle: the same, with the difference added to where it is.
  const o = splitTop(origin ?? "", " "), at = (v: string | undefined, whole: number) => (!v || v === "center" ? whole / 2 : v === "left" || v === "top" ? 0 : v === "right" || v === "bottom" ? whole : len(v, em, whole) ?? whole / 2);
  const dx = w / 2 - at(o[0], w), dy = h / 2 - at(o[1], h);
  return [m[4] + m[0] * dx + m[2] * dy - dx, m[5] + m[1] * dx + m[3] * dy - dy, sx, sy, turn, opacity === undefined ? 1 : parseFloat(opacity)];
}

export type Ease = (t: number) => number;
export function easing(v: string): Ease {
  const named: Record<string, number[]> = { ease: [0.25, 0.1, 0.25, 1], "ease-in": [0.42, 0, 1, 1], "ease-out": [0, 0, 0.58, 1], "ease-in-out": [0.42, 0, 0.58, 1] };
  const b = named[v] ?? /^cubic-bezier\((.*)\)$/.exec(v)?.[1].split(",").map(Number);
  const steps = /^steps\((\d+)/.exec(v);
  if (steps) return (t) => (t >= 1 ? 1 : Math.floor(t * +steps[1]) / +steps[1]);
  if (!b) return (t) => t;
  const at = (p: number, q: number, t: number) => 3 * p * t * (1 - t) ** 2 + 3 * q * t * t * (1 - t) + t ** 3;
  return (x) => { if (x <= 0 || x >= 1) return Math.max(0, Math.min(1, x)); let lo = 0, hi = 1, t = x; for (let i = 0; i < 24; i++) { t = (lo + hi) / 2; if (at(b[0], b[2], t) < x) lo = t; else hi = t; } return at(b[1], b[3], t); };
}
const secs = (v: string | undefined) => (v ? parseFloat(v) * (/ms$/.test(v) ? 1 : 1000) : 0);
const mix = (a: Pose, b: Pose, t: number) => a.map((x, i) => x + (b[i] - x) * t) as Pose;

/** Leaves out the places a straight line goes through anyway. */
export function thin(t: number[], f: Pose[]): { t: number[]; f: Pose[] } {
  const near = [0.4, 0.4, 0.004, 0.004, 0.4, 0.015], keep = new Set([0, t.length - 1]), look = (a: number, b: number) => {
    let worst = 1, at = -1;
    for (let i = a + 1; i < b; i++) { const m = mix(f[a], f[b], (t[i] - t[a]) / (t[b] - t[a] || 1)); for (let k = 0; k < 6; k++) { const d = Math.abs(m[k] - f[i][k]) / near[k]; if (d > worst) { worst = d; at = i; } } }
    if (at > 0) { keep.add(at); look(a, at); look(at, b); }
  };
  look(0, t.length - 1);
  const l = [...keep].sort((a, b) => a - b), r = (n: number, p: number) => Math.round(n * p) / p;
  return { t: l.map((i) => Math.round(t[i])), f: l.map((i) => f[i].map((x, k) => r(x, k === 2 || k === 3 || k === 5 ? 1000 : 10)) as Pose) };
}

/** What a css animation comes to for a thing of this size, or null when nothing of it moves. */
export function animate(s: Style, w: number, h: number, t0: number): Track | null {
  const v = s.animation;
  if (!v || v === "none") return null;
  const t = splitTop(v, " "), name = s["animation-name"] ?? t.find((x) => framesOf(x)), all = name ? framesOf(name) : undefined;
  if (!all) return null;
  const times = t.filter((x) => /^[\d.]+m?s$/.test(x)), ms = secs(times[0]), wait = secs(s["animation-delay"] ?? times[1]), loop = t.includes("infinite"), n = loop ? 1 : +(t.find((x) => /^\d+$/.test(x)) ?? 1), ease = easing(t.find((x) => /^(ease|linear|cubic|steps)/.test(x)) ?? "ease"), stays = t.includes("both") || t.includes("forwards"), before = t.includes("both") || t.includes("backwards"), em = parseFloat(s["font-size"]);
  const own = pose(s.transform, s.opacity, w, h, s["transform-origin"], em), get = (d: Decl[], p: string) => { const x = d.find(([k]) => k === p)?.[1]; return x && /var\(/.test(x) ? x.replace(/var\((--[\w-]+)\)/g, (_, k) => s[k] ?? "0") : x; };
  // Each property goes its own way between the frames that name it.
  const track = (p: string) => { const l = all.filter(([, d]) => get(d, p) !== undefined).map(([at, d]) => ({ at, v: get(d, p) as string | undefined })); if (!l.length) return null; if (l[0].at > 0) l.unshift({ at: 0, v: undefined }); if (l.at(-1)!.at < 1) l.push({ at: 1, v: undefined }); return l; };
  const T = track("transform"), O = track("opacity");
  if (!T && !O) return null;
  const at = (x: number): Pose => {
    const seg = (l: { at: number; v?: string }[], f: (v: string | undefined) => Pose) => { let i = l.findIndex((k) => k.at >= x); if (i <= 0) i = 1; const a = l[i - 1], b = l[i]; return mix(f(a.v), f(b.v), ease((x - a.at) / (b.at - a.at || 1))); };
    const p = T ? seg(T, (v) => (v === undefined ? own : pose(v, "1", w, h, s["transform-origin"], em))) : own, o = O ? seg(O, (v) => (v === undefined ? own : [0, 0, 1, 1, 0, parseFloat(v)]))[5] : own[5];
    return [p[0], p[1], p[2], p[3], p[4], o];
  };
  const ts: number[] = [], fs: Pose[] = [], step = Math.max(1, Math.ceil(ms / 25)), hard = /^steps/.test(t.find((x) => /^steps/.test(x)) ?? "");
  if (wait) { ts.push(0, wait - 1); fs.push(before ? at(0) : own, before ? at(0) : own); }
  for (let k = 0; k < n; k++) for (let i = 0; i <= step; i++) { ts.push(wait + (k + i / step) * ms - (i === step && hard ? 1 : 0)); fs.push(at(i / step)); }
  if (hard && O) { const l = O; ts.length = fs.length = 0; for (let i = 1; i < l.length; i++) { const o = l[i - 1].v === undefined ? own[5] : parseFloat(l[i - 1].v!), p: Pose = [...own]; p[5] = o; ts.push(l[i - 1].at * ms, l[i].at * ms - 1); fs.push(p, p); } }
  if (!stays && !loop) { ts.push(ts.at(-1)! + 1); fs.push(own); }
  return { t0, ...thin(ts, fs), ...(loop ? { loop: 1 as const } : {}) };
}

/** Where a track has got to. */
export function reached(k: Track, now: number): Pose {
  let t = now - k.t0;
  const end = k.t.at(-1)!;
  if (k.loop) t %= end;
  if (t <= k.t[0]) return k.f[0];
  const i = k.t.findIndex((x) => x >= t);
  return i < 0 ? k.f.at(-1)! : mix(k.f[i - 1], k.f[i], (t - k.t[i - 1]) / (k.t[i] - k.t[i - 1] || 1));
}
/** From one pose to another, as a css transition does it. */
export function slide(s: Style, from: Pose, to: Pose, t0: number): Track | null {
  const all = splitTop(s.transition ?? "", ",").map((x) => splitTop(x, " ")), moves = from.slice(0, 5).some((x, i) => Math.abs(x - to[i]) > 0.01), fades = Math.abs(from[5] - to[5]) > 0.004;
  const of = (p: string) => all.find((x) => x[0] === p || x[0] === "all"), a = moves ? of("transform") : undefined, b = fades ? of("opacity") : undefined, one = a ?? b;
  if (!one) return null;
  const ms = secs(s["transition-duration"] ?? one.find((x) => /^[\d.]+m?s$/.test(x))), ease = easing(one.slice(1).find((x) => /^(ease|linear|cubic|steps)/.test(x)) ?? "ease");
  if (!ms) return null;
  const step = Math.max(2, Math.ceil(ms / 25)), start: Pose = [...from];
  if (!a) for (let i = 0; i < 5; i++) start[i] = to[i];
  if (!b) start[5] = to[5];
  const ts = Array.from({ length: step + 1 }, (_, i) => (i / step) * ms);
  return { t0, ...thin(ts, ts.map((x) => mix(start, to, ease(x / ms)))) };
}
