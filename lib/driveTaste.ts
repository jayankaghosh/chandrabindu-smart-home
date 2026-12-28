// What each person likes on the drive, and what that suggests. What the drive already has is ranked here by shared genres
// and keywords; only things it doesn't have need the AI, asked in one short question at most once a day.
// Kept in data/driveTaste/<username>.json.
import fs from "node:fs";
import path from "node:path";
import type { LibraryItem } from "./driveLibrary.ts";
import { SEEN, type Places } from "./drivePlaces.ts";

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
const BEST = 500;
const PER_SERIES = 2;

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

const NOWHERE: Places = { films: {}, series: {} };

/** What watching something says: 2 when it is being watched now, 1 when that was over a month ago or it was seen to the end. */
function watched(item: LibraryItem, places: Places, now: number): number {
  const [pos, dur, at = 0] = (places.series[item.id] ?? places.films[item.id] ?? "").split(":", 3).map(Number);
  // A length of 0 was taken out of Continue watching. Under 30 seconds was only a look.
  if (!dur || (pos < 30_000 && !item.episodes.length)) return places.films[SEEN + item.id] ? 1 : 0;
  const over = !item.episodes.length && pos >= dur * 0.95;
  return !over && now - at < 30 * DAY ? 2 : 1;
}

/** What this person said about a title: a like (3) or dislike (-3), else what watching it says. */
const points = (item: LibraryItem, ratings: Ratings, places: Places, now: number) => verdict(item, ratings) * 3 || watched(item, places, now);

/**
 * Everything like what this person likes and watches, best match first: titles are alike by the genres and keywords they
 * share. A keyword says more than a genre, and a rare one more than one that half the drive has.
 */
function matches(library: LibraryItem[], ratings: Ratings, places: Places, now: number): { item: LibraryItem; own: number }[] {
  const all = library.map((item) => ({
    item, own: points(item, ratings, places, now),
    tags: [...new Set([...item.genres.map((g) => `g:${g.toLowerCase()}`), ...item.keywords.map((k) => `k:${k.toLowerCase()}`)])],
  }));
  const taste = new Map<string, { sum: number; on: number }>();
  for (const { own, tags } of all) for (const t of tags) {
    const was = taste.get(t) ?? { sum: 0, on: 0 };
    taste.set(t, { sum: was.sum + own, on: was.on + 1 });
  }
  const says = (t: string, own: number) => {
    const { sum, on } = taste.get(t)!;
    // Its own points don't count: a title is no match for itself.
    return (sum - own) * (t.startsWith("k:") ? 3 : 1) * Math.log(library.length / on);
  };
  return all
    .map(({ item, own, tags }) => ({ item, own, score: tags.reduce((n, t) => n + says(t, own), 0) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
}

/** "Home Alone 4: Taking Back the House" is "home alone". */
const seriesName = (title: string) => title.toLowerCase().split(":")[0].replace(/ (\d+½?|[ivx]+)$/, "");

/** The film series a title belongs to: the shortest film name on the drive that its title starts with or its keywords name. */
function seriesOf(library: LibraryItem[]): (item: LibraryItem) => string {
  const names = new Set(library.map((i) => seriesName(i.title)));
  return (item) => {
    const own = seriesName(item.title), words = own.split(" ");
    return [...words.map((_, n) => words.slice(0, n + 1).join(" ")), ...item.keywords.map((k) => k.toLowerCase())]
      .filter((n) => names.has(n))
      .reduce((a, b) => (b.length < a.length ? b : a), own);
  };
}

/** Ids of what they haven't rated or watched, best match first, at most two from one film series. */
export function suggest(library: LibraryItem[], ratings: Ratings, places = NOWHERE, now = Date.now(), limit = 20): string[] {
  const series = seriesOf(library), taken = new Map<string, number>();
  return matches(library, ratings, places, now)
    .filter(({ item, own }) => !own && !ratings[item.id] && !item.episodes.some((e) => ratings[e]))
    .filter(({ item }) => {
      const name = series(item), n = (taken.get(name) ?? 0) + 1;
      taken.set(name, n);
      return n <= PER_SERIES;
    })
    .slice(0, limit)
    .map((x) => x.item.id);
}

/** Ids to put first in every row, best match first. What they dislike isn't among them. */
export const best = (library: LibraryItem[], ratings: Ratings, places = NOWHERE, now = Date.now()): string[] =>
  matches(library, ratings, places, now).filter((x) => x.own >= 0).slice(0, BEST).map((x) => x.item.id);

/**
 * The narrow groups to show this person, best first: a like or dislike weighs most, then what they are watching, then what
 * those suggest. A big group needs more to win. One they mostly dislike is left out, and the library's order fills the rest.
 */
export function groupsFor(library: LibraryItem[], groups: string[], ratings: Ratings, places: Places, now = Date.now(), limit = GROUPS): string[] {
  const like = new Set(suggest(library, ratings, places, now));
  const says = library.map((i) => ({ in: new Set(i.genres.map((g) => g.toLowerCase())), weight: points(i, ratings, places, now) || (like.has(i.id) ? 0.5 : 0) }));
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
