// What a person must agree to before a film or series starts, in the web's Theatre and on both TVs. All of it is
// data/confirmations.json, read again each time something is about to play: a change there needs no restart and no new app
// (README, "Asking before a film starts"). Who agreed to what is kept in data/confirmed/<username>.json.
import fs from "node:fs";
import path from "node:path";
import type { LibraryItem } from "./driveLibrary.ts";

export interface Run { text: string; bold?: true; italic?: true; underline?: true; color?: string }
/** The message for every screen, web and TV alike: no app is ever handed HTML. */
export type Block =
  | { type: "text"; size: "large" | "normal" | "small"; align: "left" | "center"; bullet?: string; runs: Run[] }
  | { type: "image"; src: string; width: number; align: "left" | "center"; alt: string };
export interface Shown { id: string; title: string; blocks: Block[]; accept: string; deny: string }

/** Every list given has to match; an empty `when` is every film and series in the library. */
interface When { ratings?: string[]; titles?: string[]; genres?: string[]; keywords?: string[]; kinds?: ("film" | "series")[] }
interface Rule { id: string; when: When; title: string; html: string; accept: string; deny: string }

const DATA = () => path.join(process.cwd(), "data");
const FILE = () => path.join(DATA(), "confirmations.json");

const FIRST = {
  confirmations: [
    {
      id: "adult-18",
      when: { ratings: ["A", "18", "18+", "R18", "NC-17", "X", "TV-MA"] },
      title: "For adults only",
      html:
        '<p style="text-align:center"><img src="/confirmations/18.png" width="96" alt="18+"></p>' +
        "<p style='text-align:center'><b>{title}</b> is rated <b>{rating}</b> because of {warnings}.</p>" +
        "<p style='text-align:center'>Are you sure you are 18 or older? Only then will we continue.</p>",
      accept: "I am 18 or older",
      deny: "Go back",
    },
  ],
};

const LISTS = ["ratings", "titles", "genres", "keywords", "kinds"] as const;
const str = (x: unknown): string => (typeof x === "string" ? x.trim() : "");

/** The rules in the file, and what is wrong with it in plain words. A rule that isn't whole is left out. */
export function parseConfirmations(text: string): { rules: Rule[]; wrong: string[] } {
  let o: any;
  try { o = JSON.parse(text.replace(/^\uFEFF/, "")); } catch (e) { return { rules: [], wrong: [`It isn't valid JSON: ${(e as Error).message}`] }; }
  if (!Array.isArray(o?.confirmations)) return { rules: [], wrong: ['It has no "confirmations" list'] };
  const rules: Rule[] = [], wrong: string[] = [];
  o.confirmations.forEach((c: any, i: number) => {
    const id = str(c?.id), name = id || `Number ${i + 1}`;
    const bad: string[] = [];
    if (!/^[\w.-]{1,64}$/.test(id) || id === "__proto__") bad.push("needs an id of letters, digits and dashes");
    if (rules.some((r) => r.id === id)) bad.push("has the id of another one");
    for (const k of ["title", "html", "accept", "deny"]) if (!str(c?.[k])) bad.push(`has no ${k}`);
    const when = c?.when;
    if (!when || typeof when !== "object" || Array.isArray(when)) bad.push("has no when");
    // A misspelt condition would otherwise ask about everything.
    else for (const [k, v] of Object.entries(when)) if (!(LISTS as readonly string[]).includes(k) || !Array.isArray(v) || v.some((x) => typeof x !== "string")) bad.push(`has a when it can't use: ${k}`);
    if (bad.length) wrong.push(...bad.map((b) => `${name} ${b}`));
    else rules.push({ id, when, title: str(c.title), html: c.html, accept: str(c.accept), deny: str(c.deny) });
  });
  return { rules, wrong };
}

let good: Rule[] | null = null;

/** While the file is broken, what it last said still counts. */
function rules(): Rule[] {
  let text: string;
  try {
    text = fs.readFileSync(FILE(), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    text = JSON.stringify(FIRST, null, 2) + "\n";
    fs.mkdirSync(DATA(), { recursive: true });
    fs.writeFileSync(FILE(), text, { flag: "wx" });
  }
  const { rules: now, wrong } = parseConfirmations(text);
  if (!wrong.length) return (good = now);
  console.error(`[confirmations] data/confirmations.json: ${wrong.join("; ")}`);
  return good ?? (now.length ? now : parseConfirmations(JSON.stringify(FIRST)).rules);
}

const low = (s: string) => s.trim().toLowerCase();
const any = (wanted: string[] | undefined, has: string[]) => !wanted || wanted.some((w) => has.some((h) => low(h) === low(w)));

function applies({ when }: Rule, item: LibraryItem): boolean {
  return any(when.ratings, item.rating ? [item.rating] : []) && any(when.titles, [item.title, item.id]) && any(when.genres, item.genres) &&
    any(when.keywords, item.keywords) && any(when.kinds, [item.episodes.length ? "series" : "film"]);
}

// region The message

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", middot: "·", ndash: "–", hellip: "…", copy: "©" };
const plain = (s: string) =>
  s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|\w+);/gi, (all, e: string) => {
    if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? all;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
  });
const attr = (tag: string, name: string) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return plain(m?.[1] ?? m?.[2] ?? m?.[3] ?? "").trim();
};
const styleOf = (tag: string, name: string) => new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, "i").exec(attr(tag, "style"))?.[1].trim() ?? "";

/** A picture of the hub's own, by its path, or by its bare name one put in data/confirmations. Nothing from the internet: the TVs may have none. */
function pictureSrc(src: string): string | null {
  if (/^[\w-][\w.-]*\.(png|jpe?g|webp)$/i.test(src)) return `/api/confirmations/${src}`;
  return /^\/(?!\/)[\w./-]+$/.test(src) && !src.includes("..") ? src : null;
}

const BLOCK_TAGS = new Set(["p", "div", "h1", "h2", "h3", "h4", "ul", "ol", "li", "br", "hr"]);
const SILENT = /<(script|style|head|title)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;

/** A small part of HTML: headings, paragraphs, lists, bold, italic, underline, colours, centring and pictures. Any other tag is dropped and its text kept. */
export function toBlocks(html: string, fill: (text: string) => string = (t) => t): Block[] {
  const blocks: Block[] = [];
  type Open = { tag: string; bold?: true; italic?: true; underline?: true; color?: string; size?: "large" | "small"; align?: "left" | "center" };
  let open: Open[] = [], runs: Run[] = [], bullet: string | undefined;
  const lists: { n: number | null }[] = [];
  const last = <K extends keyof Open>(k: K): Open[K] | undefined => [...open].reverse().find((o) => o[k])?.[k];
  const align = () => last("align") ?? "left";
  const flush = () => {
    if (runs.length) { runs[0].text = runs[0].text.trimStart(); runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd(); }
    const kept = runs.filter((r) => r.text);
    if (kept.length) {
      blocks.push({ type: "text", size: last("size") ?? "normal", align: align(), ...(bullet ? { bullet } : {}), runs: kept });
      bullet = undefined;
    }
    runs = [];
  };
  for (const part of html.replace(/<!--[\s\S]*?-->/g, "").replace(SILENT, "").match(/<\/?[a-z][^>]*>|[^<]+|</gi) ?? []) {
    const m = /^<(\/?)([a-z][a-z0-9]*)/i.exec(part);
    if (!m) {
      let text = fill(plain(part.replace(/\s+/g, " ")));
      if (/\s$/.test(runs[runs.length - 1]?.text ?? " ")) text = text.replace(/^ /, "");
      if (text) runs.push({ text, ...(last("bold") && { bold: true }), ...(last("italic") && { italic: true }), ...(last("underline") && { underline: true }), ...(last("color") && { color: last("color") }) });
      continue;
    }
    const tag = m[2].toLowerCase();
    if (BLOCK_TAGS.has(tag)) flush();
    if (m[1]) {
      const at = open.map((o) => o.tag).lastIndexOf(tag);
      if (at >= 0) open = open.slice(0, at);
      if (tag === "ul" || tag === "ol") lists.pop();
      if (tag === "li") bullet = undefined;
      continue;
    }
    if (tag === "img") {
      flush();
      const src = pictureSrc(attr(part, "src"));
      if (src) blocks.push({ type: "image", src, width: Math.min(600, Math.max(16, parseInt(attr(part, "width"), 10) || 160)), align: align(), alt: attr(part, "alt") });
      continue;
    }
    if (tag === "br" || tag === "hr") continue;
    if (tag === "ul" || tag === "ol") lists.push({ n: tag === "ol" ? 0 : null });
    if (tag === "li") {
      const l = lists[lists.length - 1];
      bullet = l && l.n !== null ? `${++l.n}.` : "•";
    }
    const color = styleOf(part, "color"), to = styleOf(part, "text-align").toLowerCase();
    open.push({
      tag,
      ...(/^(b|strong|h[1-4])$/.test(tag) && { bold: true as const }), ...(/^(i|em)$/.test(tag) && { italic: true as const }), ...(tag === "u" && { underline: true as const }),
      ...(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) && { color }),
      ...(/^h[1-4]$/.test(tag) ? { size: "large" as const } : tag === "small" ? { size: "small" as const } : {}),
      ...((to === "center" || to === "left") && { align: to as "left" | "center" }),
    });
  }
  flush();
  return blocks;
}

const listed = (w: string[]) => (w.length > 1 ? `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]}` : w[0]);

/** {title}, {rating} and {warnings}, put in as text: a title with a "<" in it stays a title. */
function shown(r: Rule, item: LibraryItem): Shown {
  const words: Record<string, string> = { title: item.title, rating: item.rating ?? "", warnings: item.warnings?.length ? listed(item.warnings) : "its content" };
  const fill = (t: string) => t.replace(/\{(title|rating|warnings)\}/g, (_, k: string) => words[k]);
  return { id: r.id, title: fill(r.title), blocks: toBlocks(r.html, fill), accept: fill(r.accept), deny: fill(r.deny) };
}

// endregion

// region Who agreed

const fileFor = (user: string) => path.join(DATA(), "confirmed", `${user.toLowerCase().replace(/[^a-z0-9._-]/g, "_").slice(0, 64) || "user"}.json`);

/** By confirmation, then by film path or series folder: when they agreed. */
type Agreed = Record<string, Record<string, number>>;

function agreed(user: string): Agreed {
  try {
    const d = JSON.parse(fs.readFileSync(fileFor(user), "utf8"));
    return d && typeof d === "object" && !Array.isArray(d) ? d : {};
  } catch {
    return {};
  }
}

/** The film or series a video belongs to. Someone's own videos belong to none, and are never asked about. */
const itemOf = (library: LibraryItem[], video: string) => library.find((i) => i.id === video || i.episodes.includes(video));

/** What this person still has to agree to before this video starts, in the file's order. */
export function pending(user: string, library: LibraryItem[], video: string): Shown[] {
  const item = itemOf(library, video);
  if (!item) return [];
  const yes = agreed(user);
  return rules().filter((r) => applies(r, item) && !yes[r.id]?.[item.id]).map((r) => shown(r, item));
}

/** Kept for the film, or for the whole series. False when there was no such question. */
export function agree(user: string, library: LibraryItem[], video: string, id: string, now = Date.now()): boolean {
  const item = itemOf(library, video);
  if (!item || !rules().some((r) => r.id === id && applies(r, item))) return false;
  const all = agreed(user);
  all[id] = { ...all[id], [item.id]: now };
  const file = fileFor(user);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(all, null, 2));
  fs.renameSync(`${file}.tmp`, file);
  return true;
}

// endregion
