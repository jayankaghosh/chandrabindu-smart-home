// Finds TV series among the drive's videos. Port of Series.kt (Episode, Series, SeriesFinder).
import {cleanTitle, DriveEntry} from './titles';

export interface Episode {season: number; number: number; title: string | null; entry: DriveEntry}
export interface Series {folder: string; title: string; episodes: Episode[]; id: string}

export const SERIES_MAX_BYTES = 256 * 1024;

export const episodeLabel = (e: Episode) => e.title ?? `Episode ${e.number}`;
/** Season 0 holds the specials. */
export const seasonLabel = (season: number) => (season === 0 ? 'Specials' : `Season ${season}`);
export const episodeCode = (e: Episode) => (e.season === 0 ? `Special ${e.number}` : `S${e.season} E${e.number}`);
export const seasonsOf = (s: Series) => [...new Set(s.episodes.map(e => e.season))];
export const isSeriesFile = (name: string) => name.toLowerCase() === 'series.json';
/** What the player shows for a film, and for an episode which one it is. */
export type FilmTitle = {name: string; episode?: {code: string; /** "Season 1, episode 2" */ long: string; label: string}};
export const episodeTitle = (s: Series, e: Episode): FilmTitle => ({
  name: s.title,
  episode: {code: episodeCode(e), long: e.season === 0 ? `Special ${e.number}` : `Season ${e.season}, episode ${e.number}`, label: episodeLabel(e)},
});

/** "3 seasons  ·  24 episodes", or just the episodes for one season. */
export function seriesInfo(s: Series): string {
  const n = s.episodes.length;
  const eps = `${n} episode${n === 1 ? '' : 's'}`;
  const seasons = seasonsOf(s).length;
  return seasons > 1 ? `${seasons} seasons  ·  ${eps}` : eps;
}

/** The episode after `path` in series order: across seasons, specials last. */
export function nextEpisode(s: Series, path: string): Episode | null {
  const i = s.episodes.findIndex(e => e.entry.path === path);
  return i < 0 ? null : s.episodes[i + 1] ?? null;
}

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
const sorted = (eps: Episode[]) =>
  [...eps].sort((a, b) => cmp(rank(a.season), rank(b.season)) || a.number - b.number || cmp(a.entry.path, b.entry.path));

const nat = (x: unknown): number | null => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? x : null);
const str = (x: unknown): string | null => (typeof x === 'string' && x.trim() ? x.trim() : null);

/** Files are relative to the series.json folder; ones not in `videos` are skipped. Null when unparsable or nothing playable. */
export function parseSeriesJson(text: string | null, jsonPath: string, videos: Map<string, DriveEntry>): Series | null {
  if (text == null) return null;
  let o: any;
  try { o = JSON.parse(text.replace(/^﻿/, '')); } catch { return null; }
  if (!o || typeof o !== 'object' || !Array.isArray(o.seasons)) return null;
  const folder = dirOf(jsonPath);
  const episodes: Episode[] = [];
  for (const s of o.seasons) {
    const season = nat(s?.season);
    if (season === null || !Array.isArray(s.episodes)) continue;
    for (const e of s.episodes) {
      const number = nat(e?.episode);
      if (number === null || typeof e.file !== 'string') continue;
      const parts = e.file.split('/').filter((p: string) => p && p !== '.');
      // Relative only: nothing outside the series folder.
      if (!parts.length || e.file.startsWith('/') || parts.includes('..')) continue;
      const entry = videos.get([...(folder ? [folder] : []), ...parts].join('/'));
      if (entry) episodes.push({season, number, title: str(e.title), entry});
    }
  }
  if (!episodes.length) return null;
  return {folder, title: str(o.title) ?? folderTitle(folder), episodes: sorted(episodes), id: folder};
}

/** `fromJson` first, then a series per two or more episode-named videos of one show, sorted by title. */
export function detectSeries(videos: DriveEntry[], fromJson: Series[]): Series[] {
  const under = (path: string, folder: string) => !folder || path.startsWith(`${folder}/`);
  const groups = new Map<string, {folder: string; name: string; shows: string[]; eps: Episode[]}>();
  for (const v of videos) {
    if (fromJson.some(s => under(v.path, s.folder))) continue;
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
  return [...fromJson, ...found.sort((a, b) => cmp(a.title.toLowerCase(), b.title.toLowerCase()))];
}

/** Videos that are not an episode of any of `series`: they stay single cards. */
export function plainVideos(videos: DriveEntry[], series: Series[]): DriveEntry[] {
  const taken = new Set(series.flatMap(s => s.episodes.map(e => e.entry.path)));
  return videos.filter(v => !taken.has(v.path));
}
