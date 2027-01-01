// What a TV can't draw as a plain box or as letters (gradients, soft shadows, drawings, icons) is written here as an svg,
// which the hub turns into a picture. "tv:" links stand for the pages' own pictures and are filled in at the last moment.
import { createHash } from "node:crypto";
import sharp from "sharp";
import { len, splitTop, type Style } from "./css";
import { natural, onDisk } from "./files";
import { outline, wide } from "./text";
import { El } from "./tree";

/** A picture is made for a TV that shows the 1280x720 page on 1920x1080. */
const SHARP = 1.5;
export interface Rect { x: number; y: number; w: number; h: number }
export interface Art extends Rect { svg: string }

const n2 = (n: number) => String(Math.round(n * 100) / 100);
type Rgba = [number, number, number, number];
export function rgba(c: string | undefined, ink = "#000"): Rgba {
  let s = (c ?? "transparent").trim().toLowerCase();
  if (s === "currentcolor") s = ink.toLowerCase();
  if (s === "white") return [255, 255, 255, 1];
  if (s === "black") return [0, 0, 0, 1];
  const hex = /^#([0-9a-f]+)$/.exec(s)?.[1];
  if (hex) { const h = hex.length < 6 ? [...hex].map((x) => x + x).join("") : hex, b = [0, 2, 4, 6].map((i) => parseInt(h.slice(i, i + 2) || "ff", 16)); return [b[0], b[1], b[2], b[3] / 255]; }
  const m = /^rgba?\((.*)\)$/.exec(s);
  if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map((x) => (x.endsWith("%") ? parseFloat(x) / 100 : +x)); return [p[0], p[1], p[2], p[3] ?? 1]; }
  return [0, 0, 0, 0];
}
export const hex = ([r, g, b, a]: Rgba): string => "#" + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, "0")).join("") + (a >= 0.999 ? "" : Math.round(a * 255).toString(16).padStart(2, "0"));
const paint = (c: Rgba, what = "fill") => `${what}="rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})"${c[3] < 0.999 ? ` ${what}-opacity="${n2(c[3])}"` : ""}`;

export type Radii = [number, number, number, number];
export function radii(s: Style, w: number, h: number): Radii {
  const v = splitTop((s["border-radius"] ?? "0").split("/")[0], " "), [a, b = a, c = a, d = b] = v, z = parseFloat(s["font-size"]);
  const r = [a, b, c, d].map((x) => (x?.endsWith("%") ? (parseFloat(x) / 100) * Math.min(w, h) : len(x, z, w) ?? 0)), k = Math.min(1, w / Math.max(1e-6, r[0] + r[1], r[2] + r[3]), h / Math.max(1e-6, r[0] + r[3], r[1] + r[2]));
  return r.map((x) => Math.max(0, x * k)) as Radii;
}
function round({ x, y, w, h }: Rect, [a, b, c, d]: Radii): string {
  if (w <= 0 || h <= 0) return "";
  if (!a && !b && !c && !d) return `M${n2(x)} ${n2(y)}h${n2(w)}v${n2(h)}h${n2(-w)}z`;
  const arc = (r: number, dx: number, dy: number) => (r ? `a${n2(r)} ${n2(r)} 0 0 1 ${n2(dx)} ${n2(dy)}` : "");
  return `M${n2(x + a)} ${n2(y)}h${n2(w - a - b)}${arc(b, b, b)}v${n2(h - b - c)}${arc(c, -c, c)}h${n2(c + d - w)}${arc(d, -d, -d)}v${n2(d + a - h)}${arc(a, a, -a)}z`;
}
const grow = (r: Rect, n: number): Rect => ({ x: r.x - n, y: r.y - n, w: r.w + 2 * n, h: r.h + 2 * n });
const more = (r: Radii, n: number) => r.map((x) => (x ? Math.max(0, x + n) : 0)) as Radii;

export interface Shadow { inset: boolean; x: number; y: number; blur: number; spread: number; c: Rgba }
export function shadows(s: Style): Shadow[] {
  const v = s["box-shadow"], z = parseFloat(s["font-size"]);
  if (!v || v === "none") return [];
  return splitTop(v, ",").map((one) => {
    const t = splitTop(one, " "), inset = t.includes("inset"), nums = t.filter((x) => /^(-?[\d.]|calc|min|max)/.test(x)).map((x) => len(x, z, null) ?? 0), c = t.find((x) => x !== "inset" && !/^(-?[\d.]|calc|min|max)/.test(x));
    return { inset, x: nums[0] ?? 0, y: nums[1] ?? 0, blur: nums[2] ?? 0, spread: nums[3] ?? 0, c: rgba(c ?? "currentcolor", s.color) };
  });
}

// ---- gradients

interface Stop { c: Rgba; at: number | null }
class Defs {
  private n = 0;
  out = "";
  add(make: (id: string) => string): string { const id = `d${this.n++}`; this.out += make(id); return id; }
}
/** Colours along a line `L` long. Places not given are shared out, and none comes before the one ahead of it. */
function stops(list: string[], L: number, z: number, ink: string): { c: Rgba; at: number }[] {
  const out: Stop[] = [];
  for (const s of list) {
    const t = splitTop(s, " "), c = rgba(t[0], ink), at = t.slice(1).map((x) => (/deg$/.test(x) ? parseFloat(x) : /turn$/.test(x) ? parseFloat(x) * 360 : len(x, z, L) ?? 0));
    if (!at.length) out.push({ c, at: null }); else for (const a of at) out.push({ c, at: a });
  }
  if (out[0].at === null) out[0].at = 0;
  if (out.at(-1)!.at === null) out.at(-1)!.at = L;
  let last = -Infinity;
  for (const s of out) if (s.at !== null) last = s.at = Math.max(last, s.at);
  for (let i = 0; i < out.length; i++) if (out[i].at === null) { let j = i; while (out[j].at === null) j++; const a = out[i - 1].at!, b = out[j].at!; for (let k = i; k < j; k++) out[k].at = a + ((b - a) * (k - i + 1)) / (j - i + 1); }
  return out as { c: Rgba; at: number }[];
}
/** Something that fades to nothing keeps its colour on the way, as in a browser; an svg would go through black. */
function fades(l: { c: Rgba; at: number }[]): { c: Rgba; at: number }[] {
  const out: { c: Rgba; at: number }[] = [];
  l.forEach((s, i) => {
    if (s.c[3] > 0) return void out.push(s);
    const a = l[i - 1], b = l[i + 1];
    if (a) out.push({ c: [a.c[0], a.c[1], a.c[2], 0], at: s.at });
    if (b) out.push({ c: [b.c[0], b.c[1], b.c[2], 0], at: s.at });
  });
  return out;
}
const place = (v: string, whole: number, own: number, z: number) => (v === "left" || v === "top" ? 0 : v === "right" || v === "bottom" ? whole - own : v === "center" ? (whole - own) / 2 : v.endsWith("%") ? ((whole - own) * parseFloat(v)) / 100 : len(v, z, whole) ?? 0);
function spot(v: string[], w: number, h: number, ow: number, oh: number, z: number): [number, number] {
  let [a = "center", b = "center"] = v;
  if (a === "top" || a === "bottom" || b === "left" || b === "right") [a, b] = [b, a];
  return [place(a, w, ow, z), place(b, h, oh, z)];
}
/** One gradient over a box, as shapes. */
function gradient(v: string, r: Rect, z: number, ink: string, defs: Defs): string {
  const m = /^(repeating-)?(linear|radial|conic)-gradient\(([^]*)\)$/.exec(v)!, over = !!m[1], args = splitTop(m[3], ",");
  let how = "";
  if (!/^(#|rgb|white|black|transparent|currentcolor)/i.test(args[0])) how = args.shift()!;
  const box = `<rect x="${n2(r.x)}" y="${n2(r.y)}" width="${n2(r.w)}" height="${n2(r.h)}"`;
  const write = (l: { c: Rgba; at: number }[], from: number, to: number) => fades(l).map((s) => `<stop offset="${n2(((s.at - from) / (to - from || 1)) * 100)}%" ${paint(s.c, "stop").replace('stop="', 'stop-color="')}/>`).join("");
  if (m[2] === "linear") {
    let a = 180;
    if (/deg$/.test(how)) a = parseFloat(how); else if (/turn$/.test(how)) a = parseFloat(how) * 360; else if (how.startsWith("to ")) {
      const t = how.slice(3), corner = t.split(" ").length > 1, up = /top/.test(t), left = /left/.test(t), right = /right/.test(t);
      a = corner ? (Math.atan2(r.h, r.w) * 180) / Math.PI : 0;
      a = corner ? (up ? (right ? a : 360 - a) : right ? 180 - a : 180 + a) : up ? 0 : right ? 90 : left ? 270 : 180;
    }
    const t = (a * Math.PI) / 180, dx = Math.sin(t), dy = -Math.cos(t), L = Math.abs(r.w * dx) + Math.abs(r.h * dy), cx = r.x + r.w / 2, cy = r.y + r.h / 2, l = stops(args, L, z, ink);
    const from = over ? l[0].at : 0, to = over ? l.at(-1)!.at : L, p = (d: number) => [cx + dx * (d - L / 2), cy + dy * (d - L / 2)], [x1, y1] = p(from), [x2, y2] = p(to);
    const id = defs.add((id) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n2(x1)}" y1="${n2(y1)}" x2="${n2(x2)}" y2="${n2(y2)}"${over ? ' spreadMethod="repeat"' : ""}>${write(l, from, to)}</linearGradient>`);
    return `${box} fill="url(#${id})"/>`;
  }
  if (m[2] === "radial") {
    const [shape, where] = how.split(/\bat\b/).map((x) => x.trim()), [px, py] = where ? spot(splitTop(where, " "), r.w, r.h, 0, 0, z) : [r.w / 2, r.h / 2], t = splitTop(shape ?? "", " ");
    const sizes = t.filter((x) => /^[\d.]|^calc/.test(x)), sx = Math.max(px, r.w - px), sy = Math.max(py, r.h - py), nx = Math.min(px, r.w - px), ny = Math.min(py, r.h - py);
    let rx: number, ry: number;
    if (sizes.length) { rx = len(sizes[0], z, r.w)!; ry = sizes[1] ? len(sizes[1], z, r.h)! : rx; } else if (t.includes("circle")) rx = ry = t.includes("closest-side") ? Math.min(nx, ny) : t.includes("farthest-side") ? Math.max(sx, sy) : t.includes("closest-corner") ? Math.hypot(nx, ny) : Math.hypot(sx, sy);
    else if (t.includes("closest-side")) { rx = nx; ry = ny; } else if (t.includes("farthest-side")) { rx = sx; ry = sy; } else { rx = sx * Math.SQRT2; ry = sy * Math.SQRT2; }
    const l = stops(args, rx, z, ink), R = over ? l.at(-1)!.at : Math.max(rx, l.at(-1)!.at);
    const id = defs.add((id) => `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${n2(R)}" gradientTransform="translate(${n2(r.x + px)} ${n2(r.y + py)}) scale(1 ${ry / rx || 1})"${over ? ' spreadMethod="repeat"' : ""}>${write(l, 0, R)}</radialGradient>`);
    return `${box} fill="url(#${id})"/>`;
  }
  // Round a point: thin slices of one colour each, a hair wider than they need to be so no line shows between them.
  const [turn, where] = how.split(/\bat\b/).map((x) => x.trim()), start = parseFloat(/from\s+(-?[\d.]+)/.exec(turn ?? "")?.[1] ?? "0"), [px, py] = where ? spot(splitTop(where, " "), r.w, r.h, 0, 0, z) : [r.w / 2, r.h / 2];
  const l = stops(args, 360, z, ink);
  if (l[0].at > 0) l.unshift({ c: l[0].c, at: 0 });
  if (!over && l.at(-1)!.at < 360) l.push({ c: l.at(-1)!.c, at: 360 });
  const end = over ? l.at(-1)!.at : 360, R = Math.hypot(Math.max(px, r.w - px), Math.max(py, r.h - py)) * 1.5, x = r.x + px, y = r.y + py;
  const colour = (a: number): Rgba => { let i = l.findIndex((s) => s.at > a); if (i < 0) return l.at(-1)!.c; if (!i) return l[0].c; const p = l[i - 1], q = l[i], k = (a - p.at) / (q.at - p.at || 1); return p.c.map((v, j) => v + (q.c[j] - v) * k) as Rgba; };
  const slices: { a: number; b: number; c: Rgba }[] = [];
  for (let base = 0; base < 360; base += end) for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i], same = hex(a.c) === hex(b.c), n = same ? 1 : Math.max(1, Math.ceil((b.at - a.at) / 2));
    for (let j = 0; j < n && b.at > a.at; j++) { const f = base + a.at + ((b.at - a.at) * j) / n, g = Math.min(360, base + a.at + ((b.at - a.at) * (j + 1)) / n); if (f < 360) slices.push({ a: f, b: g, c: colour((a.at + ((b.at - a.at) * (j + 0.5)) / n)) }); }
  }
  const at = (d: number) => { const q = ((d + start - 90) * Math.PI) / 180; return `${n2(x + R * Math.cos(q))} ${n2(y + R * Math.sin(q))}`; };
  const clip = defs.add((id) => `<clipPath id="${id}">${box}/></clipPath>`);
  return `<g clip-path="url(#${clip})">${slices.filter((s) => s.c[3] > 0).map((s) => { const b = s.c[3] >= 0.999 ? s.b + 0.15 : s.b, mid = s.b - s.a > 90 ? `L${at((s.a + s.b) / 2)}` : ""; return `<path d="M${n2(x)} ${n2(y)}L${at(s.a)}${mid}L${at(b)}z" ${paint(s.c)}/>`; }).join("")}</g>`;
}

/** The layers of a background, the lowest first. */
function backdrop(s: Style, pad: Rect, box: Rect, defs: Defs): string {
  const layers = splitTop(s["background-image"] ?? "none", ","), z = parseFloat(s["font-size"]);
  const sizes = splitTop(s["background-size"] || "auto", ","), spots = splitTop(s["background-position"] || "0% 0%", ","), repeats = splitTop(s["background-repeat"] || "repeat", ",");
  const out: string[] = [];
  layers.forEach((layer, i) => {
    if (layer === "none") return;
    // "image position / size repeat": what is left after the image itself.
    const t = splitTop(layer, " ").flatMap((x) => (/\(/.test(x) ? [x] : x.split(/(\/)/).filter(Boolean))), img = t.find((x) => /(gradient|url)\(/.test(x));
    if (!img) return;
    let area = pad, all = box;
    if (t.includes("content-box")) { const [pt, pr, pb, pl] = ["top", "right", "bottom", "left"].map((d) => len(s[`padding-${d}`], z, box.w) ?? 0); area = all = { x: pad.x + pl, y: pad.y + pt, w: pad.w - pl - pr, h: pad.h - pt - pb }; }
    const rest = t.filter((x) => x !== img && x !== "content-box"), cut = rest.indexOf("/"), rep = rest.find((x) => /repeat/.test(x)) ?? repeats[i % repeats.length];
    const words = (l: string[]) => l.filter((x) => !/repeat|^\/$/.test(x)), pos = words(cut < 0 ? rest : rest.slice(0, cut)), siz = cut < 0 ? [] : words(rest.slice(cut + 1));
    const size = siz.length ? siz : splitTop(sizes[i % sizes.length], " "), at = pos.length ? pos : splitTop(spots[i % spots.length], " ");
    const url = /url\(\s*["']?([^"')]+)/.exec(img)?.[1], own = url ? natural(url) : null, ratio = own ? own[0] / own[1] : 0;
    if (url && !own) return;
    let w: number, h: number;
    if (size[0] === "cover" || size[0] === "contain") { const k = own ? (size[0] === "cover" ? Math.max(area.w / own[0], area.h / own[1]) : Math.min(area.w / own[0], area.h / own[1])) : 1; [w, h] = own ? [own[0] * k, own[1] * k] : [area.w, area.h]; } else {
      const sw = len(size[0], z, area.w), sh = len(size[1], z, area.h);
      w = sw ?? (sh && ratio ? sh * ratio : own?.[0] ?? area.w); h = sh ?? (sw && ratio ? sw / ratio : own?.[1] ?? area.h);
    }
    const [dx, dy] = spot(at, area.w, area.h, w, h, z), x = area.x + dx, y = area.y + dy;
    const draw = (r: Rect) => (url ? `<image href="tv:${url}" x="${n2(r.x)}" y="${n2(r.y)}" width="${n2(r.w)}" height="${n2(r.h)}" preserveAspectRatio="none"/>` : gradient(img, r, z, s.color, defs));
    const covers = x <= all.x + 0.5 && y <= all.y + 0.5 && x + w >= all.x + all.w - 0.5 && y + h >= all.y + all.h - 0.5;
    if (/no-repeat/.test(rep) || covers) out.push(draw({ x, y, w, h })); else {
      const id = defs.add((id) => `<pattern id="${id}" patternUnits="userSpaceOnUse" x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}">@${id}@</pattern>`), inner = draw({ x: 0, y: 0, w, h });
      defs.out = defs.out.replace(`@${id}@`, () => inner);
      const row = rep.startsWith("repeat-x"), col = rep.startsWith("repeat-y");
      out.push(`<rect x="${n2(col ? x : all.x)}" y="${n2(row ? y : all.y)}" width="${n2(col ? w : all.w)}" height="${n2(row ? h : all.h)}" fill="url(#${id})"/>`);
    }
  });
  return out.reverse().join("");
}

/** Everything a box shows of its own: shadow, background, border. */
export function decor(s: Style, w: number, h: number): Art | null {
  const box: Rect = { x: 0, y: 0, w, h }, r = radii(s, w, h), defs = new Defs(), all = shadows(s), bg = rgba(s["background-color"], s.color), z = parseFloat(s["font-size"]);
  const sides = ["top", "right", "bottom", "left"].map((d) => ({ w: len(s[`border-${d}-width`], z, null) ?? 0, how: s[`border-${d}-style`], c: rgba(s[`border-${d}-color`], s.color) }));
  let edge: Rect = box, out = "";
  const solid = bg[3] >= 0.999;
  for (const d of all.filter((x) => !x.inset).reverse()) {
    if (!d.c[3]) continue;
    const big = grow({ ...box, x: d.x, y: d.y }, d.spread), path = round(big, more(r, d.spread)), reach = grow(big, d.blur * 1.2);
    if (!path) continue;
    const x = Math.min(edge.x, reach.x), y = Math.min(edge.y, reach.y);
    edge = { x, y, w: Math.max(edge.x + edge.w, reach.x + reach.w) - x, h: Math.max(edge.y + edge.h, reach.y + reach.h) - y };
    const f = d.blur ? ` filter="url(#${defs.add((id) => `<filter id="${id}" filterUnits="userSpaceOnUse" x="${n2(reach.x - 40)}" y="${n2(reach.y - 40)}" width="${n2(reach.w + 80)}" height="${n2(reach.h + 80)}" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${n2(d.blur / 2)}"/></filter>`)})"` : "";
    const clip = solid ? "" : ` clip-path="url(#${defs.add((id) => `<clipPath id="${id}"><path clip-rule="evenodd" d="M-3000 -3000h9000v9000h-9000z${round(box, r)}"/></clipPath>`)})"`;
    out += `<g${clip}><path d="${path}" ${paint(d.c)}${f}/></g>`;
  }
  const [t, ri, b, l] = sides.map((x) => x.w), pad: Rect = { x: l, y: t, w: w - l - ri, h: h - t - b }, inner = [Math.min(l, t), Math.min(ri, t), Math.min(ri, b), Math.min(l, b)].map((n, i) => Math.max(0, r[i] - n)) as Radii;
  const area = s["background-origin"] === "border-box" ? box : pad, layers = backdrop(s, area, box, defs);
  if (bg[3]) out += `<path d="${round(box, r)}" ${paint(bg)}/>`;
  if (layers) out += r.some(Boolean) ? `<g clip-path="url(#${defs.add((id) => `<clipPath id="${id}"><path d="${round(box, r)}"/></clipPath>`)})">${layers}</g>` : `<svg x="0" y="0" width="${n2(w)}" height="${n2(h)}" overflow="hidden">${layers}</svg>`;
  for (const d of all.filter((x) => x.inset).reverse()) {
    const hole = grow({ ...pad, x: pad.x + d.x, y: pad.y + d.y }, -d.spread), clip = defs.add((id) => `<clipPath id="${id}"><path d="${round(pad, inner)}"/></clipPath>`);
    const f = d.blur ? ` filter="url(#${defs.add((id) => `<filter id="${id}" filterUnits="userSpaceOnUse" x="-100" y="-100" width="${n2(w + 200)}" height="${n2(h + 200)}" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${n2(d.blur / 2)}"/></filter>`)})"` : "";
    out += `<g clip-path="url(#${clip})"><path fill-rule="evenodd" d="M-90 -90h${n2(w + 180)}v${n2(h + 180)}h${n2(-w - 180)}z${round(hole, more(inner, -d.spread))}" ${paint(d.c)}${f}/></g>`;
  }
  const shown = sides.filter((x) => x.w && x.c[3]);
  if (shown.length) {
    const one = sides.every((x) => x.w === sides[0].w && hex(x.c) === hex(sides[0].c) && x.how === sides[0].how);
    if (one && sides[0].how !== "solid") {
      const bw = sides[0].w, mid = grow(box, -bw / 2), rr = more(r, -bw / 2), round4 = rr.reduce((n, x) => n + x, 0), L = 2 * (mid.w + mid.h) - 2 * round4 + (Math.PI / 2) * round4, dash = sides[0].how === "dotted" ? 0 : bw * 2, n = Math.max(1, Math.round(L / (dash ? bw * 3 : bw * 2))), gap = L / n - dash;
      out += `<path d="${round(mid, rr)}" fill="none" ${paint(sides[0].c, "stroke")} stroke-width="${n2(bw)}" stroke-dasharray="${n2(dash)} ${n2(gap)}"${dash ? "" : ' stroke-linecap="round"'}/>`;
    } else if (shown.every((x) => hex(x.c) === hex(shown[0].c)) && sides.every((x) => !x.w || x.c[3])) out += `<path fill-rule="evenodd" d="${round(box, r)}${round(pad, inner)}" ${paint(shown[0].c)}/>`;
    else {
      const clip = r.some(Boolean) ? ` clip-path="url(#${defs.add((id) => `<clipPath id="${id}"><path d="${round(box, r)}"/></clipPath>`)})"` : "", P = (...p: number[]) => p.map(n2).join(" ");
      const quad = [P(0, 0, w, 0, w - ri, t, l, t), P(w, 0, w, h, w - ri, h - b, w - ri, t), P(w, h, 0, h, l, h - b, w - ri, h - b), P(0, h, 0, 0, l, t, l, h - b)];
      out += `<g${clip}>${sides.map((x, i) => (x.w && x.c[3] ? `<polygon points="${quad[i]}" ${paint(x.c)}/>` : "")).join("")}</g>`;
    }
  }
  if (!out) return null;
  const poly = /^polygon\((.*)\)$/.exec(s["clip-path"] ?? "");
  if (poly) {
    const pts = splitTop(poly[1], ",").map((p) => { const [x, y] = splitTop(p, " "); return `${n2(len(x, z, w) ?? 0)},${n2(len(y, z, h) ?? 0)}`; }).join(" ");
    out = `<g clip-path="url(#${defs.add((id) => `<clipPath id="${id}"><polygon points="${pts}"/></clipPath>`)})">${out}</g>`;
    edge = box;
  }
  return { ...edge, svg: defs.out ? `<defs>${defs.out}</defs>${out}` : out };
}

/** Letters with an edge round them, or a picture of any other text. */
export function letters(t: string, s: Style, x: number, y: number, w: number): Art {
  const z = parseFloat(s["font-size"]), st = splitTop(s["-webkit-text-stroke"] ?? "", " "), sw = st.length ? len(st[0], z, null) ?? 0 : 0, d = outline(t, s, x, y), fill = `<path d="${d}" ${paint(rgba(s.color))}/>`;
  const edge = sw ? `<path d="${d}" fill="none" ${paint(rgba(st[1], s.color), "stroke")} stroke-width="${n2(sw)}" stroke-linejoin="round"/>` : "", p = sw / 2 + 2;
  return { x: x - p, y: y - z * 1.1 - p, w: w + 2 * p, h: z * 1.5 + 2 * p, svg: (s["paint-order"] ?? "").startsWith("stroke") ? edge + fill : fill + edge };
}

// ---- drawings that are svg already

const KEEP: Record<string, string> = { viewBox: "viewBox", d: "d", x: "x", y: "y", x1: "x1", y1: "y1", x2: "x2", y2: "y2", cx: "cx", cy: "cy", r: "r", rx: "rx", ry: "ry", width: "width", height: "height", points: "points", transform: "transform", offset: "offset", gradientUnits: "gradientUnits", gradientTransform: "gradientTransform", clipPathUnits: "clipPathUnits", patternUnits: "patternUnits", preserveAspectRatio: "preserveAspectRatio", fillRule: "fill-rule", clipRule: "clip-rule", shapeRendering: "shape-rendering", pathLength: "pathLength", id: "id", clipPath: "clip-path", mask: "mask", stopColor: "stop-color", stopOpacity: "stop-opacity", vectorEffect: "vector-effect" };
const LOOK = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-opacity", "stroke-dasharray", "fill-opacity", "opacity", "stroke-dashoffset"];
const clean = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function shape(e: El): string {
  if (e.style.display === "none" || e.style.visibility === "hidden") return "";
  let a = "";
  for (const k in KEEP) if (e.props[k] !== undefined && !(e.tag === "text" && /^[xy]$/.test(k))) a += ` ${KEEP[k]}="${clean(e.props[k])}"`;
  for (const k of LOOK) {
    const v = e.style[k];
    if (v === undefined || (k === "opacity" && v === "1")) continue;
    if (k === "fill" || k === "stroke") { if (v === "none") a += ` ${k}="none"`; else if (v.startsWith("url(")) a += ` ${k}="${clean(v)}"`; else { const c = rgba(v, e.style.color); a += ` ${paint(c, k)}`; } } else a += ` ${k}="${clean(v.replace(/px/g, ""))}"`;
  }
  const move = e.style.transform;
  if (move && move !== "none" && e.tag !== "svg") a += ` transform="${move.replace(/(\d)(px|deg)/g, "$1")}"`;
  if (e.tag === "text") {
    const t = e.kids.map((k) => (k instanceof El ? "" : k.text)).join(""), w = wide(t, e.style), at = e.style["text-anchor"], num = (v: unknown) => parseFloat(String(v ?? 0)), x = num(e.props.x) - (at === "middle" ? w / 2 : at === "end" ? w : 0);
    return `<path${a} d="${outline(t, e.style, x, num(e.props.y))}"/>`;
  }
  if (e.tag === "image") return `<image${a} href="tv:${clean(e.props.href ?? e.props.xlinkHref)}"/>`;
  return `<${e.tag}${a}>${e.children.map(shape).join("")}</${e.tag}>`;
}
/** What an <svg> in the page draws, in a box of this size. */
export function drawing(e: El, w: number, h: number): Art {
  const v = e.props.viewBox ? ` viewBox="${clean(e.props.viewBox)}"` : "", keep = e.props.preserveAspectRatio ? ` preserveAspectRatio="${clean(e.props.preserveAspectRatio)}"` : "";
  let a = "";
  for (const k of LOOK) { const s = e.style[k]; if (s === undefined || k === "opacity") continue; a += k === "fill" || k === "stroke" ? (s === "none" ? ` ${k}="none"` : ` ${paint(rgba(s, e.style.color), k)}`) : ` ${k}="${clean(s.replace(/px/g, ""))}"`; }
  return { x: 0, y: 0, w, h, svg: `<svg x="0" y="0" width="${n2(w)}" height="${n2(h)}"${v}${keep}${a}${e.props.shapeRendering ? ` shape-rendering="${e.props.shapeRendering}"` : ""}>${e.children.map(shape).join("")}</svg>` };
}
/** An <svg> of no size of its own that draws all round its corner: as big as what is in it. Only straight lines are looked at. */
export function loose(e: El): Art {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const see = (k: El) => {
    for (const m of String(k.props.points ?? k.props.d ?? "").matchAll(/(-?[\d.]+),(-?[\d.]+)/g)) { x0 = Math.min(x0, +m[1]); x1 = Math.max(x1, +m[1]); y0 = Math.min(y0, +m[2]); y1 = Math.max(y1, +m[2]); }
    k.children.forEach(see);
  };
  see(e);
  if (x0 === Infinity) return { x: 0, y: 0, w: 1, h: 1, svg: "" };
  return { x: x0 - 1, y: y0 - 1, w: x1 - x0 + 2, h: y1 - y0 + 2, svg: e.children.map(shape).join("") };
}
/** One of the pages' own pictures, made as small as it is shown: a TV has little room to keep big ones. */
export const photo = (src: string, w: number, h: number, r = 0, hue = 0): Art => {
  const img = `${hue ? `<filter id="hue" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feColorMatrix type="hueRotate" values="${hue}"/></filter>` : ""}<image${hue ? ' filter="url(#hue)"' : ""} href="tv:${src}" x="0" y="0" width="${n2(w)}" height="${n2(h)}" preserveAspectRatio="none"/>`;
  return { x: 0, y: 0, w, h, svg: r ? `<defs><clipPath id="r"><path d="${round({ x: 0, y: 0, w, h }, [r, r, r, r])}"/></clipPath></defs><g clip-path="url(#r)">${img}</g>` : img };
};
/** A plain box, and a stroke of a pen, for a picture made of several things. */
export const plain = (r: Rect, radius: number, c: string | null, b?: [number, string]): string => (c ? `<path d="${round(r, [radius, radius, radius, radius])}" ${paint(rgba(c))}/>` : "") + (b ? `<path d="${round(grow(r, -b[0] / 2), more([radius, radius, radius, radius], -b[0] / 2))}" fill="none" ${paint(rgba(b[1]), "stroke")} stroke-width="${n2(b[0])}"/>` : "");
export const words = (t: string, s: Style, x: number, y: number) => `<path d="${outline(t, s, x, y)}" ${paint(rgba(s.color))}/>`;
/** Art inside other art keeps its own names. */
export const nested = (a: Art, x: number, y: number, tag: string) => `<g transform="translate(${n2(x)} ${n2(y)})">${a.svg.replace(/id="(\w+)"/g, `id="${tag}$1"`).replace(/url\(#(\w+)\)/g, `url(#${tag}$1)`)}</g>`;

// ---- making the picture

/** To whole dots of the TV, so nothing is blurred by a half. */
export function snap(a: Art): Art {
  const x = Math.floor(a.x * SHARP + 0.01) / SHARP, y = Math.floor(a.y * SHARP + 0.01) / SHARP;
  return { ...a, x, y, w: Math.ceil((a.x + a.w - x) * SHARP - 0.01) / SHARP, h: Math.ceil((a.y + a.h - y) * SHARP - 0.01) / SHARP };
}
const keyOf = (a: Art) => createHash("sha1").update(`${n2(a.x)},${n2(a.y)},${n2(a.w)},${n2(a.h)}|${a.svg}`).digest("base64url").slice(0, 16);
export const nameOf = (a: Art) => keyOf(a);

const shrunk = new Map<string, Promise<string>>();
/** A picture of ours as data, no bigger than it is shown. */
function data(src: string, w: number, h: number): Promise<string> {
  const pw = Math.max(1, Math.min(2200, Math.round(w * SHARP))), ph = Math.max(1, Math.min(2200, Math.round(h * SHARP))), key = `${src}|${pw}|${ph}`;
  let p = shrunk.get(key);
  if (!p) {
    const file = onDisk(src);
    p = file ? sharp(file).resize(pw, ph, { fit: "fill" }).png({ compressionLevel: 1 }).toBuffer().then((b) => `data:image/png;base64,${b.toString("base64")}`, () => "") : Promise.resolve("");
    shrunk.set(key, p);
    // Only what is being made at the same time is worth sharing: these are big.
    void p.then(() => setTimeout(() => shrunk.delete(key), 3000).unref());
  }
  return p;
}
export async function make(a: Art): Promise<{ body: Buffer; type: string }> {
  const W = Math.max(1, Math.round(a.w * SHARP)), H = Math.max(1, Math.round(a.h * SHARP));
  const parts = a.svg.split(/(<image [^>]*>)/);
  const filled = await Promise.all(parts.map(async (p) => {
    const src = p.startsWith("<image ") && /href="tv:([^"]+)"/.exec(p)?.[1];
    if (!src) return p;
    const at = (n: string) => parseFloat(new RegExp(` ${n}="([^"]+)"`).exec(p)?.[1] ?? "0");
    return p.replace(/href="tv:[^"]+"/, `href="${await data(src, at("width"), at("height"))}"`);
  }));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${n2(a.x)} ${n2(a.y)} ${a.w} ${a.h}">${filled.join("")}</svg>`;
  const img = sharp(Buffer.from(svg), { limitInputPixels: 30_000_000, unlimited: true });
  if (W * H < 90_000) return { body: await img.png({ compressionLevel: 4 }).toBuffer(), type: "image/png" };
  const { data: raw, info } = await img.raw().toBuffer({ resolveWithObject: true }), of = () => sharp(raw, { raw: { width: info.width, height: info.height, channels: info.channels } });
  let clear = false;
  for (let i = 3; i < raw.length && info.channels === 4; i += 4) if (raw[i] < 255) { clear = true; break; }
  return clear ? { body: await of().webp({ quality: 88, alphaQuality: 95, effort: 1 }).toBuffer(), type: "image/webp" } : { body: await of().jpeg({ quality: 88, chromaSubsampling: "4:4:4" }).toBuffer(), type: "image/jpeg" };
}
