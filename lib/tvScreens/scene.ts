// A page as the TVs get it: a few kinds of thing, each with its place, by an id that stays the same while the thing does.
// Both TV apps draw exactly this and know nothing else: experiences/vega-app/src/games and android-app/.../tv/games.
import { focusLook, len, type Style } from "./css";
import { drawing, decor, hex, letters, loose, nameOf, nested, photo, radii, rgba, shadows, snap, words, type Art, type Rect } from "./paint";
import { baseline, inside } from "./layout";
import { animate, pose, reached, slide, STILL, type Pose, type Track } from "./motion";
import { face, wide } from "./text";
import { El, type Txt } from "./tree";

interface At { x: number; y: number; w: number; h: number }
/** A plain box: `c` its colour, `r` how round, `b` an edge [width, colour] inside it. */
export interface BoxNode extends At { k: "box"; c?: string; r?: number; b?: [number, string] }
/** A picture: `src` is a path on the hub. */
export interface ImgNode extends At { k: "img"; src: string; r?: number }
/** One line of letters. x, y: the corner of the font's own box. `a`: c or r when it sits in the middle or at the end of `w`. `e`: room between letters. */
export interface TextNode extends At { k: "text"; s: string; f: string; z: number; c: string; a?: "c" | "r"; e?: number }
/** Pen strokes over `src`, the older ones: [colour, width, x, y, x, y, ...]. */
export interface InkNode extends At { k: "ink"; src?: string; l: (string | number)[][] }
export interface Look { /** The ring: from the button's corner, how round, how thick, its colour. */ ring?: [number, number, number, number, number, number, string]; bg?: string; ink?: string }
/** Things that belong together. `m`: where it is moved to; `t`: how it moves. `clip`: what hangs over its edge isn't shown.
    `scroll`: how far it reaches when the arrows can scroll it. `go`: it can be pressed. */
export interface GroupNode extends At { k: "g"; kids: string[]; m?: Pose; t?: Track; clip?: 1; r?: number; scroll?: number; go?: Look }
export type Node = BoxNode | ImgNode | TextNode | InkNode | GroupNode;
export interface Scene { nodes: Record<string, Node>; made: Map<string, Art> }

const n1 = (n: number) => Math.round(n * 100) / 100;
export const CAN = (e: El) => (e.tag === "button" && !e.props.disabled) || (e.tag === "a" && !!e.props.href) || e.props.tabIndex === 0;
const isEl = (k: El | Txt): k is El => k instanceof El;
const positioned = (e: El) => (e.style.position ?? "static") !== "static";

/** `madeAt`: where the hub hands out the pictures it makes. */
export function draw(root: El, now: number, madeAt: string): Scene {
  const nodes: Record<string, Node> = {}, made = new Map<string, Art>();
  const art = (a: Art): { src: string } & Rect => { const s = snap(a), name = nameOf(s); made.set(name, s); return { src: madeAt + name, x: s.x, y: s.y, w: s.w, h: s.h }; };

  /** What is drawn in one group, with where the group starts on the page. */
  interface Layer { ids: string[]; x: number; y: number; w: number; h: number; over: boolean }
  const add = (l: Layer, id: string, n: Node) => {
    nodes[id] = { ...n, x: n1(n.x), y: n1(n.y), w: n1(n.w), h: n1(n.h) } as Node;
    l.ids.push(id);
    if (n.x < -0.6 || n.y < -0.6 || n.x + n.w > l.w + 0.6 || n.y + n.h > l.h + 0.6) l.over = true;
  };

  /** The box itself, at x, y in its layer. */
  const skin = (e: El, id: string, l: Layer, x: number, y: number) => {
    const s = e.style, { w, h } = e.box!;
    if (s.visibility === "hidden" || w <= 0 || h <= 0) return;
    const bg = rgba(s["background-color"], s.color), img = s["background-image"] ?? "none", all = shadows(s).filter((d) => d.c[3]), r = radii(s, w, h);
    const bw = ["top", "right", "bottom", "left"].map((d) => (s[`border-${d}-style`] === "none" ? 0 : len(s[`border-${d}-width`], 0, null) ?? 0)), bc = ["top", "right", "bottom", "left"].map((d) => hex(rgba(s[`border-${d}-color`], s.color)));
    const edge = bw.some((n, i) => n && !/00$/.test(bc[i].length > 7 ? bc[i] : "")), face1 = /^url\(\s*["']?(\/api\/[^"')]+)/.exec(img)?.[1];
    const even = r.every((x) => Math.abs(x - r[0]) < 0.01), easy = even && !s["clip-path"] && (img === "none" || face1) && all.every((d) => !d.inset && !d.blur && (bg[3] >= 0.999 || face1 || (!d.x && !d.y && d.spread > 0))) && (!edge || (bw.every((n) => n === bw[0]) && bc.every((c) => c === bc[0]) && s["border-top-style"] === "solid"));
    if (easy) {
      [...all].reverse().forEach((d, i) => {
        const see = bg[3] >= 0.999 || face1, g = d.spread;
        // Seen through, a ring is only its edge.
        add(l, `${id}s${i}`, { k: "box", x: x + d.x - g, y: y + d.y - g, w: w + 2 * g, h: h + 2 * g, ...(r[0] ? { r: n1(r[0] + g) } : {}), ...(see ? { c: hex(d.c) } : { b: [g, hex(d.c)] as [number, string] }) });
      });
      if (bg[3] || edge) add(l, `${id}b`, { k: "box", x, y, w, h, ...(bg[3] ? { c: hex(bg) } : {}), ...(r[0] ? { r: n1(r[0]) } : {}), ...(edge ? { b: [bw[0], bc[0]] as [number, string] } : {}) });
      if (face1) add(l, `${id}f`, { k: "img", x, y, w, h, src: face1, ...(r[0] ? { r: n1(r[0]) } : {}) });
    } else if (bg[3] || img !== "none" || all.length || edge) {
      const a = decor(s, w, h);
      if (a) { const p = art(a); add(l, `${id}b`, { k: "img", ...p, x: x + p.x, y: y + p.y }); }
    }
    const ow = len(s["outline-width"], 0, null) ?? 0;
    if (ow) { const o = (len(s["outline-offset"], 0, null) ?? 0) + ow; add(l, `${id}o`, { k: "box", x: x - o, y: y - o, w: w + 2 * o, h: h + 2 * o, r: r[0] ? n1(r[0] + o) : 0, b: [ow, hex(rgba(s["outline-color"], s.color))] }); }
  };
  const text = (e: El, id: string, l: Layer, x: number, y: number) => {
    for (const p of e.box!.parts) {
      const s = p.style, t = p.t.replace(/\s+$/, ""), c = rgba(s.color);
      if (!t.trim() || s.visibility === "hidden") continue;
      if ((len(s["-webkit-text-stroke"]?.split(" ")[0], 0, null) ?? 0) > 0) { const a = art(letters(t, s, 0, 0, p.w)); add(l, `${p.id}p`, { k: "img", ...a, x: x + p.x + a.x, y: y + p.y + a.y }); continue; }
      const f = face(s), z = parseFloat(s["font-size"]), al = p.align === "center" ? "c" : p.align === "right" || p.align === "end" ? "r" : undefined, gap = len(s["letter-spacing"], z, null) ?? 0;
      const node: TextNode = { k: "text", x: x + (al ? p.from : p.x), y: y + p.y - f.up * z, w: al ? p.room : p.w, h: (f.up + f.down) * z, s: t, f: f.file, z: n1(z), c: hex(c), ...(al ? { a: al } : {}), ...(gap ? { e: n1(gap) } : {}) };
      const sh = /^(\S+) (\S+) (?:0\S* )?(#\S+|rgb.*)$/.exec(s["text-shadow"] ?? "");
      if (sh) add(l, `${p.id}t`, { ...node, x: node.x + (len(sh[1], z, null) ?? 0), y: node.y + (len(sh[2], z, null) ?? 0), c: hex(rgba(sh[3])) });
      add(l, p.id, node);
    }
  };

  /** The number before a line of a list. */
  const number = (e: El, id: string, l: Layer, x: number, y: number) => {
    const s = e.style, f = face(s), z = parseFloat(s["font-size"]), t = `${e.parent!.children.indexOf(e) + 1}.`, w = wide(t, s) + z * 0.32;
    add(l, `${id}n`, { k: "text", x: x - w, y: y + baseline(e) - f.up * z, w, h: (f.up + f.down) * z, s: t, f: f.file, z, c: hex(rgba(s.color)) });
  };
  /** Puts `e` into the layer: itself, then what is in it, then what is put on top. */
  const go = (e: El, l: Layer, X: number, Y: number) => {
    const { w, h } = e.box!, s = e.style, id = String(e.id), here = pose(s.transform, s.opacity, w, h, s["transform-origin"], parseFloat(s["font-size"]));
    const own = e.props["data-track"] as Track | undefined;
    // How it moves: told outright, by an animation that starts when the thing does, or on the way from where it was.
    let t = own ?? null;
    if (!own) {
      const a = s["animation-name"] ?? s.animation;
      if (a && a !== "none") {
        if (e.kept.anim !== a) { e.kept.anim = a; e.kept.track = animate(s, w, h, now); }
        t = e.kept.track as Track | null;
      } else {
        const was = e.kept.pose as Pose | undefined;
        if (e.kept.anim) { e.kept.anim = e.kept.track = undefined; } else if (was && s.transition && was.some((v, i) => Math.abs(v - here[i]) > 0.004)) {
          const old = e.kept.track as Track | undefined;
          e.kept.track = slide(s, old ? reached(old, now) : was, here, now) ?? undefined;
        }
        t = (e.kept.track as Track | undefined) ?? null;
      }
      e.kept.pose = here;
    }
    const still = here.every((v, i) => Math.abs(v - STILL[i]) < 0.0005), press = CAN(e), cut = /hidden|auto|clip|scroll/.test(s["overflow-y"] ?? ""), scroll = /auto|scroll/.test(s["overflow-y"] ?? "") && e.box!.reach > h + 1;
    const needs = !still || !!t || press || cut || !!s["will-change"];
    const inner: Layer = needs ? { ids: [], x: X, y: Y, w, h, over: false } : l;
    const skinned = cut && !press ? l : inner;
    // A box's own shadow isn't cut off by it, so it goes outside.
    if (cut && !press && (t || !still)) skin(e, id, inner, 0, 0); else skin(e, id, skinned, X - skinned.x, Y - skinned.y);
    const from = inner.ids.length;
    if (e.props["data-ink"]) ink(e, id, inner, X, Y);
    else if (e.tag === "img") {
      const src = String(e.props.src), [pt, pr, pb, pl] = e.box!.pad, iw = w - pl - pr, ih = h - pt - pb, r = pt ? 0 : radii(s, w, h)[0], x = X - inner.x + pl, y = Y - inner.y + pt;
      if (src.startsWith("/api/") || src.startsWith("data:")) add(inner, `${id}i`, { k: "img", x, y, w: iw, h: ih, src, ...(r ? { r: n1(r) } : {}) });
      else if (iw > 0 && ih > 0 && s.visibility !== "hidden") { const a = art(picture(src, iw, ih, r, s["object-fit"])); add(inner, `${id}i`, { k: "img", ...a, x: x + a.x, y: y + a.y }); }
    } else if (e.tag === "svg") {
      const [pt, pr, pb, pl] = e.box!.pad, [bt, br, bb, bl] = e.box!.bor;
      if (e.kids.length && w > 0 && h > 0 && s.visibility !== "hidden") { const a = art(w <= 1 ? loose(e) : drawing(e, w - pl - pr - bl - br, h - pt - pb - bt - bb)); add(inner, `${id}i`, { k: "img", ...a, x: X - inner.x + a.x + pl + bl, y: Y - inner.y + a.y + pt + bt }); }
    } else if (s["--bake"]) { const a = art(bake(e)); add(inner, `${id}i`, { k: "img", ...a, x: X - inner.x + a.x, y: Y - inner.y + a.y }); } else {
      // As in a browser: what is in the flow, then what has a place of its own, then by z-index.
      const later: { z: number; k: El; x: number; y: number }[] = [];
      const flow = (p: El, px: number, py: number) => {
        for (const k of inside(p)) if (isEl(k) && k.box) {
          const h2 = (k.kept.holder as El | undefined), abs = k.style.position === "absolute" || k.style.position === "fixed";
          const [kx, ky] = abs && h2 ? where(h2, k) : [px + k.box.x, py + k.box.y];
          spots.set(k, [kx, ky]);
          if (positioned(k) || (k.style.transform ?? "none") !== "none" || (k.style.opacity ?? "1") !== "1") later.push({ z: parseInt(k.style["z-index"] ?? "0") || 0, k, x: kx, y: ky }); else go(k, inner, kx, ky);
        }
      };
      spots.set(e, [X, Y]);
      flow(e, X, Y);
      text(e, id, inner, X - inner.x, Y - inner.y);
      if (e.tag === "li" && e.parent?.style["list-style"] === "decimal") number(e, id, inner, X - inner.x, Y - inner.y);
      later.sort((a, b) => a.z - b.z).forEach((x) => go(x.k, inner, x.x, x.y));
    }
    if (!needs) return;
    const r = radii(s, w, h), round = r[0], out = cut && (inner.over || scroll || (round > 3 && inner.ids.slice(from).some((i) => corner(nodes[i], w, h, round))));
    if (still && !t && !press && !out && !s["will-change"]) {
      // Nothing special after all: straight into the layer it is in.
      for (const i of inner.ids) { const n = nodes[i]; n.x = n1(n.x + X - l.x); n.y = n1(n.y + Y - l.y); l.ids.push(i); if (n.x < -0.6 || n.y < -0.6 || n.x + n.w > l.w + 0.6 || n.y + n.h > l.h + 0.6) l.over = true; }
      return;
    }
    const g: GroupNode = { k: "g", x: X - l.x, y: Y - l.y, w, h, kids: inner.ids, ...(still ? {} : { m: here.map((v, i) => Math.round(v * (i > 1 && i !== 4 ? 1000 : 10)) / (i > 1 && i !== 4 ? 1000 : 10)) as Pose }), ...(t ? { t } : {}), ...(out ? { clip: 1 as const, ...(round ? { r: n1(round) } : {}) } : {}), ...(scroll ? { scroll: n1(e.box!.reach) } : {}) };
    if (press) g.go = look(e);
    add(l, id, g);
    if (inner.over && !out) l.over = true;
  };
  const spots = new Map<El, [number, number]>();
  const where = (holder: El, k: El): [number, number] => { const [x, y] = spots.get(holder) ?? [0, 0]; return [x + k.box!.x, y + k.box!.y]; };
  const corner = (n: Node | undefined, w: number, h: number, r: number) => { if (!n || n.k === "text") return false; const d = r * 0.29, nr = "r" in n ? n.r ?? 0 : 0; return nr < r - 1 && (n.x < d || n.x + n.w > w - d) && (n.y < d || n.y + n.h > h - d); };

  const ink = (e: El, id: string, l: Layer, X: number, Y: number) => {
    const { older, lines } = e.props["data-ink"] as { older: { svg: string } | null; lines: (string | number)[][] }, { w, h } = e.box!;
    const p = older ? art({ x: 0, y: 0, w, h, svg: older.svg }) : null;
    add(l, `${id}i`, { k: "ink", x: X - l.x, y: Y - l.y, w, h, ...(p ? { src: p.src } : {}), l: lines });
  };
  /** The ring and colours a button has while the remote is on it. */
  const look = (e: El): Look => {
    const out: Look = {}, [ex, ey] = spots.get(e) ?? [0, 0];
    const see = (k: El, x: number, y: number) => {
      const d = focusLook(k, e);
      const width = len(d["outline-width"], 0, null) ?? 0, z = parseFloat(k.style["font-size"]);
      if (width && k.box && !out.ring) { const o = len(d["outline-offset"], z, null) ?? 0, r = radii(k.style, k.box.w, k.box.h)[0]; out.ring = [x - o - width, y - o - width, k.box.w + 2 * (o + width), k.box.h + 2 * (o + width), r ? r + o + width : 4, width, hex(rgba(d["outline-color"], d.color ?? k.style.color))].map((v) => (typeof v === "number" ? n1(v) : v)) as Look["ring"]; }
      if (d["background-color"] && k === e) out.bg = hex(rgba(d["background-color"], k.style.color));
      if (d.color && k === e) out.ink = hex(rgba(d.color));
      for (const c of k.children) if (c.box) { const [cx, cy] = spots.get(c) ?? [ex, ey]; see(c, cx - ex, cy - ey); }
    };
    see(e, 0, 0);
    return out;
  };

  const all: Layer = { ids: [], x: 0, y: 0, w: root.box!.w, h: root.box!.h, over: false };
  go(root, all, 0, 0);
  nodes.top = { k: "g", x: 0, y: 0, w: root.box!.w, h: root.box!.h, kids: all.ids, clip: 1 };
  return { nodes, made };
}

const picture = (src: string, w: number, h: number, r: number, fit?: string): Art => (fit === "contain" || fit === "cover" ? { ...decor({ "font-size": "16px", "background-image": `url("${src}")`, "background-size": fit, "background-position": "50% 50%", "background-repeat": "no-repeat", "border-radius": `${r}px` }, w, h)! } : photo(src, w, h, r));

/** Something that is only to be looked at, as one picture, however much is in it. */
function bake(root: El): Art {
  let svg = "", n = 0;
  const go = (e: El, x: number, y: number) => {
    if (!e.box || e.style.visibility === "hidden") return;
    const { w, h } = e.box, d = decor(e.style, w, h), o = parseFloat(e.style.opacity ?? "1");
    if (o < 1) svg += `<g opacity="${o}">`;
    if (d) svg += nested(d, x, y, `b${n++}`);
    if (e.tag === "img") svg += nested(photo(String(e.props.src), w, h), x, y, `b${n++}`); else if (e.tag === "svg") svg += nested(drawing(e, w, h), x, y, `b${n++}`);
    for (const k of e.children) if (k.box) go(k, x + k.box.x, y + k.box.y);
    for (const p of e.box.parts) svg += words(p.t, p.style, x + p.x, y + p.y);
    if (o < 1) svg += "</g>";
  };
  go(root, 0, 0);
  return { x: 0, y: 0, w: root.box!.w, h: root.box!.h, svg };
}
