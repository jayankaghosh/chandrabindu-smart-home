// The one file that describes the films and series on the drive: Theatre/Library/library.json (README, "Adding films
// and shows"). Every path in it starts from the top of the drive: "Theatre/...". The TV apps read it too (library.ts, DriveLibrary.kt).
import fs from "node:fs";
import path from "node:path";
import { checkAbout } from "./driveAbout.ts";
import { kindOf, THEATRE } from "./drivePaths.ts";

export const LIBRARY_FILE = "Theatre/Library/library.json";
/** The TVs read no more than this. */
export const LIBRARY_MAX_BYTES = 16 * 1024 * 1024;

/** `id` is a film's path or a series' folder; `episodes` are a series' paths. */
export interface LibraryItem { id: string; title: string; year: number | null; genres: string[]; keywords: string[]; episodes: string[]; /** Its age rating, and what earned it (confirmations.ts). */ rating?: string; warnings?: string[] }

const str = (x: unknown): string => (typeof x === "string" ? x.trim() : "");
const list = (x: unknown): any[] => (Array.isArray(x) ? x : []);
const words = (x: unknown): string[] => list(x).map(str).filter(Boolean);
const episodesOf = (s: any): any[] => list(s?.seasons).flatMap((n) => list(n?.episodes));

export function parseLibrary(text: string): LibraryItem[] {
  let o: any;
  try { o = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { return []; }
  const item = (x: any, id: string): LibraryItem[] => {
    const title = str(x?.title);
    if (!id || !title) return [];
    return [{
      id, title, year: Number.isInteger(x.year) ? x.year : null, genres: words(x.genres), keywords: words(x.keywords),
      episodes: episodesOf(x).map((e) => str(e?.file)).filter(Boolean),
      ...(str(x.rating) && { rating: str(x.rating) }), ...(words(x.warnings).length && { warnings: words(x.warnings) }),
    }];
  };
  return [...list(o?.films).flatMap((f) => item(f, str(f?.file))), ...list(o?.series).flatMap((s) => item(s, str(s?.folder)))];
}

export function readLibrary(root: string): LibraryItem[] {
  try { return parseLibrary(fs.readFileSync(path.join(root, LIBRARY_FILE), "utf8")); } catch { return []; }
}

/** The narrow groups ("Eerie vibes"), in the library's own order. Each person sees the ones that suit them (driveTaste.ts). */
export function narrowGroups(root: string): string[] {
  try { return words(JSON.parse(fs.readFileSync(path.join(root, LIBRARY_FILE), "utf8").replace(/^\uFEFF/, "")).rows); } catch { return []; }
}

/** What is wrong with the library, in plain words; empty when all is well. People's own folders are left out. */
export function checkLibrary(root: string): string[] {
  let text: string;
  let o: any;
  try {
    text = fs.readFileSync(path.join(root, LIBRARY_FILE), "utf8");
    o = JSON.parse(text);
  } catch (e) {
    return [`${LIBRARY_FILE} can't be read: ${(e as Error).message}`];
  }
  const said: string[] = [];
  const listed = new Set<string>();
  const exists = (rel: string) => { if (!fs.existsSync(path.join(root, rel))) said.push(`Missing file: ${rel}`); };
  if (Buffer.byteLength(text) > LIBRARY_MAX_BYTES) said.push(`${LIBRARY_FILE} is over ${LIBRARY_MAX_BYTES} bytes: the TVs can't read all of it`);
  const needs = (x: any, name: string, keys: string[]) => {
    for (const k of keys) if (Array.isArray(x?.[k]) ? !x[k].length : !x?.[k]) said.push(`${name} has no ${k}`);
  };
  const about = (x: any, name: string) => {
    needs(x, name, ["title", "year", "description", "genres", "keywords", "poster", "backdrop", "rating"]);
    for (const p of [x?.poster, x?.backdrop]) if (str(p)) exists(p);
    said.push(...checkAbout(root, x, name));
  };
  const video = (rel: string) => {
    if (listed.has(rel)) said.push(`Listed twice: ${rel}`);
    listed.add(rel);
    exists(rel);
  };
  for (const f of list(o.films)) {
    about(f, str(f?.file) || "A film without a file");
    if (str(f?.file)) video(f.file);
  }
  for (const s of list(o.series)) {
    about(s, str(s?.folder) || "A series without a folder");
    for (const e of episodesOf(s)) {
      needs(e, str(e?.file) || `An episode of ${s?.title}`, ["file", "episode", "title", "description"]);
      if (e?.nextAt !== undefined && !(Number.isInteger(e.nextAt) && e.nextAt > 0)) said.push(`${str(e?.file)}: nextAt must be whole seconds`);
      if (str(e?.file)) video(e.file);
    }
  }
  const used = new Set([...list(o.films), ...list(o.series)].flatMap((x) => words(x?.genres)));
  for (const r of words(o.rows)) if (!used.has(r)) said.push(`Nothing is in the row "${r}"`);
  const walk = (rel: string) => {
    for (const d of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      if (d.name.startsWith(".")) continue;
      const p = `${rel}/${d.name}`;
      if (d.isDirectory()) walk(p);
      else if (kindOf(d.name, false) === "video" && !listed.has(p)) said.push(`Not in the library: ${p}`);
    }
  };
  walk(THEATRE);
  return said;
}
