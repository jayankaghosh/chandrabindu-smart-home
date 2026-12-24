// The whole house drive for Library and Theatre, loaded once per Drive session from lanBase. Port of TvDrive.kt's loading.
import {useCallback, useEffect, useState} from 'react';
import {errorText, fileUrl, HubError, request, requestText} from '../api/hub';
import {detectSeries, isFilmFile, isInfoFile, isSeriesFile, parseFilmJson, parseSeriesJson, plainVideos, Series, SERIES_MAX_BYTES} from './series';
import {continueWatching, inProgress, parseResume} from './resume';
import {byTopFolder, DriveEntry, DriveKind, isArtwork, isSubtitleFile} from './titles';

const KINDS: DriveKind[] = ['video', 'audio', 'image', 'pdf', 'text', 'other'];
const SEARCH_LIMIT = 200;
export const LAN_WAIT_MS = 4000;
export const LAN_ONLY = 'Only available on the home Wi-Fi';

export type DriveError = {kind: 'lanOnly' | 'notConnected' | 'other'; message: string};
type Loaded = {byKind: Record<DriveKind, DriveEntry[]>; series: Series[]; plain: DriveEntry[]};
export type Drive = Loaded & {
  status: 'waiting' | 'loading' | 'ready' | 'error';
  error?: DriveError;
  retry(): void;
  search(q: string): Promise<DriveEntry[]>;
};

export function driveError(e: unknown): DriveError {
  if (e instanceof HubError && e.status === 403 && e.message === 'lanOnly') return {kind: 'lanOnly', message: LAN_ONLY};
  if (e instanceof HubError && e.status === 503) return {kind: 'notConnected', message: "The drive isn't connected"};
  return {kind: 'other', message: errorText(e)};
}

/** Waiting for the LAN address: lists already loaded stay, whatever lanBase does; without them, give up after LAN_WAIT_MS. */
export function lanGate(lanBase: string | null, loaded: boolean, waitedOut: boolean): 'go' | 'waiting' | 'lanOnly' {
  if (loaded || lanBase) return 'go';
  return waitedOut ? 'lanOnly' : 'waiting';
}

export type Opened = {entry: DriveEntry; row: DriveEntry[]; lanBase: string};

/** What a player opens with: the LAN address of this moment, kept for the whole playback. Null off the home Wi-Fi. */
export function openWith(entry: DriveEntry, row: DriveEntry[], lanBase: string | null): Opened | null {
  return lanBase ? {entry, row, lanBase} : null;
}

/** One card: a file, or a whole series (with its first episode as `entry`). */
export type DriveCard = {entry: DriveEntry; series?: Series};
/** A file's path or a series' id: what focus is given back by. */
export const cardId = (c: DriveCard) => c.series?.id ?? c.entry.path;

/** `key` is unique on the screen; the cards are in order. */
export type Row = {key: string; label: string; cards: DriveCard[]};
/** The row's files alone: what the players move through. */
export const filesOf = (r: Row) => r.cards.filter(c => !c.series).map(c => c.entry);

const fileCards = (entries: DriveEntry[]): DriveCard[] => entries.map(entry => ({entry}));
const seriesCards = (series: Series[]): DriveCard[] => series.map(sr => ({entry: sr.episodes[0].entry, series: sr}));

/** A card in its row. As the card to focus once a player closes: the last one opened, in the row it came from. */
export type Restore = {row: string; path: string};
export type Pick = {card: DriveCard; row: Row};

/** The card `at` in the rows, or the first card if it has gone. Null without rows. */
export function pickIn(rows: Row[], at: Restore | null): Pick | null {
  const row = rows.find(r => r.key === at?.row);
  const card = row?.cards.find(c => cardId(c) === at?.path);
  if (row && card) return {card, row};
  return rows[0] ? {card: rows[0].cards[0], row: rows[0]} : null;
}

/** Library rows from the per-kind lists (or one search's results); episodes of `series` show as one card each. Empty rows are left out. */
export function libraryRows(by: (k: DriveKind) => DriveEntry[], series: Series[] = []): Row[] {
  const row = (label: string, entries: DriveEntry[]): Row => ({key: label, label, cards: fileCards(entries)});
  return [
    row('Videos', plainVideos(by('video'), series)),
    {key: 'Series', label: 'Series', cards: seriesCards(series)},
    row('Music', by('audio')),
    row('Photos', by('image').filter(e => !isArtwork(e.name))),
    row('Documents', [...by('pdf'), ...by('text')].filter(e => !isInfoFile(e.name)).sort((a, b) => b.mtime - a.mtime)),
    row('Other', by('other').filter(e => !isSubtitleFile(e.name))),
  ].filter(r => r.cards.length);
}

const RECENT = 30;

/** Films and series mixed, newest first, `limit` in all. A series is one card, as new as its newest episode. */
export function recentlyAdded(films: DriveEntry[], series: Series[], limit: number): DriveCard[] {
  const at = (c: DriveCard) => (c.series ? Math.max(...c.series.episodes.map(e => e.entry.mtime)) : c.entry.mtime);
  return [...fileCards(films), ...seriesCards(series)]
    .map(card => ({card, at: at(card)}))
    .sort((a, b) => b.at - a.at)
    .slice(0, limit)
    .map(x => x.card);
}

/** Films with a place to offer and series in progress together, the one watched last first. */
function continueRow(videos: DriveEntry[], series: Series[], films: Record<string, string>, started: Record<string, string>): DriveCard[] {
  return [
    ...continueWatching(films, videos).map(entry => ({card: {entry} as DriveCard, at: parseResume(films[entry.path])!.at})),
    ...inProgress(started, series).map(x => ({card: seriesCards([x.series])[0], at: x.progress.at})),
  ]
    .sort((a, b) => b.at - a.at)
    .map(x => x.card);
}

/**
 * Theatre's rows from the plain videos (no episodes): Continue watching (films and series,
 * last watched first), Recently added (both, by date), Series, then one per top-level folder. `films` is keyed by path, `started` by series id.
 */
export function theatreRows(videos: DriveEntry[], series: Series[], films: Record<string, string>, started: Record<string, string>): Row[] {
  return [
    {key: 'continue', label: 'Continue watching', cards: continueRow(videos, series, films, started)},
    {key: 'recent', label: 'Recently added', cards: recentlyAdded(videos, series, RECENT)},
    {key: 'series', label: 'Series', cards: seriesCards(series)},
    // Their own keys: a folder called "Recently added" must not clash with that row.
    ...byTopFolder(videos).map(([name, entries]): Row => ({key: `folder/${name}`, label: name, cards: fileCards(entries)})),
  ].filter(r => r.cards.length);
}

const search = (lanBase: string, token: string, q: string, kind: DriveKind | null, limit: number) =>
  request<{entries?: DriveEntry[]}>(
    lanBase,
    `/api/drive/search?scope=shared&q=${encodeURIComponent(q)}${kind ? `&kind=${kind}` : ''}&limit=${limit}`,
    {token},
  ).then(r => r.entries ?? []);

/** Every file of one name on the drive, parsed. A failed lookup or read just means there are none. */
async function readInfo<T>(lanBase: string, token: string, name: string, is: (name: string) => boolean, parse: (text: string | null, path: string) => T): Promise<T[]> {
  const files = (await search(lanBase, token, name, 'text', 200).catch(() => [])).filter(f => is(f.name));
  return Promise.all(
    files.map(f =>
      requestText(fileUrl(lanBase, f.path), {token, range: `bytes=0-${SERIES_MAX_BYTES - 1}`})
        .catch(() => null)
        .then(text => parse(text, f.path)),
    ),
  );
}

/** Entries from a search, as the ones already loaded: those have their descriptions. */
export function described(found: DriveEntry[], loaded: DriveEntry[]): DriveEntry[] {
  const byPath = new Map(loaded.map(e => [e.path, e]));
  return found.map(e => byPath.get(e.path) ?? e);
}

export async function loadDrive(lanBase: string, token: string): Promise<Loaded> {
  const lists = await Promise.all(KINDS.map(k => search(lanBase, token, '', k, k === 'video' ? 1000 : 300)));
  const byKind = {folder: []} as unknown as Record<DriveKind, DriveEntry[]>;
  KINDS.forEach((k, i) => (byKind[k] = lists[i]));
  // Found before the rows show, so the cards don't jump about once they are on screen.
  const byPath = new Map(byKind.video.map(v => [v.path, v]));
  const [films, fromJson] = await Promise.all([
    readInfo(lanBase, token, 'film.json', isFilmFile, parseFilmJson),
    readInfo(lanBase, token, 'series.json', isSeriesFile, (text, path) => parseSeriesJson(text, path, byPath)),
  ]);
  const about = new Map(films.flatMap(f => [...f]));
  byKind.video = byKind.video.map(v => (about.has(v.path) ? {...v, description: about.get(v.path)} : v));
  const series = detectSeries(byKind.video, fromJson.filter((s): s is Series => s !== null));
  return {byKind, series, plain: plainVideos(byKind.video, series)};
}

/** One search across the drive, without folders, subtitle files, artwork, series.json and film.json. */
export async function searchDrive(lanBase: string, token: string, q: string): Promise<DriveEntry[]> {
  return (await search(lanBase, token, q, null, SEARCH_LIMIT)).filter(
    e => e.kind !== 'folder' && !isSubtitleFile(e.name) && !isArtwork(e.name) && !isInfoFile(e.name),
  );
}

const EMPTY: Loaded = {byKind: {folder: [], image: [], video: [], audio: [], pdf: [], text: [], other: []}, series: [], plain: []};

export function useDrive(lanBase: string | null, token: string, refreshLan: () => void): Drive {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<DriveError>();
  const [attempt, setAttempt] = useState(0);
  const [waitedOut, setWaitedOut] = useState(false);

  useEffect(() => {
    setWaitedOut(false);
    const t = setTimeout(() => setWaitedOut(true), LAN_WAIT_MS);
    return () => clearTimeout(t);
  }, [attempt]);

  // Loaded once: a Wi-Fi re-check that blanks the address for a moment doesn't reload the rows.
  useEffect(() => {
    if (!lanBase || data) return;
    let live = true;
    setError(undefined);
    loadDrive(lanBase, token).then(
      d => live && setData(d),
      e => live && setError(driveError(e)),
    );
    return () => {
      live = false;
    };
  }, [lanBase, token, attempt, data]);

  const retry = useCallback(() => {
    refreshLan();
    setAttempt(a => a + 1);
  }, [refreshLan]);
  const find = useCallback(
    (q: string) => (lanBase ? searchDrive(lanBase, token, q).then(r => described(r, data?.byKind.video ?? [])) : Promise.reject(new HubError('server', 'lanOnly', 403))),
    [lanBase, token, data],
  );

  const gate = lanGate(lanBase, !!data, waitedOut);
  const base = {...(data ?? EMPTY), retry, search: find};
  if (data) return {...base, status: 'ready'};
  if (gate === 'waiting') return {...base, status: 'waiting'};
  if (gate === 'lanOnly') return {...base, status: 'error', error: {kind: 'lanOnly', message: LAN_ONLY}};
  return error ? {...base, status: 'error', error} : {...base, status: 'loading'};
}
