// Letters without a browser: how wide a word is, and its outline where it has to be a picture. Reads the same font files the
// TVs draw with (public/games/fonts/tv, made by scripts/tv-screens/fonts.py).
import fs from "node:fs";
import path from "node:path";
import { parse, type Font } from "opentype.js";
import { splitTop, type Style } from "./css";

const DIR = path.join(process.cwd(), "public/games/fonts/tv");
let index: Record<string, Record<string, string>> | null = null;
const fonts = new Map<string, Face>();

export class Face {
  readonly file: string;
  readonly font: Font;
  /** Above and below the line the letters stand on, for a size of 1. */
  readonly up: number;
  readonly down: number;
  private widths = new Map<string, number>();
  constructor(file: string) {
    const b = fs.readFileSync(path.join(DIR, `${file}.ttf`));
    this.file = file;
    this.font = parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    this.up = this.font.tables.hhea.ascender / this.font.unitsPerEm;
    this.down = -this.font.tables.hhea.descender / this.font.unitsPerEm;
  }
  /** For a size of 1. */
  width(t: string): number {
    let w = this.widths.get(t);
    if (w === undefined) {
      w = 0;
      // A TV draws what isn't in the font, such as a face or a heart, with its own letters, about this wide.
      for (const part of t.split(/(\p{Extended_Pictographic}\uFE0F?)/u)) w += /^\p{Extended_Pictographic}/u.test(part) ? 1.25 : part ? this.font.getAdvanceWidth(part, 1000) / 1000 : 0;
      if (this.widths.size > 20_000) this.widths.clear();
      this.widths.set(t, w);
    }
    return w;
  }
}

/** The file for what css asks: the family's nearest weight. */
export function face(style: Style): Face {
  index ??= JSON.parse(fs.readFileSync(path.join(DIR, "tv.json"), "utf8")) as Record<string, Record<string, string>>;
  const all = index!, family = splitTop(style["font-family"], ",").map((f) => f.replace(/["']/g, "")).find((f) => all[f]) ?? "Nunito", want = +style["font-weight"];
  const file = Object.entries(all[family]).sort((a, b) => Math.abs(+a[0] - want) - Math.abs(+b[0] - want) || +b[0] - +a[0])[0][1];
  let f = fonts.get(file);
  if (!f) fonts.set(file, (f = new Face(file)));
  return f;
}

export function wide(t: string, style: Style): number {
  const size = parseFloat(style["font-size"]), gap = parseFloat(style["letter-spacing"] ?? "0") || 0;
  return face(style).width(t) * size + gap * t.length;
}
export const cased = (t: string, how: string | undefined) => (how === "uppercase" ? t.toUpperCase() : how === "capitalize" ? t.replace(/(^|\s)(\S)/g, (_, a, b) => a + b.toUpperCase()) : t);
/** The outline of a word standing at x, y. */
export const outline = (t: string, style: Style, x: number, y: number) => {
  const gap = parseFloat(style["letter-spacing"] ?? "0") || 0, size = parseFloat(style["font-size"]);
  return face(style).font.getPath(t, x, y, size, { letterSpacing: gap / size }).toPathData(2);
};
