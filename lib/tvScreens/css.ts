// The styles of the Game Nights pages, worked out without a browser: which rules a thing matches, and what each comes to.
// Only what those pages use is here. The rules themselves arrive as data: scripts/tv-screens/build.mjs reads the css files.
import type { El } from "./tree";

export type Decl = [prop: string, value: string, important?: 1];
export interface Sheet { rules: [selector: string, decls: Decl[]][]; frames: Record<string, [at: number, decls: Decl[]][]> }
export type Style = Record<string, string>;

type Test = (e: El, on: El | null) => boolean;
interface Compound { tests: Test[]; how: string }
interface Rule { parts: Compound[]; weight: number; decls: Decl[]; pseudo: string; focus: boolean }

/** What the web app's own base styles (Tailwind's) and a browser do for every page. */
const BASE: Sheet = {
  frames: {},
  rules: [
    ["div, p, h1, h2, form, section, main", [["display", "block"]]],
    ["img, svg, canvas", [["display", "block"], ["vertical-align", "middle"]]],
    ["img", [["max-width", "100%"]]],
    ["button", [["display", "inline-block"], ["text-align", "center"]]],
    ["b, strong", [["font-weight", "bolder"]]],
    ["small", [["font-size", "80%"]]],
    [".sr-only, link, script, style", [["display", "none"]]],
  ],
};
const INHERITED = ["color", "font-family", "font-size", "font-weight", "line-height", "letter-spacing", "text-align", "text-transform", "text-wrap", "text-shadow", "white-space", "overflow-wrap", "visibility", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-opacity", "stroke-dasharray", "text-anchor", "-webkit-text-stroke", "paint-order"];
const FIRST: Style = { color: "#000", "font-family": "Nunito", "font-size": "16px", "font-weight": "400", "line-height": "1.5", "text-align": "left", "white-space": "normal", visibility: "visible" };

const rules: Rule[] = [];
const keyframes: Record<string, [number, Decl[]][]> = {};
export const framesOf = (name: string) => keyframes[name];

export function addSheet(s: Sheet): void {
  for (const [selector, decls] of s.rules) for (const one of splitTop(selector, ",")) {
    const r = parseSelector(one);
    if (r) rules.push({ ...r, decls, focus: /:focus/.test(one) });
  }
  Object.assign(keyframes, s.frames);
}

/** Splits at `by`, but not inside brackets or quotes. */
export function splitTop(s: string, by: string): string[] {
  const out: string[] = [];
  let deep = 0, quote = "", from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) { if (c === quote) quote = ""; } else if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") deep++;
    else if (c === ")" || c === "]") deep--;
    else if (!deep && (by === " " ? /\s/.test(c) : c === by)) { out.push(s.slice(from, i)); from = i + 1; }
  }
  out.push(s.slice(from));
  return out.map((x) => x.trim()).filter(Boolean);
}

const sibs = (e: El) => (e.parent?.kids.filter((k) => "tag" in k) ?? []) as El[];
function nth(arg: string): (n: number) => boolean {
  const m = /^(-?\d*)n\s*(?:([+-])\s*(\d+))?$/.exec(arg.trim());
  if (!m) return (n) => n === +arg;
  const a = m[1] === "" ? 1 : m[1] === "-" ? -1 : +m[1], b = m[3] ? +(m[2] + m[3]) : 0;
  return (n) => (a ? (n - b) % a === 0 && (n - b) / a >= 0 : n === b);
}
function parseSelector(s: string): Omit<Rule, "decls" | "focus"> | null {
  const parts: Compound[] = [];
  let weight = 0, pseudo = "", how = "", tests: Test[] = [], i = 0;
  const close = () => { if (tests.length) parts.push({ tests, how }); tests = []; };
  while (i < s.length) {
    const rest = s.slice(i);
    let m: RegExpExecArray | null;
    if ((m = /^\s*([>~+])\s*|^\s+/.exec(rest))) { close(); how = m[1] ?? " "; }
    else if ((m = /^::(before|after)/.exec(rest))) { pseudo = m[1]; weight++; }
    else if (/^::/.test(rest)) return null;
    else if ((m = /^\*/.exec(rest))) tests.push(() => true);
    else if ((m = /^\.([\w-]+)/.exec(rest))) { const c = m[1]; tests.push((e) => e.classes.has(c)); weight += 100; }
    else if ((m = /^\[([\w-]+)(?:="?([^"\]]*)"?)?\]/.exec(rest))) {
      const [, a, v] = m;
      tests.push((e) => { const x = e.props[a]; return v === undefined ? x !== undefined && x !== false && x !== null : String(x) === v; });
      weight += 100;
    } else if ((m = /^:([\w-]+)(?:\(((?:[^()]|\([^)]*\))*)\))?/.exec(rest))) {
      const [, name, arg] = m;
      weight += 100;
      if (name === "not") { const inner = parseSelector(arg); if (inner) tests.push((e, on) => !inner.parts[0].tests.every((t) => t(e, on))); }
      else if (name === "nth-child") { const f = nth(arg); tests.push((e) => f(sibs(e).indexOf(e) + 1)); }
      else if (name === "nth-last-child") { const f = nth(arg); tests.push((e) => { const l = sibs(e); return f(l.length - l.indexOf(e)); }); }
      else if (name === "first-child") tests.push((e) => sibs(e)[0] === e);
      else if (name === "last-child") tests.push((e) => sibs(e).at(-1) === e);
      else if (name === "disabled") tests.push((e) => !!e.props.disabled);
      else if (name === "focus" || name === "focus-visible") tests.push((e, on) => e === on);
      else return null;
    } else if ((m = /^[a-z][\w-]*/i.exec(rest))) { const t = m[0]; tests.push((e) => e.tag === t); weight++; }
    else return null;
    i += m![0].length;
  }
  close();
  return parts.length ? { parts, weight, pseudo } : null;
}
function matches(r: Rule, e: El, on: El | null, at = r.parts.length - 1): boolean {
  const c = r.parts[at];
  if (!c.tests.every((t) => t(e, on))) return false;
  if (!at) return true;
  if (c.how === ">") return !!e.parent && matches(r, e.parent, on, at - 1);
  if (c.how === "~" || c.how === "+") {
    const l = sibs(e), i = l.indexOf(e);
    return l.slice(c.how === "+" ? Math.max(0, i - 1) : 0, i).some((x) => matches(r, x, on, at - 1));
  }
  for (let p = e.parent; p; p = p.parent) if (matches(r, p, on, at - 1)) return true;
  return false;
}

/** React's style object, as css. */
const DRAWN = new Set(["fill", "stroke", "strokeWidth", "strokeLinecap", "strokeLinejoin", "strokeOpacity", "strokeDasharray", "strokeDashoffset", "fillOpacity", "color", "fontSize", "fontFamily", "fontWeight", "opacity", "textAnchor", "letterSpacing", "paintOrder"]);
const PLAIN = new Set(["opacity", "flex", "flex-grow", "flex-shrink", "font-weight", "line-height", "z-index", "order", "fill-opacity", "stroke-opacity", "stroke-width", "stroke-dashoffset", "zoom", "aspect-ratio"]);
const dashed: Record<string, string> = {};
const kebab = (k: string) => (dashed[k] ??= k.startsWith("--") ? k : k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()));
export function inline(style: Record<string, unknown> | undefined): Decl[] {
  const out: Decl[] = [];
  for (const k in style) {
    const v = style[k];
    if (v === undefined || v === null || v === false || v === "") continue;
    const p = kebab(k);
    out.push([p, typeof v === "number" && v !== 0 && !p.startsWith("--") && !PLAIN.has(p) ? `${v}px` : String(v)]);
  }
  return out;
}

const SIDES = ["top", "right", "bottom", "left"];
const four = (v: string) => { const [a, b = a, c = a, d = b] = splitTop(v, " "); return [a, b, c, d]; };
export const isColour = (t: string) => /^(#|rgb|hsl|transparent$|currentcolor$|white$|black$)/i.test(t);
/** One written line of css, as the single properties it sets. */
function expand(p: string, v: string, set: (p: string, v: string) => void): void {
  switch (p) {
    case "margin": case "padding": four(v).forEach((x, i) => set(`${p}-${SIDES[i]}`, x)); return;
    case "inset": four(v).forEach((x, i) => set(SIDES[i], x)); return;
    case "border-width": case "border-style": case "border-color": { const what = p.slice(7); four(v).forEach((x, i) => set(`border-${SIDES[i]}-${what}`, x)); return; }
    case "border": case "border-top": case "border-right": case "border-bottom": case "border-left": {
      const t = splitTop(v, " "), none = v === "0" || v === "none", width = none ? "0" : t.find((x) => /^[\d.]/.test(x)) ?? "3px", style = t.find((x) => /^(solid|dashed|dotted|none)$/.test(x)) ?? "none", colour = t.find(isColour) ?? "currentcolor";
      for (const s of p === "border" ? SIDES : [p.slice(7)]) { set(`border-${s}-width`, style === "none" ? "0" : width); set(`border-${s}-style`, style); set(`border-${s}-color`, colour); }
      return;
    }
    case "outline": {
      const t = splitTop(v, " ");
      if (v === "none" || v === "0") return set("outline-width", "0");
      set("outline-width", t.find((x) => /^[\d.]/.test(x)) ?? "3px"); set("outline-color", t.find(isColour) ?? "currentcolor");
      return;
    }
    case "gap": { const [a, b = a] = splitTop(v, " "); set("row-gap", a); set("column-gap", b); return; }
    case "flex": {
      const t = splitTop(v, " ");
      if (v === "none") { set("flex-grow", "0"); set("flex-shrink", "0"); set("flex-basis", "auto"); } else if (v === "auto") { set("flex-grow", "1"); set("flex-shrink", "1"); set("flex-basis", "auto"); } else {
        const n = t.filter((x) => /^[\d.]+$/.test(x)), basis = t.find((x) => !/^[\d.]+$/.test(x));
        set("flex-grow", n[0] ?? "1"); set("flex-shrink", n[1] ?? "1"); set("flex-basis", basis ?? "0px");
      }
      return;
    }
    case "font": {
      const m = /^(?:(\d+)\s+)?(\S+?)(?:\/(\S+))?\s+(.+)$/.exec(v.replace(/(min|max|calc)\(([^)]*)\)/g, (x) => x.replace(/\s+/g, "")));
      if (v === "inherit") { for (const x of ["family", "size", "weight"]) set(`font-${x}`, "inherit"); set("line-height", "inherit"); } else if (m) { set("font-weight", m[1] ?? "400"); set("font-size", m[2]); set("line-height", m[3] ?? "1.2"); set("font-family", m[4]); }
      return;
    }
    case "background": {
      const layers = splitTop(v, ","), last = splitTop(layers.at(-1)!, " "), colour = last.find(isColour);
      set("background-color", colour ?? "transparent");
      if (colour) layers[layers.length - 1] = last.filter((x) => x !== colour).join(" ");
      set("background-image", layers.filter(Boolean).join(", ") || "none"); set("background-size", ""); set("background-position", ""); set("background-repeat", "");
      return;
    }
    case "grid-template": { const [rows, cols] = v.split("/"); set("grid-template-rows", rows.trim()); if (cols) set("grid-template-columns", cols.trim()); return; }
    case "place-items": { const [a, b = a] = splitTop(v, " "); set("align-items", a); set("justify-items", b); return; }
    case "overflow": set("overflow-x", v); set("overflow-y", v); return;
    case "border-radius": set("border-radius", v); return;
    default: set(p, v);
  }
}

const usesVar = /var\(/;
export function fill(v: string, vars: Style, deep = 0): string {
  if (!usesVar.test(v) || deep > 12) return v;
  const at = v.indexOf("var(");
  let end = at + 4;
  for (let d = 1; d; end++) { if (v[end] === "(") d++; else if (v[end] === ")") d--; else if (end > v.length) return ""; }
  const [name, ...rest] = splitTop(v.slice(at + 4, end - 1), ","), got = vars[name] ?? rest.join(",");
  return fill(v.slice(0, at) + got + v.slice(end), vars, deep + 1);
}

/** Everything that applies to `e`, already worked out. `on`: as if this one had the focus. `pseudo`: its ::before or ::after. */
export function compute(e: El, parent: Style | null, on: El | null = null, pseudo = ""): Style {
  const hits: { d: Decl; w: number }[] = [];
  for (const r of rules) if (r.pseudo === pseudo && matches(r, e, on)) for (const d of r.decls) hits.push({ d, w: (d[2] ? 1e9 : 0) + r.weight });
  if (pseudo && !hits.length) return {};
  if (!pseudo) for (const k in e.props) if (DRAWN.has(k)) hits.push({ d: [kebab(k), String(e.props[k])], w: -1 });
  if (!pseudo) for (const d of inline(e.props.style as Record<string, unknown>)) hits.push({ d, w: 1e8 });
  // Sorting keeps the order of equals, so the later rule wins.
  hits.sort((a, b) => a.w - b.w);
  const from = parent ?? FIRST, out: Style = {};
  for (const k of INHERITED) if (from[k] !== undefined) out[k] = from[k];
  for (const k in from) if (k.startsWith("--")) out[k] = from[k];
  for (const { d } of hits) if (d[0].startsWith("--")) out[d[0]] = d[1];
  for (const { d } of hits) if (d[0].startsWith("--") && usesVar.test(out[d[0]])) out[d[0]] = fill(out[d[0]], out);
  for (const { d } of hits) if (!d[0].startsWith("--")) expand(d[0], fill(d[1], out).trim(), (p, v) => { out[p] = v === "inherit" ? from[p] ?? "" : v; });
  const size = parseFloat(from["font-size"]);
  out["font-size"] = `${len(out["font-size"], size, size) ?? size}px`;
  const w = out["font-weight"];
  if (w === "bolder") { const n = +from["font-weight"]; out["font-weight"] = n < 400 ? "400" : n < 600 ? "700" : "900"; } else if (w === "bold") out["font-weight"] = "700"; else if (w === "normal") out["font-weight"] = "400";
  for (const k of ["letter-spacing", "line-height"]) if (/em$|%$/.test(out[k] ?? "")) out[k] = `${len(out[k], +out["font-size"].slice(0, -2), +out["font-size"].slice(0, -2))}px`;
  return out;
}

/** What changes on `e` while the remote is on `on`: itself, or something it is in. */
export function focusLook(e: El, on: El): Style {
  const hits: { d: Decl; w: number }[] = [], out: Style = {};
  for (const r of rules) if (r.focus && !r.pseudo && matches(r, e, on)) for (const d of r.decls) hits.push({ d, w: (d[2] ? 1e9 : 0) + r.weight });
  hits.sort((a, b) => a.w - b.w);
  for (const { d } of hits) expand(d[0], fill(d[1], e.style).trim(), (p, v) => { out[p] = v; });
  return out;
}

/** A length in pixels, or null for auto and the like. `em`: this text's size. `whole`: what 100% is, or null when nobody knows. */
export function len(v: string | undefined, em: number, whole: number | null): number | null {
  if (v === undefined || v === "" || v === "auto" || v === "none" || v === "normal") return null;
  if (/^-?[\d.]+px$/.test(v)) return parseFloat(v);
  return sum({ s: v, i: 0 }, em, whole);
}
function sum(t: { s: string; i: number }, em: number, whole: number | null): number | null {
  let a = product(t, em, whole);
  for (;;) {
    const m = /^\s*([+-])\s+/.exec(t.s.slice(t.i));
    if (!m) return a;
    t.i += m[0].length;
    const b = product(t, em, whole);
    a = a === null || b === null ? null : m[1] === "+" ? a + b : a - b;
  }
}
function product(t: { s: string; i: number }, em: number, whole: number | null): number | null {
  let a = unit(t, em, whole);
  for (;;) {
    const m = /^\s*([*/])\s*/.exec(t.s.slice(t.i));
    if (!m) return a;
    t.i += m[0].length;
    const b = unit(t, em, whole);
    a = a === null || b === null ? null : m[1] === "*" ? a * b : a / b;
  }
}
function unit(t: { s: string; i: number }, em: number, whole: number | null): number | null {
  while (/\s/.test(t.s[t.i] ?? "")) t.i++;
  const rest = t.s.slice(t.i), f = /^(calc|min|max|clamp)?\(/.exec(rest);
  if (f) {
    t.i += f[0].length;
    const all: (number | null)[] = [];
    for (;;) {
      all.push(sum(t, em, whole));
      while (/\s/.test(t.s[t.i] ?? "")) t.i++;
      const c = t.s[t.i++];
      if (c !== ",") break;
    }
    if (all.some((x) => x === null)) return null;
    const n = all as number[];
    return f[1] === "min" ? Math.min(...n) : f[1] === "max" ? Math.max(...n) : f[1] === "clamp" ? Math.max(n[0], Math.min(n[1], n[2])) : n[0];
  }
  const m = /^(-?[\d.]+(?:e-?\d+)?)([a-z%]*)/i.exec(rest);
  if (!m) return null;
  t.i += m[0].length;
  const n = +m[1];
  switch (m[2]) {
    case "": case "px": return n;
    case "em": return n * em;
    case "rem": return n * 16;
    case "%": return whole === null ? null : (n / 100) * whole;
    case "vw": return n * 12.8;
    case "vh": case "dvh": return n * 7.2;
    default: return null;
  }
}

addSheet(BASE);
