// What the players' About shows. Each film and series has one small file, Theatre/Library/about/<name>.json, named by `about`
// in library.json and read only when someone opens About. A person's photo is kept once, in Theatre/Library/people, whatever they are in.
import fs from "node:fs";
import path from "node:path";
import { LIBRARY_FILE } from "./driveLibrary.ts";

export const TRIVIA_MOST = 10;
export interface Person { name: string; character?: string; /** On the drive. */ photo?: string }
export interface About { title: string; year: number | null; directors: string[]; description: string; cast: Person[]; trivia: string[] }

const str = (x: unknown): string => (typeof x === "string" ? x.trim() : "");
const list = (x: unknown): any[] => (Array.isArray(x) ? x : []);
const words = (x: unknown): string[] => list(x).map(str).filter(Boolean);
const people = (x: unknown): Person[] =>
  list(x).flatMap((p) => (str(p?.name) ? [{ name: str(p.name), ...(str(p.character) && { character: str(p.character) }), ...(str(p.photo) && { photo: str(p.photo) }) }] : []));
const read = (root: string, rel: string): any => JSON.parse(fs.readFileSync(path.join(root, rel), "utf8").replace(/^\uFEFF/, ""));

/** The title's own file; null without one, or when it can't be read. */
function own(root: string, x: any): any {
  if (!/^Theatre\/Library\/about\/[^/\\]+\.json$/.test(str(x?.about))) return null;
  try { return read(root, str(x.about)); } catch { return null; }
}
/** "2x5" as a number that sorts. */
const order = (key: string) => { const [s, e] = key.split("x").map(Number); return s * 10_000 + e; };

/** What there is to say about the film or episode at `video`; null for one the library doesn't list. */
export function aboutVideo(root: string, video: string): About | null {
  let lib: any;
  try { lib = read(root, LIBRARY_FILE); } catch { return null; }
  const say = (x: any, o: any, e?: any, mine?: any, key = ""): About => ({
    title: str(x.title),
    year: [mine?.year, o?.year, x.year].find(Number.isInteger) ?? null,
    directors: words(mine?.directors).length ? words(mine.directors) : words(o?.directors),
    description: e ? str(mine?.description) || str(e.description) : str(o?.description) || str(x.description),
    // Someone who comes in later in a show would give it away.
    cast: people([...list(o?.cast).filter((p) => !e || !str(p?.from) || order(str(p.from)) <= order(key)), ...list(mine?.cast)]),
    trivia: [...words(mine?.trivia), ...words(o?.trivia)].slice(0, TRIVIA_MOST),
  });
  const film = list(lib?.films).find((f) => f?.file === video);
  if (film) return say(film, own(root, film));
  for (const s of list(lib?.series)) for (const n of list(s?.seasons)) for (const e of list(n?.episodes)) {
    if (e?.file !== video) continue;
    const o = own(root, s), key = `${n.season}x${e.episode}`;
    return say(s, o, e, o?.episodes?.[key], key);
  }
  return null;
}

/** What About is missing for a film or series of the library, in plain words. An empty cast or directors says there are none. */
export function checkAbout(root: string, x: any, name: string): string[] {
  if (!str(x?.about)) return [`${name} has no about`];
  const o = own(root, x);
  if (!o) return [`${name}: ${str(x.about)} can't be read`];
  const said = ["directors", "description", "cast", "trivia"].filter((k) => !o[k] || (k === "trivia" && !o[k].length)).map((k) => `${name}'s about has no ${k}`);
  for (const n of list(x.seasons)) for (const e of list(n?.episodes)) if (!str(o.episodes?.[`${n.season}x${e.episode}`]?.description)) said.push(`${name}'s about has nothing on ${n.season}x${e.episode}`);
  const photos = new Set([o, ...Object.values(o.episodes ?? {})].flatMap((p: any) => people(p?.cast)).flatMap((p) => p.photo ?? []));
  for (const p of photos) if (!fs.existsSync(path.join(root, p))) said.push(`Missing file: ${p}`);
  return said;
}
