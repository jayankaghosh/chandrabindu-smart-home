// Finds TV series among the drive's videos. Port of Series.kt (Episode, Series, SeriesFinder).
import {cleanTitle, DriveEntry} from './titles';

export interface Episode {season: number; number: number; title: string | null; description?: string | null; /** Seconds in: where its story is over and only credits are left. */ nextAt?: number; entry: DriveEntry}
export interface Series {folder: string; title: string; description?: string | null; episodes: Episode[]; id: string; year?: number; genres?: string[]; keywords?: string[]; found?: string[]; poster?: string; backdrop?: string}

export const episodeLabel = (e: Episode) => e.title ?? `Episode ${e.number}`;
/** Season 0 holds the specials. */
export const seasonLabel = (season: number) => (season === 0 ? 'Specials' : `Season ${season}`);
export const episodeCode = (e: Episode) => (e.season === 0 ? `Special ${e.number}` : `S${e.season} E${e.number}`);
export const seasonsOf = (s: Series) => [...new Set(s.episodes.map(e => e.season))];
export const isSeriesFile = (name: string) => name.toLowerCase() === 'series.json';
export const isFilmFile = (name: string) => name.toLowerCase() === 'film.json';
/** What described the videos before Theatre/Library/library.json; never shown as documents. */
export const isInfoFile = (name: string) => isSeriesFile(name) || isFilmFile(name);
/** What the player shows for a film, and for an episode which one it is. */
export type FilmTitle = {name: string; description?: string | null; episode?: {code: string; /** "Season 1, episode 2" */ long: string; label: string}};
export const episodeTitle = (s: Series, e: Episode): FilmTitle => ({
  name: s.title,
  description: e.description,
  episode: {code: episodeCode(e), long: e.season === 0 ? `Special ${e.number}` : `Season ${e.season}, episode ${e.number}`, label: episodeLabel(e)},
});

/** "3 seasons  ·  24 episodes", or just the episodes for one season. */
export function seriesInfo(s: Series): string {
  const n = s.episodes.length;
  const eps = `${n} episode${n === 1 ? '' : 's'}`;
  const seasons = seasonsOf(s).length;
  return seasons > 1 ? `${seasons} seasons, ${eps}` : eps;
}

/** The episode after `path` in series order: across seasons, specials last. */
export function nextEpisode(s: Series, path: string): Episode | null {
  const i = s.episodes.findIndex(e => e.entry.path === path);
  return i < 0 ? null : s.episodes[i + 1] ?? null;
}

/** The countdown to the next episode. */
export const UP_NEXT_SECONDS = 10;
const BEFORE_END_MS = 5000;

/** From here on the next episode is offered and this one counts as watched: its `nextAt`, or 5 seconds before the end. Never for a film. */
export function offerAt(s: Series | undefined, path: string, durMs: number): number {
  const e = durMs > 0 && s?.episodes.find(x => x.entry.path === path);
  if (!e) return Infinity;
  const at = (e.nextAt ?? 0) * 1000;
  return at > 0 && at < durMs ? at : Math.max(durMs - BEFORE_END_MS, 0);
}
/** Whether to offer it again at the very end after a no: only when the first time was well before it. */
export const offersAgain = (offeredMs: number, durMs: number) => durMs - offeredMs > UP_NEXT_SECONDS * 1000;
/** The countdown, cut short where the episode ends sooner. */
export const countFrom = (posMs: number, durMs: number) => Math.min(UP_NEXT_SECONDS, Math.max(1, Math.ceil((durMs - posMs) / 1000)));

// No lookbehind (Hermes): the prefix character is matched and skipped via its length.
const SXE = /(?:^|[^a-z0-9])s(\d{1,2})[ ._-]?e(\d{1,3})(?!\d)/i;
const NXN = /(?:^|[^a-z0-9])(\d{1,2})x(\d{2,3})(?!\d)/i;
const SEASON_DIR = /^(?:(?:season|series|s)[ ._-]*\d{1,2}|specials)$/i;

const match = (name: string) => SXE.exec(name) ?? NXN.exec(name);

export function episodeOf(name: string): [number, number] | null {
  const m = match(name);
  return m ? [parseInt(m[1], 10), parseInt(m[2], 10)] : null;
}

const lastSegment = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');

/** The cleaned show name before the episode token, or "" when there is none. */
function showOf(name: string): string {
  const m = match(name);
  if (!m) return '';
  const start = m.index + (m[0].length - m[0].replace(/^[^a-z0-9]/i, '').length);
  const before = name.slice(0, start).replace(/[ ._-]+$/, '');
  return before ? cleanTitle(`${before}.`) : '';
}

// The trailing dot stops cleanTitle taking ".US" or ".2005" for an extension.
const folderTitle = (folder: string) => cleanTitle(`${lastSegment(folder)}.`);

const cmp = <T,>(a: T, b: T) => (a < b ? -1 : a > b ? 1 : 0);
// Specials (season 0) go after the numbered seasons, so Play starts at season 1.
const rank = (s: number) => (s === 0 ? Infinity : s);
export const sorted = (eps: Episode[]) =>
  [...eps].sort((a, b) => cmp(rank(a.season), rank(b.season)) || a.number - b.number || cmp(a.entry.path, b.entry.path));

/** `listed` (the library's) first, then a series per two or more episode-named videos of one show, sorted by title. */
export function detectSeries(videos: DriveEntry[], listed: Series[]): Series[] {
  const under = (path: string, folder: string) => !folder || path.startsWith(`${folder}/`);
  const groups = new Map<string, {folder: string; name: string; shows: string[]; eps: Episode[]}>();
  for (const v of videos) {
    if (listed.some(s => under(v.path, s.folder))) continue;
    const se = episodeOf(v.name);
    if (!se) continue;
    const parent = dirOf(v.path);
    const inSeason = SEASON_DIR.test(lastSegment(parent));
    const folder = inSeason ? dirOf(parent) : parent;
    const show = inSeason ? '' : showOf(v.name);
    const key = `${folder}\u0000${show.toLowerCase()}`;
    const g = groups.get(key) ?? {folder, name: show.toLowerCase(), shows: [], eps: []};
    if (show) g.shows.push(show);
    g.eps.push({season: se[0], number: se[1], title: null, entry: v});
    groups.set(key, g);
  }
  const found = [...groups.values()].filter(g => g.eps.length >= 2).map((g): Series => ({
    folder: g.folder,
    title: g.shows[0] ?? folderTitle(g.folder),
    episodes: sorted(g.eps),
    id: g.name ? `${g.folder}|${g.name}` : g.folder,
  }));
  return [...listed, ...found.sort((a, b) => cmp(a.title.toLowerCase(), b.title.toLowerCase()))];
}

/** Videos that are not an episode of any of `series`: they stay single cards. */
export function plainVideos(videos: DriveEntry[], series: Series[]): DriveEntry[] {
  const taken = new Set(series.flatMap(s => s.episodes.map(e => e.entry.path)));
  return videos.filter(v => !taken.has(v.path));
}
