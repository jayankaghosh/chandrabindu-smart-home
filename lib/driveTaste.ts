// What each person likes on the drive, and what that suggests. What the drive already has is ranked here by shared genres
// and keywords; only things it doesn't have need the AI, asked in one short question at most once a day.
// Kept in data/driveTaste/<username>.json.
import fs from "node:fs";
import path from "node:path";
import type { LibraryItem } from "./driveLibrary.ts";
import type { Places } from "./drivePlaces.ts";

export type Rating = 1 | -1;
/** By film or episode path, series folder, or "wanted:Title (Year)" for one that isn't on the drive. */
export type Ratings = Record<string, Rating>;
export interface Pick { title: string; year: number | null; kind: "film" | "series"; why: string }
interface Stored { ratings: Ratings; picks: Pick[]; /** The ratings the picks came from. */ from: string; askedAt: number }

const DAY = 86_400_000;
const MIN_RATINGS = 3;
const MAX_RATINGS = 2000;
const WANTED = "wanted:";
const PICKS = 10;
const GROUPS = 15;

const fileFor = (user: string) =>
  path.join(process.cwd(), "data", "driveTaste", `${user.toLowerCase().replace(/[^a-z0-9._-]/g, "_").slice(0, 64) || "user"}.json`);

function load(user: string): Stored {
  let d: any = null;
  try { d = JSON.parse(fs.readFileSync(fileFor(user), "utf8")); } catch { /* none yet */ }
  const kept = Object.entries(d?.ratings ?? {}).filter(([, v]) => v === 1 || v === -1);
  return { ratings: Object.fromEntries(kept) as Ratings, picks: parsePicks(d), from: String(d?.from ?? ""), askedAt: Number(d?.askedAt) || 0 };
}

function save(user: string, d: Stored): void {
  const file = fileFor(user);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(d, null, 2));
  fs.renameSync(`${file}.tmp`, file);
}

export const ratingsOf = (user: string): Ratings => load(user).ratings;

/** 0 takes a rating back. The latest goes last. */
export function rate(user: string, id: string, value: Rating | 0): Ratings {
  const d = load(user);
  const rest = Object.entries(d.ratings).filter(([k]) => k !== id);
  d.ratings = Object.fromEntries((value ? [...rest, [id, value]] : rest).slice(-MAX_RATINGS)) as Ratings;
  save(user, d);
  return d.ratings;
}

/** A film's or series' rating. Without its own, a series takes the side most of its rated episodes are on. */
function verdict(item: LibraryItem, ratings: Ratings): number {
  return ratings[item.id] ?? Math.sign(item.episodes.reduce((n, e) => n + (ratings[e] ?? 0), 0));
}

/** Ids of unrated films and series on the drive, best match first. A shared keyword says more than a shared genre. */
export function suggest(library: LibraryItem[], ratings: Ratings, limit = 20): string[] {
  const tags = (i: LibraryItem): [string, number][] => [
    ...i.genres.map((g): [string, number] => [`g:${g.toLowerCase()}`, 1]),
    ...i.keywords.map((k): [string, number] => [`k:${k.toLowerCase()}`, 3]),
  ];
  const taste = new Map<string, number>();
  for (const i of library) for (const [t, w] of tags(i)) taste.set(t, (taste.get(t) ?? 0) + w * verdict(i, ratings));
  return library
    .filter((i) => !ratings[i.id] && !i.episodes.some((e) => ratings[e]))
    .map((i) => ({ id: i.id, score: tags(i).reduce((n, [t]) => n + (taste.get(t) ?? 0), 0) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.id);
}

/** What watching something says: 2 when it is being watched now, 1 when that was over a month ago or it was seen to the end. */
function watched(item: LibraryItem, places: Places, now: number): number {
  const [pos, dur, at = 0] = (places.series[item.id] ?? places.films[item.id] ?? "").split(":", 3).map(Number);
  // A length of 0 was taken out of Continue watching. Under 30 seconds was only a look.
  if (!dur || (pos < 30_000 && !item.episodes.length)) return 0;
  const over = !item.episodes.length && pos >= dur * 0.95;
  return !over && now - at < 30 * DAY ? 2 : 1;
}

/**
 * The narrow groups to show this person, best first: a like or dislike weighs most, then what they are watching, then what
 * their likes suggest. A big group needs more to win. One they mostly dislike is left out, and the library's order fills the rest.
 */
export function groupsFor(library: LibraryItem[], groups: string[], ratings: Ratings, places: Places, now = Date.now(), limit = GROUPS): string[] {
  const like = new Set(suggest(library, ratings));
  const says = library.map((i) => ({ in: new Set(i.genres.map((g) => g.toLowerCase())), weight: verdict(i, ratings) * 3 || watched(i, places, now) || (like.has(i.id) ? 0.5 : 0) }));
  return groups
    .map((name) => {
      const own = says.filter((s) => s.in.has(name.toLowerCase()));
      return { name, score: own.reduce((n, s) => n + s.weight, 0) / Math.sqrt(own.length || 1) };
    })
    .filter((g) => g.score >= 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((g) => g.name);
}

const named = (x: { title: string; year: number | null }) => (x.year ? `${x.title} (${x.year})` : x.title);

/** The whole question: titles only, so it stays at a few hundred tokens. */
export function question(library: LibraryItem[], ratings: Ratings): { role: "system" | "user"; content: string }[] {
  const wanted = (v: Rating) => Object.keys(ratings).filter((k) => k.startsWith(WANTED) && ratings[k] === v).map((k) => k.slice(WANTED.length));
  const side = (v: Rating) => [...library.filter((i) => verdict(i, ratings) === v).map(named), ...wanted(v)].slice(-30).join("; ") || "none";
  const have = library.filter((i) => !verdict(i, ratings)).map((i) => i.title).slice(-100).join("; ") || "none";
  return [
    {
      role: "system",
      content: `Suggest ${PICKS} real films or TV series this person would enjoy, going by their taste. Never one they name. ` +
        'Answer with JSON only: {"picks":[{"title":"","year":2000,"kind":"film|series","why":"at most 12 words, no spoilers"}]}',
    },
    { role: "user", content: `Liked: ${side(1)}\nDisliked: ${side(-1)}\nAlready have: ${have}` },
  ];
}

const same = (s: string) => s.toLowerCase().replace(/^(the|a|an)\s+/, "").replace(/[^\p{L}\p{N}]+/gu, "");

export function parsePicks(o: any): Pick[] {
  const seen = new Set<string>();
  return (Array.isArray(o?.picks) ? o.picks : []).flatMap((p: any): Pick[] => {
    const title = typeof p?.title === "string" ? p.title.trim().slice(0, 100) : "";
    if (!title || seen.has(same(title))) return [];
    seen.add(same(title));
    const year = Number(p.year);
    return [{
      title, year: Number.isInteger(year) && year > 1880 && year < 2200 ? year : null, kind: p.kind === "series" ? "series" : "film",
      why: typeof p.why === "string" ? p.why.trim().slice(0, 140) : "",
    }];
  }).slice(0, PICKS);
}

/** Picks still worth showing: not on the drive by now, and not turned down. */
export function fresh(picks: Pick[], library: LibraryItem[], ratings: Ratings): Pick[] {
  const have = new Set(library.map((i) => same(i.title)));
  return picks.filter((p) => !have.has(same(p.title)) && ratings[WANTED + named(p)] !== -1);
}

export const wanted = (user: string, library: LibraryItem[]): Pick[] => {
  const d = load(user);
  return fresh(d.picks, library, d.ratings);
};

const stamp = (r: Ratings) => JSON.stringify(Object.entries(r).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Worth asking again: enough ratings, something liked, changed since the last answer, and a day since the last try. */
export function due(user: string, now = Date.now()): boolean {
  const { ratings, from, askedAt } = load(user);
  const all = Object.values(ratings);
  return all.length >= MIN_RATINGS && all.includes(1) && stamp(ratings) !== from && now - askedAt >= DAY;
}

const running = new Map<string, Promise<void>>();

/** Asks once for everyone waiting. A failed try keeps the last answer, and counts as the day's try. */
export function refresh(user: string, library: LibraryItem[], ask: (q: ReturnType<typeof question>) => Promise<string>, now = Date.now()): Promise<void> {
  const key = user.toLowerCase();
  const on = running.get(key);
  if (on) return on;
  const { ratings } = load(user);
  const job = (async () => {
    let picks: Pick[] = [];
    try {
      const raw = await ask(question(library, ratings));
      picks = parsePicks(JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)));
    } catch (e) {
      console.error("[drive] suggestions failed:", (e as Error).message);
    }
    // Read again: something may have been rated meanwhile.
    const d = load(user);
    save(user, { ...d, askedAt: now, ...(picks.length ? { picks, from: stamp(ratings) } : {}) });
  })().finally(() => running.delete(key));
  running.set(key, job);
  return job;
}
