// Where everything on a page goes: blocks, lines of text, flex rows, grids and things put at a place, the way a browser
// does it for the styles the Game Nights pages use. In pixels of the 1280x720 page.
import { compute, len, splitTop, type Style } from "./css";
import { natural } from "./files";
import { cased, face, wide } from "./text";
import { El, type Txt } from "./tree";

type Four = [number, number, number, number];
/** A piece of text on one line: `y` is the line its letters stand on. All from the corner of the thing it is in. */
export interface Part { t: string; x: number; y: number; w: number; style: Style; id: string; of: El; /** Room it was given, for text that isn't at the left. */ from: number; room: number; align: string }
export interface Box {
  w: number; h: number;
  /** From the corner of the thing it is in: its parent, or for a thing put at a place the one it is put in. */
  x: number; y: number;
  pad: Four; bor: Four;
  parts: Part[];
  /** How far what is in it reaches, when it can be scrolled. */
  reach: number;
  forW: number; forH: number | null;
}

const size = (e: El) => parseFloat(e.style["font-size"]);
const px = (e: El, p: string, whole: number | null) => len(e.style[p], size(e), whole);
const at4 = (e: El, a: string, b: string, whole: number | null): Four => ["top", "right", "bottom", "left"].map((s) => px(e, `${a}${s}${b}`, whole) ?? 0) as Four;
const pads = (e: El, cw: number | null) => at4(e, "padding-", "", cw ?? 0);
const bords = (e: El) => at4(e, "border-", "-width", null);
const margin = (e: El, side: string, cw: number | null) => px(e, `margin-${side}`, cw);
const kind = (e: El) => e.style.display ?? "inline";
const isAbs = (e: El) => e.style.position === "absolute" || e.style.position === "fixed";
const isEl = (k: El | Txt): k is El => k instanceof El;
/** In a line of text: words, and boxes that sit among them. */
const inlineLevel = (k: El | Txt) => !isEl(k) || kind(k).startsWith("inline");
/** Words with a colour behind them are a box in the line, one that doesn't make the line higher. */
const marked = (e: El) => kind(e) === "inline" && e.tag !== "img" && e.tag !== "svg" && ((e.style["background-color"] ?? "transparent") !== "transparent" || (e.style["background-image"] ?? "none") !== "none");
const boxed = (e: El) => kind(e) !== "inline" || marked(e) || e.tag === "img" || e.tag === "svg" || e.tag === "canvas";
export const holds = (e: El) => !e.parent || (e.style.position ?? "static") !== "static" || (e.style.transform ?? "none") !== "none" || !!e.style["will-change"];

const MADE = -1;
let made = 0;
/** What is in `e`, with its ::before and ::after, and without what isn't shown. */
export function inside(e: El): (El | Txt)[] {
  return ((e.kept.flow as (El | Txt)[] | undefined) ?? e.kids).filter((k) => !isEl(k) || kind(k) !== "none");
}
/** Works out every style, top down. */
export function restyle(e: El, on: El | null = null): void {
  e.style = compute(e, e.parent?.style ?? null, on);
  e.box = null;
  const extra = ["before", "after"].map((w) => {
    const s = compute(e, e.style, on, w);
    if (s.content === undefined || s.content === "none") return null;
    const x = (e.kept[w] as El | undefined) ?? new El(MADE - ++made, "span", {}, null as never);
    e.kept[w] = x; x.parent = e; x.style = { display: "inline", ...s }; x.box = null;
    return x;
  });
  if (kind(e) === "none") return;
  let flow: (El | Txt)[] = extra[0] || extra[1] ? [...(extra[0] ? [extra[0]] : []), ...e.kids, ...(extra[1] ? [extra[1]] : [])] : e.kids;
  for (const k of e.kids) if (isEl(k)) restyle(k, on);
  if (/flex|grid/.test(kind(e))) {
    // Loose text in a row is a thing of its own, and everything else in it is a box.
    const out: (El | Txt)[] = [];
    const wraps = (e.kept.wraps ??= []) as El[];
    let n = 0, w: El | null = null;
    for (const k of flow) {
      if (isEl(k)) { w = null; if (kind(k).startsWith("inline")) k.style.display = kind(k) === "inline-flex" ? "flex" : kind(k) === "inline-grid" ? "grid" : "block"; out.push(k); continue; }
      if (!w) {
        if (!k.text.trim()) continue;
        w = wraps[n] ??= new El(MADE - ++made, "span", {}, null as never); n++;
        const own: Style = {};
        for (const p in e.style) if (p.startsWith("--") || /^(color|font-|line-height|letter-spacing|text-(align|transform|wrap|shadow)|white-space|overflow-wrap|visibility)/.test(p)) own[p] = e.style[p];
        w.parent = e; w.style = { ...own, display: "block" }; w.box = null; w.kids = []; out.push(w);
      }
      w.kids.push(k);
    }
    flow = out;
  }
  for (const k of flow) if (isEl(k) && isAbs(k) && kind(k).startsWith("inline")) k.style.display = kind(k) === "inline-flex" ? "flex" : "block";
  e.kept.flow = flow;
}

// ---- how big

const known = new Map<El, { min: number; max: number }>();
/** The least and the most width it asks for, with its padding, without its margins. */
function asks(e: El): { min: number; max: number } {
  let r = known.get(e);
  if (r) return r;
  const [, pr, , pl] = pads(e, null), [, br, , bl] = bords(e), edge = pr + pl + br + bl, set = px(e, "width", null);
  const lo = px(e, "min-width", null), hi = px(e, "max-width", null), clamp = (n: number) => Math.max(lo ?? 0, Math.min(hi ?? Infinity, n));
  if (replaced(e)) { const [w] = own(e, Infinity, null); r = { min: w === Infinity ? 0 : w, max: w === Infinity ? 300 : w }; if (/%/.test(e.style.width ?? "")) r.min = 0; }
  else if (set !== null) r = { min: clamp(set), max: clamp(set) };
  else {
    const c = asksInside(e);
    r = { min: clamp(c.min + edge), max: clamp(c.max + edge) };
  }
  known.set(e, r);
  return r;
}
const outer = (k: El) => { const m = (margin(k, "left", null) ?? 0) + (margin(k, "right", null) ?? 0), a = asks(k); return { min: a.min + m, max: a.max + m }; };
function asksInside(e: El): { min: number; max: number } {
  const all = inside(e).filter((k) => !isEl(k) || !isAbs(k)), d = kind(e);
  if (/flex/.test(d)) {
    const kids = (all as El[]).map((k) => { const o = outer(k), b = px(k, "flex-basis", null); return b && !(e.style["flex-direction"] ?? "").startsWith("column") ? { min: Math.max(o.min, b), max: Math.max(o.max, b) } : o; }), gap = px(e, "column-gap", null) ?? 0;
    if ((e.style["flex-direction"] ?? "row").startsWith("column")) return { min: Math.max(0, ...kids.map((k) => k.min)), max: Math.max(0, ...kids.map((k) => k.max)) };
    const gaps = gap * Math.max(0, kids.length - 1), sum = (p: "min" | "max") => kids.reduce((n, k) => n + k[p], gaps);
    return { min: e.style["flex-wrap"] === "wrap" ? Math.max(0, ...kids.map((k) => k.min)) : sum("min"), max: sum("max") };
  }
  if (/grid/.test(d)) {
    const t = tracks(e.style["grid-template-columns"], size(e), null, 0), n = t.length || 1, gap = (px(e, "column-gap", null) ?? 0) * (n - 1), cols = Array.from({ length: n }, () => ({ min: 0, max: 0 }));
    for (const { k, col, wide: w } of grid(e, all as El[], n)) { const o = outer(k); for (let i = col; i < col + w; i++) { cols[i].min = Math.max(cols[i].min, o.min / w); cols[i].max = Math.max(cols[i].max, o.max / w); } }
    t.forEach((x, i) => { if (x.px !== null) cols[i] = { min: x.px, max: x.px }; });
    const frs = t.map((x, i) => (x.fr ? cols[i].max / x.fr : 0)), fr = Math.max(0, ...frs);
    t.forEach((x, i) => { if (x.fr) cols[i].max = fr * x.fr; });
    return { min: cols.reduce((s, c) => s + c.min, gap), max: cols.reduce((s, c) => s + c.max, gap) };
  }
  let min = 0, max = 0, run: (El | Txt)[] = [];
  const flush = () => {
    if (!run.length) return;
    let line = 0, word = 0;
    const items = words(e, run, null), still = /nowrap|pre$/.test(e.style["white-space"] ?? "");
    for (const it of items) {
      if (it.br) { max = Math.max(max, line); line = word = 0; continue; }
      if (it.space && !line) continue;
      word = it.glued || still ? word + it.w : it.space ? 0 : it.w;
      line += it.w;
      min = Math.max(min, word);
      max = Math.max(max, line - (it.space ? it.w : 0));
    }
    max = Math.max(max, items.at(-1)?.space ? line - items.at(-1)!.w : line);
    run = [];
  };
  for (const k of all) {
    if (inlineLevel(k)) { run.push(k); continue; }
    flush();
    const o = outer(k as El); min = Math.max(min, o.min); max = Math.max(max, o.max);
  }
  flush();
  return { min: Math.min(min, max), max };
}

const replaced = (e: El) => e.tag === "img" || e.tag === "svg" || e.tag === "canvas";
/** A picture's own size, within what it was told. */
function own(e: El, cw: number, ch: number | null): [number, number] {
  let w = px(e, "width", cw), h = px(e, "height", ch);
  const attr = (n: string) => { const v = parseFloat(e.props[n]); return Number.isFinite(v) ? v : null; }, view = /^\S+\s+\S+\s+(\S+)\s+(\S+)/.exec(e.props.viewBox ?? "");
  const real = e.tag === "img" ? natural(e.props.src) : null;
  const ratio = real ? real[0] / real[1] : view ? +view[1] / +view[2] : attr("width") && attr("height") ? attr("width")! / attr("height")! : null;
  w ??= attr("width");
  if (h === null && e.tag !== "img") h = e.style.height === "auto" ? null : attr("height");
  if (w === null && h !== null && ratio) w = h * ratio;
  w ??= e.tag === "img" ? real?.[0] ?? 0 : cw;
  const top = px(e, "max-width", Number.isFinite(cw) ? cw : null);
  if (top !== null && w > top) w = top;
  // Room round the picture inside its own edges doesn't change the picture's shape.
  const [pt, pr, pb, pl] = pads(e, Number.isFinite(cw) ? cw : null);
  h ??= ratio ? (w - pl - pr) / ratio + pt + pb : attr("height") ?? 150;
  const tall = px(e, "max-height", ch);
  if (tall !== null && h > tall) h = tall;
  return [w, h];
}
/** The size it is to have in a space `cw` wide. The height is null when what is in it decides. */
function used(e: El, cw: number, ch: number | null, fills: boolean, space = cw): [number, number | null] {
  if (replaced(e)) return own(e, cw, ch);
  const edge = e.style["box-sizing"] === "content-box", [pt, pr, pb, pl] = pads(e, cw), [bt, br, bb, bl] = bords(e), addW = edge ? pr + pl + br + bl : 0, addH = edge ? pt + pb + bt + bb : 0;
  let w = px(e, "width", cw), h = px(e, "height", ch);
  if (w !== null) w += addW;
  if (h !== null) h += addH;
  const ratio = parseFloat(e.style["aspect-ratio"] ?? "");
  if (w === null && h !== null && ratio) w = h * ratio;
  if (w === null) {
    const room = space - (margin(e, "left", cw) ?? 0) - (margin(e, "right", cw) ?? 0);
    if (e.style.width === "max-content") w = asks(e).max; else if (fills) w = room; else { const a = asks(e); w = Math.min(Math.max(a.min, room), a.max); }
  }
  w = Math.max(px(e, "min-width", cw) ?? 0, Math.min(px(e, "max-width", cw) ?? Infinity, w), pr + pl + br + bl);
  if (h === null && ratio) h = w / ratio;
  if (h !== null) h = Math.max(px(e, "min-height", ch) ?? 0, Math.min(px(e, "max-height", ch) ?? Infinity, h));
  return [w, h];
}

// ---- putting what is in it in its place

/** Lays out `e` at this size, and says how high it came out. */
export function lay(e: El, W: number, H: number | null): number {
  if (e.box && e.box.forW === W && e.box.forH === H) return e.box.h;
  const pad = pads(e, W), bor = bords(e), b: Box = { w: W, h: 0, x: e.box?.x ?? 0, y: e.box?.y ?? 0, pad, bor, parts: [], reach: 0, forW: W, forH: H };
  e.box = b;
  if (replaced(e)) return (b.h = H ?? own(e, W, null)[1]);
  const top = pad[0] + bor[0], left = pad[3] + bor[3], edge = top + pad[2] + bor[2], w = Math.max(0, W - left - pad[1] - bor[1]);
  const lo = Math.max(0, (px(e, "min-height", null) ?? 0) - edge), hi = Math.max(0, (px(e, "max-height", null) ?? Infinity) - edge);
  const room: Room = { w, h: H === null ? null : Math.max(0, H - edge), lo, hi, left, top };
  const kids = inside(e).filter((k) => !isEl(k) || !isAbs(k)), d = kind(e);
  const made = /flex/.test(d) ? flex(e, kids as El[], room) : /grid/.test(d) ? layGrid(e, kids as El[], room) : block(e, kids, room);
  b.reach = made + edge;
  // What is in a button sits in its middle, however high it is.
  if (e.tag === "button" && !/flex|grid/.test(d)) {
    const down = ((H === null ? Math.max(lo, made) : room.h!) - made) / 2;
    if (down > 0) { for (const p of b.parts) p.y += down; for (const k of kids) if (isEl(k) && k.box) k.box.y += down; }
  }
  return (b.h = H ?? Math.max(lo, Math.min(hi, made)) + edge);
}
interface Room { w: number; h: number | null; lo: number; hi: number; left: number; top: number }
const put = (k: El, x: number, y: number) => {
  const b = k.box!;
  b.x = x; b.y = y;
  if (k.style.position === "relative") { b.x += px(k, "left", null) ?? -(px(k, "right", null) ?? 0); b.y += px(k, "top", null) ?? -(px(k, "bottom", null) ?? 0); }
};

/** Margins that touch become one. A box with nothing between its edge and its first child gives that child's margin away. */
const join = (a: number, b: number) => Math.max(a, b, 0) + Math.min(a, b, 0);
const meets = (e: El) => e.parent && kind(e) === "block" && !isAbs(e) && !/hidden|auto|clip/.test(e.style["overflow-y"] ?? "") && !/flex|grid/.test(kind(e.parent));
function edgeMargin(e: El, side: "top" | "bottom", cw: number): number {
  const m = margin(e, side, cw) ?? 0;
  if (!meets(e) || replaced(e) || px(e, `padding-${side}`, cw) || px(e, `border-${side}-width`, null) || (side === "bottom" && px(e, "height", null) !== null)) return m;
  const l = inside(e).filter((k) => (isEl(k) ? !isAbs(k) : k.text.trim())), k = side === "top" ? l[0] : l.at(-1);
  return k && isEl(k) && !inlineLevel(k) ? join(m, edgeMargin(k, side, cw)) : m;
}
function block(e: El, kids: (El | Txt)[], r: Room): number {
  let y = 0, last = 0, first = true, run: (El | Txt)[] = [];
  const open = meets(e) && !px(e, "padding-top", r.w) && !px(e, "border-top-width", null);
  const flush = () => {
    if (run.some((k) => isEl(k) || k.text.trim())) { y += last; last = 0; first = false; y += lines(e, run, r, y); }
    run = [];
  };
  for (const k of kids) {
    if (inlineLevel(k)) { run.push(k); continue; }
    flush();
    const c = k as El, m = edgeMargin(c, "top", r.w);
    y += first && open ? 0 : join(last, m);
    const [w, h] = used(c, r.w, r.h, true), ml = margin(c, "left", r.w), mr = margin(c, "right", r.w);
    const tall = lay(c, w, h), free = r.w - w;
    put(c, r.left + (ml === null && c.style["margin-left"] === "auto" ? (c.style["margin-right"] === "auto" ? free / 2 : free - (mr ?? 0)) : ml ?? 0), r.top + y);
    y += tall; last = edgeMargin(c, "bottom", r.w); first = false;
  }
  flush();
  const shut = !meets(e) || px(e, "padding-bottom", r.w) || px(e, "border-bottom-width", null);
  return y + (shut ? last : 0);
}

const auto = (e: El, side: string) => e.style[`margin-${side}`] === "auto";
/** Free space given out along a row: where it starts, and what goes between. */
function share(how: string | undefined, free: number, n: number): [number, number] {
  switch (how) {
    case "center": return [free / 2, 0];
    case "flex-end": case "end": return [free, 0];
    case "space-between": return n > 1 && free > 0 ? [0, free / (n - 1)] : [0, 0];
    case "space-around": return free > 0 ? [free / n / 2, free / n] : [free / 2, 0];
    case "space-evenly": return free > 0 ? [free / (n + 1), free / (n + 1)] : [free / 2, 0];
    default: return [0, 0];
  }
}
function flex(e: El, kids: El[], r: Room): number {
  const dir = e.style["flex-direction"] ?? "row", col = dir.startsWith("column"), wrap = e.style["flex-wrap"] === "wrap";
  const gap = px(e, col ? "row-gap" : "column-gap", r.w) ?? 0, between = px(e, col ? "column-gap" : "row-gap", r.w) ?? 0;
  if (dir.endsWith("reverse")) kids = [...kids].reverse();
  const [a, z, s, t] = col ? ["top", "bottom", "left", "right"] : ["left", "right", "top", "bottom"];
  const how = (k: El) => { const v = k.style["align-self"]; return (v && v !== "auto" ? v : e.style["align-items"]) || "stretch"; };
  const items = kids.map((k) => {
    const ms = (margin(k, a, r.w) ?? 0) + (margin(k, z, r.w) ?? 0), mc = (margin(k, s, r.w) ?? 0) + (margin(k, t, r.w) ?? 0);
    const basis = px(k, "flex-basis", col ? r.h : r.w), clip = /hidden|auto|clip/.test(k.style[col ? "overflow-y" : "overflow-x"] ?? "");
    let base: number, least: number, cross = 0;
    if (!col) {
      const set = replaced(k) ? own(k, r.w, r.h)[0] : px(k, "width", r.w), want = asks(k);
      base = basis ?? (set === null ? want.max : set);
      least = px(k, "min-width", r.w) ?? (clip ? 0 : Math.min(want.min, set ?? Infinity));
      const most = px(k, "max-width", r.w) ?? Infinity, ratio = parseFloat(k.style["aspect-ratio"] ?? "");
      if (basis === null && set === null && ratio && px(k, "height", r.h) !== null) base = px(k, "height", r.h)! * ratio;
      return { k, ms, mc, base, least, most, size: 0, cross, grow: +(k.style["flex-grow"] ?? 0), shrink: +(k.style["flex-shrink"] ?? 1) };
    }
    const fills = how(k) === "stretch" && !auto(k, "left") && !auto(k, "right"), [w, h] = used(k, r.w, r.h, fills);
    cross = w;
    const natural = h ?? lay(k, w, null);
    base = basis ?? natural;
    least = px(k, "min-height", r.h) ?? (clip ? 0 : h ?? natural);
    if (basis !== null && h === null && !clip) least = Math.max(px(k, "min-height", r.h) ?? 0, lay(k, w, null));
    return { k, ms, mc, base, least, most: px(k, "max-height", r.h) ?? Infinity, size: 0, cross, grow: +(k.style["flex-grow"] ?? 0), shrink: +(k.style["flex-shrink"] ?? 1) };
  });
  type Item = (typeof items)[number];
  const fit = (i: Item, n: number) => Math.max(i.least, Math.min(i.most, n));
  let main = col ? r.h : r.w;
  const rows: Item[][] = [];
  if (wrap && main !== null) {
    let row: Item[] = [], x = 0;
    for (const i of items) {
      const n = fit(i, i.base) + i.ms;
      if (row.length && x + n > main + 0.01) { rows.push(row); row = []; x = 0; }
      row.push(i); x += n + gap;
    }
    if (row.length) rows.push(row);
  } else rows.push(items);
  let done = 0;
  const crosses: number[] = [];
  for (const row of rows) {
    const gaps = gap * Math.max(0, row.length - 1), natural = row.reduce((n, i) => n + fit(i, i.base) + i.ms, gaps);
    const space = main ?? Math.max(r.lo, Math.min(r.hi, natural));
    let free = space - row.reduce((n, i) => n + i.base + i.ms, gaps);
    const grows = space - natural > 0, open = new Set(row);
    row.forEach((i) => { i.size = fit(i, i.base); if (!(grows ? i.grow : i.shrink * i.base) || (grows ? i.base > i.size : i.base < i.size)) open.delete(i); });
    for (let again = true; again && open.size; ) {
      again = false;
      free = space - gaps - row.reduce((n, i) => n + i.ms + (open.has(i) ? i.base : i.size), 0);
      const all = [...open].reduce((n, i) => n + (grows ? i.grow : i.shrink * i.base), 0);
      let over = 0;
      const tries = [...open].map((i) => { const n = grows ? i.base + (free * i.grow) / Math.max(1, all) : i.base + (free * i.shrink * i.base) / all, f = fit(i, n); over += f - n; return { i, n, f }; });
      for (const x of tries) { x.i.size = x.f; if (over ? (over > 0 ? x.f > x.n : x.f < x.n) : false) { open.delete(x.i); again = true; } }
    }
    let cross = 0, up = 0, down = 0;
    for (const i of row) {
      if (col) { lay(i.k, i.cross, i.size); cross = Math.max(cross, i.cross + i.mc); continue; }
      const h = replaced(i.k) ? own(i.k, i.size, r.h)[1] : used(i.k, i.size, r.h, true)[1];
      i.cross = lay(i.k, i.size, h);
      if (how(i.k) === "baseline") { const b = baseline(i.k) + (margin(i.k, "top", r.w) ?? 0); up = Math.max(up, b); down = Math.max(down, i.cross + i.mc - b); } else cross = Math.max(cross, i.cross + i.mc);
    }
    cross = Math.max(cross, up + down);
    crosses.push(cross);
    let left = space - gaps - row.reduce((n, i) => n + i.size + i.ms, 0);
    const autos = row.reduce((n, i) => n + +auto(i.k, a) + +auto(i.k, z), 0), each = autos && left > 0 ? left / autos : 0;
    if (each) left = 0;
    let [x, more] = share(e.style["justify-content"], left, row.length);
    for (const i of row) {
      x += (margin(i.k, a, r.w) ?? 0) + (auto(i.k, a) ? each : 0);
      (i as Item & { at: number }).at = x;
      x += i.size + (margin(i.k, z, r.w) ?? 0) + (auto(i.k, z) ? each : 0) + gap + more;
    }
    done = Math.max(done, col ? natural : 0);
    row.forEach((i) => { (i as Item & { up: number }).up = up; });
  }
  const need = crosses.reduce((n, c) => n + c, between * (rows.length - 1)), whole = col ? r.w : r.h ?? Math.max(r.lo, Math.min(r.hi, need));
  let [y, more] = [0, 0];
  if (!wrap) crosses[0] = whole; else {
    const c = e.style["align-content"];
    if (!c || c === "normal" || c === "stretch") crosses.forEach((_, i) => { crosses[i] += Math.max(0, whole - need) / rows.length; }); else [y, more] = share(c, whole - need, rows.length);
  }
  rows.forEach((row, n) => {
    for (const i of row as (Item & { at: number; up: number })[]) {
      const h = how(i.k), ms = margin(i.k, s, r.w) ?? 0, still = auto(i.k, s) || auto(i.k, t);
      if (!col && h === "stretch" && !still && px(i.k, "height", r.h) === null && !replaced(i.k) && !i.k.style["aspect-ratio"]) i.cross = lay(i.k, i.size, Math.max(px(i.k, "min-height", r.h) ?? 0, Math.min(px(i.k, "max-height", r.h) ?? Infinity, crosses[n] - i.mc)));
      const free = crosses[n] - i.cross - i.mc, half = auto(i.k, s) && auto(i.k, t);
      const c = y + ms + (half ? free / 2 : auto(i.k, s) ? free : still ? 0 : h === "center" ? free / 2 : h === "flex-end" || h === "end" ? free : h === "baseline" ? i.up - baseline(i.k) - ms : 0);
      put(i.k, r.left + (col ? c : i.at), r.top + (col ? i.at : c));
    }
    y += crosses[n] + between + more;
  });
  return col ? done : Math.max(need, 0);
}

interface Track { px: number | null; fr: number; min: number | null }
function tracks(v: string | undefined, em: number, whole: number | null, gap: number): Track[] {
  if (!v || v === "none") return [];
  const one = (t: string): Track => {
    const m = /^minmax\((.*)\)$/.exec(t);
    if (m) { const [a, b] = splitTop(m[1], ","), hi = one(b); return { ...hi, min: len(a, em, whole) }; }
    return /fr$/.test(t) ? { px: null, fr: parseFloat(t), min: null } : { px: len(t, em, whole), fr: 0, min: null };
  };
  return splitTop(v, " ").flatMap((t) => {
    const m = /^repeat\((.*)\)$/.exec(t);
    if (!m) return [one(t)];
    const [n, ...rest] = splitTop(m[1], ","), list = splitTop(rest.join(","), " ").map(one);
    if (/^\d+$/.test(n)) return Array.from({ length: +n }, () => list).flat();
    const each = list.reduce((s, x) => s + (x.px ?? x.min ?? 0) + gap, 0);
    return Array.from({ length: Math.max(1, Math.floor(((whole ?? each) + gap) / each)) }, () => list).flat();
  });
}
/** Which square each thing goes in, row after row. */
function grid(e: El, kids: El[], n: number): { k: El; col: number; row: number; wide: number }[] {
  const taken = new Set<string>();
  let c = 0, r = 0;
  return kids.map((k) => {
    const v = k.style["grid-column"] ?? "", span = /span\s+(\d+)/.exec(v), set = /^(\d+)(?:\s*\/\s*(\d+))?$/.exec(v.trim()), w = Math.min(n, span ? +span[1] : set?.[2] ? +set[2] - +set[1] : 1);
    const free = () => Array.from({ length: w }, (_, i) => `${r},${c + i}`).every((x) => !taken.has(x));
    if (set) { if (+set[1] - 1 < c) r++; c = +set[1] - 1; }
    while (c + w > n || !free()) { if (set) r++; else { c++; if (c + w > n) { c = 0; r++; } } }
    for (let i = 0; i < w; i++) taken.add(`${r},${c + i}`);
    const at = { k, col: c, row: r, wide: w };
    c += w;
    return at;
  });
}
/** Gives a row of tracks their sizes. */
function sizes(t: Track[], need: { min: number; max: number }[], space: number | null, gap: number, fill: boolean): number[] {
  const out = t.map((x, i) => x.px ?? (x.fr ? 0 : need[i].max)), gaps = gap * Math.max(0, t.length - 1);
  if (space === null) { const fr = Math.max(0, ...t.map((x, i) => (x.fr ? need[i].max / x.fr : 0))); return out.map((n, i) => (t[i].fr ? fr * t[i].fr : n)); }
  if (t.some((x) => x.fr)) {
    const held = new Set<number>();
    for (;;) {
      const frs = t.reduce((n, x, i) => n + (held.has(i) ? 0 : x.fr), 0), left = space - gaps - out.reduce((n, x, i) => n + (t[i].fr && !held.has(i) ? 0 : x), 0), one = Math.max(0, left / Math.max(1, frs));
      let again = false;
      t.forEach((x, i) => { if (!x.fr || held.has(i)) return; const least = x.min ?? need[i].min; if (least > one * x.fr + 0.01) { out[i] = least; held.add(i); again = true; } else out[i] = one * x.fr; });
      if (!again) return out;
    }
  }
  const free = space - gaps - out.reduce((a, b) => a + b, 0), autos = t.filter((x) => x.px === null).length;
  if (free > 0 && fill && autos) return out.map((n, i) => (t[i].px === null ? n + free / autos : n));
  if (free < 0 && autos) {
    const give = t.reduce((n, x, i) => n + (x.px === null ? need[i].max - need[i].min : 0), 0);
    if (give) return out.map((n, i) => (t[i].px === null ? n + Math.max(-1, free / give) * (need[i].max - need[i].min) : n));
  }
  return out;
}
function layGrid(e: El, kids: El[], r: Room): number {
  const gx = px(e, "column-gap", r.w) ?? 0, gy = px(e, "row-gap", r.w) ?? 0, em = size(e);
  let cols = tracks(e.style["grid-template-columns"], em, r.w, gx);
  if (!cols.length) cols = [{ px: null, fr: 0, min: null }];
  const cells = grid(e, kids, cols.length), need = cols.map(() => ({ min: 0, max: 0 }));
  for (const c of cells) if (c.wide === 1) { const o = outer(c.k), clip = /hidden|auto|clip/.test(c.k.style["overflow-x"] ?? "") || c.k.style["min-width"] !== undefined; need[c.col].min = Math.max(need[c.col].min, clip ? 0 : o.min); need[c.col].max = Math.max(need[c.col].max, o.max); }
  const jc = e.style["justify-content"], normal = (v?: string) => !v || v === "normal" || v === "stretch";
  const ws = sizes(cols, need, r.w, gx, normal(jc)), [x0, mx] = normal(jc) ? [0, 0] : share(jc, r.w - gx * (cols.length - 1) - ws.reduce((a, b) => a + b, 0), cols.length);
  const xs = ws.map((_, i) => x0 + ws.slice(0, i).reduce((a, b) => a + b, 0) + i * (gx + mx));
  const n = Math.max(0, ...cells.map((c) => c.row + 1)), given = tracks(e.style["grid-template-rows"], em, r.h, gy), rest = tracks(e.style["grid-auto-rows"], em, r.h, gy)[0] ?? { px: null, fr: 0, min: null };
  const rows = Array.from({ length: Math.max(n, given.length) }, (_, i) => given[i] ?? rest), tall = rows.map(() => ({ min: 0, max: 0 }));
  const sits = cells.map((c) => {
    const cw = ws.slice(c.col, c.col + c.wide).reduce((a, b) => a + b, 0) + gx * (c.wide - 1), js = c.k.style["justify-self"] ?? e.style["justify-items"], as = c.k.style["align-self"] ?? e.style["align-items"];
    const [w, h] = used(c.k, cw, null, normal(js)), mv = (margin(c.k, "top", cw) ?? 0) + (margin(c.k, "bottom", cw) ?? 0), hh = lay(c.k, w, h);
    tall[c.row].min = Math.max(tall[c.row].min, hh + mv); tall[c.row].max = tall[c.row].min;
    return { c, cw, js, as, w, h, mv };
  });
  const ac = e.style["align-content"], hs = sizes(rows, tall, r.h ?? (r.lo > 0 ? Math.max(r.lo, tall.reduce((s, x) => s + x.max, gy * (rows.length - 1))) : null), gy, normal(ac));
  const all = hs.reduce((a, b) => a + b, 0) + gy * Math.max(0, rows.length - 1), [y0, my] = normal(ac) || r.h === null ? [0, 0] : share(ac, r.h - all, rows.length);
  for (const { c, cw, js, as, w, h, mv } of sits) {
    const ch = hs[c.row], y = y0 + hs.slice(0, c.row).reduce((a, b) => a + b, 0) + c.row * (gy + my);
    const pct = h === null && !replaced(c.k) ? px(c.k, "height", ch) : null;
    if (normal(as) && h === null && !c.k.style["aspect-ratio"]) lay(c.k, w, ch - mv); else if (pct !== null) lay(c.k, w, pct);
    const b = c.k.box!, ml = margin(c.k, "left", cw) ?? 0, mr = margin(c.k, "right", cw) ?? 0, fx = cw - b.w - ml - mr, fy = ch - b.h - mv;
    put(c.k, r.left + xs[c.col] + ml + (js === "center" ? fx / 2 : js === "end" ? fx : 0), r.top + y + (margin(c.k, "top", cw) ?? 0) + (as === "center" ? fy / 2 : as === "end" ? fy : 0));
  }
  return all;
}

// ---- lines of text

interface Word { w: number; t?: string; space?: boolean; br?: boolean; /** Can't be parted from the one before. */ glued?: boolean; style: Style; atom?: El; id: string; of: El }
/** The words and boxes of a run of text, in order. `W`: the room there is, for the boxes. */
function words(e: El, run: (El | Txt)[], W: number | null): Word[] {
  const out: Word[] = [];
  let spaced = true, was: Word | null = null;
  const add = (w: Word) => { out.push(w); was = w; };
  const go = (k: El | Txt, of: El) => {
    if (!isEl(k)) {
      const pre = /^pre/.test(of.style["white-space"] ?? ""), text = cased(k.text, of.style["text-transform"]);
      let n = 0;
      for (const m of text.matchAll(/[ \t\n\r]+|[^ \t\n\r-]*-+|[^ \t\n\r-]+/g)) {
        const t = m[0], id = `${k.id}.${n++}`;
        if (/^[ \t\n\r]/.test(t)) {
          if (pre) add({ w: wide(t, of.style), t, style: of.style, glued: true, id, of });
          else if (!spaced) { add({ w: wide(" ", of.style), t: " ", space: true, style: of.style, id, of }); spaced = true; }
        } else { add({ w: wide(t, of.style), t, glued: !!was && !was.space && !was.br && !was.atom && !/-$/.test(was.t ?? ""), style: of.style, id, of }); spaced = false; }
      }
    } else if (kind(k) === "none" || isAbs(k)) { /* not in the line */ } else if (k.tag === "br") { add({ w: 0, br: true, style: of.style, id: String(k.id), of }); spaced = true; } else if (boxed(k)) {
      const m = (margin(k, "left", W) ?? 0) + (margin(k, "right", W) ?? 0);
      let w: number;
      if (W === null) w = asks(k).max; else { const [uw, uh] = used(k, W, null, false); lay(k, uw, uh); w = uw; }
      add({ w: w + m, atom: k, style: of.style, id: String(k.id), of });
      spaced = false;
    } else {
      const l = (margin(k, "left", W) ?? 0) + (px(k, "padding-left", W) ?? 0), r = (margin(k, "right", W) ?? 0) + (px(k, "padding-right", W) ?? 0);
      if (l) add({ w: l, t: "", style: k.style, glued: !spaced, id: `${k.id}l`, of: k });
      for (const x of inside(k)) go(x, k);
      if (r) add({ w: r, t: "", style: k.style, glued: true, id: `${k.id}r`, of: k });
    }
  };
  for (const k of run) go(k, e);
  return out;
}
/** Above and below the line its letters stand on that a style takes up. A browser rounds a font's own height. */
function reach(s: Style): [number, number] {
  const z = parseFloat(s["font-size"]), f = face(s), up = Math.round(f.up * z), down = Math.round(f.down * z), v = s["line-height"];
  const L = !v || v === "normal" ? up + down : /px$/.test(v) ? parseFloat(v) : parseFloat(v) * z, half = (L - up - down) / 2;
  return [up + half, down + half];
}
function lines(e: El, run: (El | Txt)[], r: Room, y0: number): number {
  const all = words(e, run, r.w), still = /nowrap|^pre$/.test(e.style["white-space"] ?? ""), anywhere = /anywhere|break-word/.test(e.style["overflow-wrap"] ?? "");
  const cut = (W: number): Word[][] => {
    const out: Word[][] = [];
    let row: Word[] = [], x = 0;
    const next = () => { while (row.at(-1)?.space) row.pop(); out.push(row); row = []; x = 0; };
    for (let i = 0; i < all.length; ) {
      if (all[i].br) { next(); i++; continue; }
      let j = i + 1;
      while (j < all.length && all[j].glued) j++;
      const group = all.slice(i, j), w = group.reduce((n, g) => n + g.w, 0);
      i = j;
      if (group[0].space) { if (row.length) { row.push(...group); x += w; } continue; }
      if (!still && row.length && x + w > W + 0.02) next();
      if (anywhere && w > W && !still) {
        for (const g of group) {
          let part = "", n = 0;
          for (const c of g.t ?? "") {
            if (part && x + wide(part + c, g.style) > W) { row.push({ ...g, t: part, w: wide(part, g.style), id: `${g.id}.${n++}` }); next(); part = ""; }
            part += c;
          }
          row.push({ ...g, t: part, w: wide(part, g.style), id: `${g.id}.${n}` }); x += wide(part, g.style);
        }
        continue;
      }
      row.push(...group); x += w;
    }
    next();
    if (out.length > 1 && !out.at(-1)!.length) out.pop();
    return out;
  };
  let rows = cut(r.w);
  const wrap = e.style["text-wrap"], length = (row: Word[]) => row.reduce((n, w) => n + w.w, 0);
  if (!still && rows.length > 1 && (wrap === "balance" || wrap === "pretty")) {
    let lo = wrap === "balance" ? 0 : r.w * 0.6, hi = r.w;
    if (wrap === "balance") { while (hi - lo > 1) { const mid = (lo + hi) / 2; if (cut(mid).length > rows.length || cut(mid).some((x) => length(x) > mid + 0.1)) lo = mid; else hi = mid; } rows = cut(hi); }
    // Not one short word alone on the last line.
    else if (rows.at(-1)!.filter((w) => !w.space).length < 2) for (hi = r.w - 6; hi > lo; hi -= 6) { const t = cut(hi); if (t.length > rows.length) break; if (t.at(-1)!.filter((w) => !w.space).length > 1) { rows = t; break; } }
  }
  const b = e.box!, strut = reach(e.style), align = e.style["text-align"] ?? "left", dots = e.style["text-overflow"] === "ellipsis" && /hidden|clip/.test(e.style["overflow-x"] ?? "");
  let y = y0;
  for (let row of rows) {
    if (dots && length(row) > r.w + 0.5) {
      const out: Word[] = [], s = row[0].style, dot = wide("…", s);
      let x = 0;
      for (const w of row) {
        if (x + w.w + dot <= r.w) { out.push(w); x += w.w; continue; }
        let t = w.t ?? "";
        while (t && x + wide(t, w.style) + dot > r.w) t = t.slice(0, -1);
        out.push({ ...w, t: t + "…", w: wide(t + "…", w.style), space: false });
        break;
      }
      row = out;
    }
    let up = strut[0], down = strut[1];
    const lifts = row.map((w) => {
      if (!w.atom) { const [u, d] = reach(w.style); up = Math.max(up, u); down = Math.max(down, d); return 0; }
      const k = w.atom, h = k.box!.h, mt = margin(k, "top", r.w) ?? 0, mb = margin(k, "bottom", r.w) ?? 0, v = k.style["vertical-align"], z = parseFloat(w.style["font-size"]);
      let above = v === "middle" ? h / 2 + mt + z * 0.25 : baseline(k) + mt;
      if (v && v !== "middle" && v !== "baseline") above += len(v, size(k), 0) ?? 0;
      if (marked(k)) { const [u, d] = reach(k.style); up = Math.max(up, u); down = Math.max(down, d); return above - mt; }
      up = Math.max(up, above); down = Math.max(down, h + mt + mb - above);
      return above - mt;
    });
    const w = length(row), free = r.w - w;
    let x = align === "center" ? free / 2 : align === "right" || align === "end" ? free : 0;
    const base = y + up;
    let last: Part | null = null;
    row.forEach((k, i) => {
      if (k.atom) { put(k.atom, r.left + x + (margin(k.atom, "left", r.w) ?? 0), r.top + base - lifts[i]); last = null; } else if (k.t) {
        // Words that look the same are one piece.
        if (last && last.style === k.style) { last.t += k.t; last.w += k.w; } else if (!k.space || last || row[i + 1]) b.parts.push((last = { t: k.t, x: r.left + x, y: r.top + base, w: k.w, style: k.style, id: k.id, of: k.of, from: r.left, room: r.w, align }));
      } else last = null;
      x += k.w;
    });
    // A line that is one piece can be set in the middle by the TV, whose letters may be a hair wider.
    const mine = b.parts.filter((p) => p.y === r.top + base);
    if (mine.length > 1 || row.some((k) => k.atom)) for (const p of mine) p.align = "left";
    y += up + down;
  }
  return y - y0;
}
/** From its top edge to the line its first letters stand on. */
export function baseline(e: El): number {
  const b = e.box!;
  if (replaced(e)) return b.h;
  if (b.parts.length) return Math.min(...b.parts.map((p) => p.y));
  // The first thing in a row says where, also when there are no letters in it.
  if (/flex|grid/.test(kind(e))) { const k = inside(e).find((x): x is El => isEl(x) && !isAbs(x) && !!x.box); if (k) return k.box!.y + baseline(k); }
  for (const k of inside(e)) if (isEl(k) && !isAbs(k) && k.box && !replaced(k)) { const n = baseline(k); if (n !== k.box.h || inside(k).length) return k.box.y + n; }
  return b.h;
}

// ---- things put at a place

const inHolder = (e: El, holder: El): [number, number] => {
  let x = 0, y = 0;
  for (let p: El | null = e; p && p !== holder; p = isAbs(p) ? (p.kept.holder as El) : p.parent) { x += p.box?.x ?? 0; y += p.box?.y ?? 0; }
  return [x, y];
};
function putAbs(k: El, holder: El): void {
  const b = holder.box!, bw = b.w - b.bor[1] - b.bor[3], bh = b.h - b.bor[0] - b.bor[2], side = (p: string, n: number) => px(k, p, n);
  const l = side("left", bw), rr = side("right", bw), t = side("top", bh), bo = side("bottom", bh), ml = margin(k, "left", bw) ?? 0, mr = margin(k, "right", bw) ?? 0, mt = margin(k, "top", bw) ?? 0, mb = margin(k, "bottom", bw) ?? 0;
  k.kept.holder = holder;
  let w: number, h: number | null;
  const free = bw - (l ?? 0) - (rr ?? 0);
  if (px(k, "width", bw) === null && l !== null && rr !== null && !replaced(k)) { [w, h] = used(k, bw, bh, true, free); } else [w, h] = used(k, bw, bh, false, free);
  if (h === null && t !== null && bo !== null) h = Math.max(0, bh - t - bo - mt - mb);
  lay(k, w, h);
  const tall = k.box!.h;
  let x: number, y: number;
  if (l !== null || rr !== null) x = b.bor[3] + (l !== null && rr !== null && auto(k, "left") ? l + (bw - l - rr - w) / 2 : l !== null ? l + ml : bw - rr! - mr - w);
  if (t !== null || bo !== null) y = b.bor[0] + (t !== null && bo !== null && auto(k, "top") ? t + (bh - t - bo - tall) / 2 : t !== null ? t + mt : bh - bo! - mb - tall);
  if (l === null && rr === null || t === null && bo === null) {
    // Not told where: it is where it would have been.
    const p = k.parent!, pb = p.box!, [px0, py0] = inHolder(p, holder), centre = (dir: "x" | "y") => {
      const col = (p.style["flex-direction"] ?? "row").startsWith("column"), v = /flex|grid/.test(kind(p)) ? ((dir === "x") !== col ? p.style["justify-content"] ?? p.style["justify-items"] : p.style["align-items"]) : "";
      return v === "center";
    };
    const before = inside(p).slice(0, inside(p).indexOf(k)).filter((x): x is El => isEl(x) && !isAbs(x) && !!x.box).at(-1);
    if (l === null && rr === null) x = px0 + (centre("x") ? pb.bor[3] + pb.pad[3] + (pb.w - pb.bor[1] - pb.bor[3] - pb.pad[1] - pb.pad[3] - w) / 2 : pb.bor[3] + pb.pad[3]) + ml;
    if (t === null && bo === null) y = py0 + (centre("y") ? (pb.h - tall) / 2 : before && !/flex|grid/.test(kind(p)) ? before.box!.y + before.box!.h : pb.bor[0] + pb.pad[0]) + mt;
  }
  k.box!.x = x!; k.box!.y = y!;
}
function putAll(e: El): void {
  if (holds(e)) {
    const look = (p: El) => { for (const k of inside(p)) if (isEl(k)) { if (isAbs(k)) putAbs(k, e); if (!holds(k) && !isAbs(k)) look(k); } };
    look(e);
  }
  for (const k of inside(e)) if (isEl(k)) putAll(k);
}

/** Works out the whole page. */
export function page(root: El, w: number, h: number, on: El | null = null): void {
  known.clear();
  root.style = {};
  restyle(root, on);
  root.style.display = "block";
  lay(root, w, h);
  root.box!.x = root.box!.y = 0;
  putAll(root);
}
