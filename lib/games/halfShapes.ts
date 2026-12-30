// The food of Cut in half: outlines, and how much of one lies on each side of a cut. Used by the hub and by the screens that draw it.
export type Pt = [number, number];
/** An outline and the holes in it, about 200 across with its middle near 0, 0. */
export interface Food { skin: string; out: Pt[]; holes: Pt[][] }
export type Line = [number, number, number, number];

/** A smooth closed curve through the points. */
export function smooth(pts: readonly Pt[], per = 7): Pt[] {
  const n = pts.length, out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [pts[(i + n - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]];
    for (let k = 0; k < per; k++) {
      const t = k / per, f = (x: 0 | 1) => 0.5 * (2 * b[x] + (c[x] - a[x]) * t + (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * t * t + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * t ** 3);
      out.push([f(0), f(1)]);
    }
  }
  return out;
}
const ring = (n: number, f: (a: number, i: number) => number, cx = 0, cy = 0): Pt[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, r = f(a, i); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });

type Make = (r: () => number) => { out: Pt[]; holes?: Pt[][] };
/** Every kind of food. `r` gives a number from 0 to 1, so no two are quite alike. */
export const FOODS: Record<string, Make> = {
  melon: () => ({ out: smooth([[-100, -34], [-60, -40], [0, -42], [60, -40], [100, -34], [88, 14], [52, 50], [0, 64], [-52, 50], [-88, 14]]) }),
  pizza: (r) => ({ out: smooth([[-78, -70], [-40, -88], [0, -92], [40, -88], [78, -70], [52, -22], [26, 34], [4 + r() * 8, 92], [-22, 36], [-50, -20]]) }),
  banana: () => ({ out: smooth([[-98, -52], [-84, -64], [-72, -40], [-40, -4], [0, 10], [44, 4], [82, -24], [98, -18], [94, 6], [60, 42], [12, 58], [-38, 46], [-78, 8]]) }),
  pear: (r) => ({ out: smooth([[0, -98], [24, -84], [30, -46], [48, -8], [66, 34], [54, 78], [6, 94], [-46, 82], [-68, 40 + r() * 12], [-48, -4], [-28, -44], [-22, -84]]) }),
  leaf: () => ({ out: smooth([[-98, 34], [-70, -14], [-24, -54], [36, -66], [98, -58], [84, -6], [46, 40], [-8, 58], [-58, 52]]) }),
  fish: () => ({ out: smooth([[-98, 4], [-66, -36], [-14, -54], [34, -30], [58, -12], [98, -52], [86, -2], [98, 50], [56, 14], [30, 34], [-18, 50], [-68, 38]]) }),
  mushroom: () => ({ out: smooth([[-94, 2], [-82, -50], [-34, -86], [28, -88], [80, -54], [94, 0], [66, 18], [28, 16], [30, 60], [36, 88], [0, 96], [-34, 88], [-28, 58], [-26, 16], [-66, 18]]) }),
  croissant: () => ({ out: smooth([[-96, 54], [-92, 8], [-62, -40], [-14, -62], [36, -58], [78, -28], [98, 24], [92, 60], [70, 42], [46, 14], [8, 0], [-30, 8], [-56, 34], [-74, 62]]) }),
  star: (r) => { const k = 0.52 + r() * 0.12; return { out: smooth(ring(10, (_, i) => (i % 2 ? 98 * k : 98)), 6) }; },
  heart: (r) => ({ out: smooth([[0, -38], [28, -74], [72, -70], [94, -28], [76, 22], [36, 62], [r() * 14 - 7, 92], [-42, 56], [-80, 16], [-94, -30], [-70, -70], [-26, -74]]) }),
  gingerbread: () => ({ out: smooth([[0, -98], [30, -86], [34, -56], [24, -38], [64, -44], [92, -30], [84, -8], [42, -2], [38, 24], [60, 74], [48, 96], [22, 88], [0, 46], [-22, 88], [-50, 96], [-60, 72], [-38, 24], [-42, -2], [-84, -8], [-92, -30], [-64, -44], [-24, -38], [-34, -56], [-30, -86]], 5) }),
  lolly: (r) => ({ out: smooth([[-44, -58], [-26, -92], [14, -96], [18 + r() * 10, -72], [44, -62], [48, 0], [46, 38], [14, 46], [12, 86], [0, 96], [-12, 86], [-14, 46], [-46, 38], [-46, 0]]) }),
  egg: (r) => ({ out: smooth(ring(10, () => 66 + r() * 34)) }),
  chilli: () => ({ out: smooth([[-98, -34], [-80, -48], [-66, -28], [-28, -30], [22, -14], [62, 18], [98, 66], [48, 52], [-4, 36], [-48, 20], [-74, -8]]) }),
  doughnut: (r) => ({ out: smooth(ring(12, (a) => 92 + 6 * Math.sin(a * 2 + r()))), holes: [smooth(ring(8, () => 30 + r() * 10, (r() - 0.5) * 62, (r() - 0.5) * 62), 5)] }),
  cheese: (r) => ({ out: smooth([[-96, 52], [-94, 20], [-40, -10], [20, -40], [78, -66], [96, -56], [98, 0], [96, 52], [40, 56], [-40, 56]]), holes: [smooth(ring(7, () => 15 + r() * 5, 56, -14), 4), smooth(ring(7, () => 11 + r() * 4, 6 + r() * 12, 24), 4), smooth(ring(7, () => 9 + r() * 4, -48, 32), 4)] }),
  carrot: () => ({ out: smooth([[-92, -28], [-64, -40], [-28, -34], [20, -20], [62, -6], [98, 8], [60, 18], [16, 26], [-34, 36], [-70, 40], [-94, 24], [-80, 2]]) }),
  pretzel: (r) => ({ out: smooth([[-60, 74], [-94, 30], [-90, -30], [-48, -66], [0, -34], [48, -66], [90, -30], [94, 30], [60, 74], [0, 82]]), holes: [smooth(ring(8, () => 20 + r() * 6, -42, -12), 5), smooth(ring(8, () => 20 + r() * 6, 42, -8), 5), smooth(ring(8, () => 14 + r() * 5, 0, 44), 5)] }),
  dough: (r) => ({ out: smooth(ring(9, () => 48 + r() * 50)) }),
};
export const HOLED = ["doughnut", "cheese", "pretzel"];

/** One of them, turned, stretched and perhaps mirrored, so knowing the answer to the last one is no use. Fits a circle of `size`. */
export function makeFood(skin: string, r: () => number, { size = 96, x = 0, y = 0 } = {}): Food {
  const { out, holes = [] } = FOODS[skin](r), turn = r() * Math.PI * 2, wide = 0.78 + r() * 0.44, flip = r() < 0.5 ? -1 : 1, lean = (r() - 0.5) * 0.5;
  const move = ([px, py]: Pt): Pt => { const a = (px * wide + py * lean) * flip, b = py / Math.sqrt(wide); return [a * Math.cos(turn) - b * Math.sin(turn), a * Math.sin(turn) + b * Math.cos(turn)]; };
  const o = out.map(move), xs = o.map((p) => p[0]), ys = o.map((p) => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const k = size / Math.max(...o.map(([a, b]) => Math.hypot(a - cx, b - cy))), fit = ([a, b]: Pt): Pt => [Math.round((x + (a - cx) * k) * 10) / 10, Math.round((y + (b - cy) * k) * 10) / 10];
  return { skin, out: o.map(fit), holes: holes.map((h) => h.map(move).map(fit)) };
}

export function area(p: readonly Pt[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) { const [a, b] = p[i], [c, d] = p[(i + 1) % p.length]; s += a * d - c * b; }
  return Math.abs(s) / 2;
}
/** Which side of the line, and how far (times its length). */
const side = ([x1, y1, x2, y2]: Line, [x, y]: Pt) => (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1);
/** The part of an outline on one side of the line that goes on for ever through the two points. */
export function clip(p: readonly Pt[], line: Line, which: 1 | -1): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], sa = side(line, a) * which, sb = side(line, b) * which;
    if (sa >= 0) out.push(a);
    if (sa * sb < 0) { const t = sa / (sa - sb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
/** How much of the food is on one side, from 0 to 1. */
export function share(f: Food, line: Line): number {
  const whole = area(f.out) - f.holes.reduce((s, h) => s + area(h), 0);
  return (area(clip(f.out, line, 1)) - f.holes.reduce((s, h) => s + area(clip(h, line, 1)), 0)) / whole;
}
