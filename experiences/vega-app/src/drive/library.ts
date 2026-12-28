// Theatre/Library/library.json, the one file that says what the films and series on the drive are, and what the Drive's pages
// make of it: Home's rows, the genres and the search. Its paths start from the top of the drive (README, "Adding films
// and shows"). Port of DriveLibrary.kt.
import {continueWatching, formatResume, formatSeries, inProgress, isFinished, parseResume, parseSeries, seriesResume, shouldOffer, timeLeft} from './resume';
import {detectSeries, Episode, episodeCode, episodeLabel, plainVideos, Series, seriesInfo, sorted} from './series';
import {DriveEntry, titleOf} from './titles';

export const LIBRARY_FILE = 'Theatre/Library/library.json';
export const LIBRARY_MAX_BYTES = 16 * 1024 * 1024;

/** `videos` are all of them, with their details; `plain` the ones that are no episode of `series`. */
export type Library = {/** Every film and episode. */ videos: DriveEntry[]; /** Films. */ plain: DriveEntry[]; series: Series[]; /** The narrow groups. Each person sees the ones that suit them. */ narrow?: string[]};

const str = (x: unknown): string | undefined => (typeof x === 'string' && x.trim() ? x.trim() : undefined);
const nat = (x: unknown): number | undefined => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? x : undefined);
const list = (x: unknown): any[] => (Array.isArray(x) ? x : []);
const words = (x: unknown): string[] => list(x).flatMap(w => str(w) ?? []);
const details = (x: any) => ({
  year: nat(x.year), description: str(x.description), genres: words(x.genres), keywords: words(x.keywords), found: words(x.found), poster: str(x.poster), backdrop: str(x.backdrop),
});

/** What is listed but not among `videos` is left out; without a readable file, series are still found by their file names. */
export function parseLibrary(text: string | null, videos: DriveEntry[]): Library {
  let o: any = null;
  try {
    o = JSON.parse((text ?? '').replace(/^\uFEFF/, ''));
  } catch {}
  const films = new Map(list(o?.films).flatMap(f => (str(f?.file) && str(f.title) ? [[f.file as string, {title: str(f.title), ...details(f)}] as const] : [])));
  const all = videos.map(v => (films.has(v.path) ? {...v, ...films.get(v.path)} : v));
  const byPath = new Map(all.map(v => [v.path, v]));
  const listed = list(o?.series).flatMap((s): Series[] => {
    const folder = str(s?.folder), title = str(s?.title);
    if (!folder || !title) return [];
    const episodes = list(s.seasons).flatMap(n =>
      list(n?.episodes).flatMap((e): Episode[] => {
        const season = nat(n.season), number = nat(e?.episode), entry = byPath.get(e?.file);
        if (season === undefined || number === undefined || !entry) return [];
        return [{season, number, title: str(e.title) ?? null, description: str(e.description) ?? null, nextAt: nat(e.nextAt), entry}];
      }),
    );
    return episodes.length ? [{folder, id: folder, title, ...details(s), episodes: sorted(episodes)}] : [];
  });
  const series = detectSeries(all, listed);
  const loose = plainVideos(all, series);
  // Without a readable library nothing says which are films, so all of them stay with the films.
  const told = Array.isArray(o?.films) || Array.isArray(o?.series);
  const isFilm = (v: DriveEntry) => !told || films.has(v.path);
  // Someone's own videos are nobody's film: they are watched from the Drive on the web and the phones.
  const own = new Set(loose.filter(v => !isFilm(v)));
  return {videos: all.filter(v => !own.has(v)), series, plain: loose.filter(isFilm), narrow: words(o?.rows)};
}

/** A long list from the hub, part by part. An older hub gives no total, and only the first part. */
export async function allParts(part: (offset: number) => Promise<{entries?: DriveEntry[]; total?: number}>): Promise<DriveEntry[]> {
  // By path: a file added meanwhile moves the rest along, and one can come twice.
  const all = new Map<string, DriveEntry>();
  for (let offset = 0; ; ) {
    const {entries = [], total = 0} = await part(offset);
    for (const e of entries) all.set(e.path, e);
    offset += entries.length;
    if (!entries.length || offset >= total) return [...all.values()];
  }
}

/** One card: a file, a whole series (with its first episode as `entry`), one episode of it, or something `wanted` that isn't on the drive. */
export type DriveCard = {entry: DriveEntry; series?: Series; episode?: Episode; wanted?: boolean};
/** What a card is known by, for its focus and its rating: a path, or a series' id. */
export const cardId = (c: DriveCard) => (c.series && !c.episode ? c.series.id : c.entry.path);
export const cardTitle = (c: DriveCard) => c.series?.title ?? titleOf(c.entry);

/** `key` is unique on the page; the cards are in order. */
export type Row = {key: string; label: string; cards: DriveCard[]};
/** The files alone: what the players move through. */
export const filesOf = (cards: DriveCard[]) => cards.filter(c => !c.series && !c.wanted).map(c => c.entry);

export const fileCards = (entries: DriveEntry[]): DriveCard[] => entries.map(entry => ({entry}));
export const seriesCards = (series: Series[]): DriveCard[] => series.map(sr => ({entry: sr.episodes[0].entry, series: sr}));
const episodeCard = (series: Series, episode: Episode): DriveCard => ({entry: episode.entry, series, episode});

/** A card in its row. As the card to focus once a player closes: the last one opened, in the row it came from. */
export type Restore = {row: string; path: string; /** Its series, for a card that has moved on to another episode. */ series?: string};

/** The card `at` in the rows, or the first card if it has gone. Null without rows. */
export function pickIn(rows: Row[], at: Restore | null): {card: DriveCard; row: Row} | null {
  const row = rows.find(r => r.key === at?.row);
  const card = row?.cards.find(c => cardId(c) === at?.path) ?? row?.cards.find(c => at?.series && c.series?.id === at.series);
  if (row && card) return {card, row};
  return rows[0] ? {card: rows[0].cards[0], row: rows[0]} : null;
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

/** Films with a place to offer, and the episode to carry on with of each series in progress, the one watched last first. */
function continueRow({plain, series}: Library, places: Places): DriveCard[] {
  return [
    ...continueWatching(places.films, plain).map(entry => ({card: {entry} as DriveCard, at: parseResume(places.films[entry.path])!.at})),
    ...inProgress(places.series, series).map(x => ({card: episodeCard(x.series, seriesResume(x.series, x.progress)!.episode), at: x.progress.at})),
  ]
    .sort((a, b) => b.at - a.at)
    .map(x => x.card);
}

/** Whether this film, or the series of this card, is in Continue watching. */
export function isContinuing({entry, series, wanted}: DriveCard, places: Places): boolean {
  if (wanted) return false;
  return series ? inProgress(places.series, [series]).length > 0 : continueWatching(places.films, [entry]).length > 0;
}

/**
 * When this film, or the whole series, was last watched to the end; 0 when it wasn't. The hub keeps "seen:" places, so one being
 * watched again still counts (lib/drivePlaces.ts). A series is over after its last episode, or once each one was seen.
 */
function seenAt({entry, series}: DriveCard, {films, series: shows}: Places): number {
  const end = (path: string) =>
    Math.max(0, ...[path, `seen:${path}`].flatMap(k => {
      const p = parseResume(films[k]);
      return p && isFinished(p) ? [p.at || 1] : [];
    }));
  if (!series) return end(entry.path);
  const ends = series.episodes.map(e => end(e.entry.path));
  if (ends.every(at => at > 0)) return Math.max(...ends);
  const p = parseSeries(shows[series.id]);
  return p && isFinished(p) && p.path === series.episodes[series.episodes.length - 1].entry.path ? p.at || 1 : 0;
}

/** Without what this person has seen: that is only in Continue watching, Watch it again and Search. */
const unseen = (lib: Library, places: Places): Library => ({
  ...lib, plain: lib.plain.filter(entry => !seenAt({entry}, places)), series: lib.series.filter(sr => !seenAt(seriesCards([sr])[0], places)),
});

/** The rows with Watch it again in the middle, the one seen last first. */
function withAgain(rows: Row[], lib: Library, places: Places): Row[] {
  const cards = [...fileCards(lib.plain), ...seriesCards(lib.series)]
    .map(card => ({card, at: seenAt(card, places)}))
    .filter(x => x.at && !isContinuing(x.card, places))
    .sort((a, b) => b.at - a.at)
    .map(x => x.card);
  const middle = Math.ceil(rows.length / 2);
  return cards.length ? [...rows.slice(0, middle), {key: 'again', label: 'Watch it again', cards}, ...rows.slice(middle)] : rows;
}

/**
 * The places to save so that a film, or a whole series, was never played. They say "no length" instead of going away: the place
 * saved last wins, so this person's other devices forget it too. Likes are kept elsewhere and stay.
 */
export function forget({entry, series}: DriveCard, places: Places, now: number): Places {
  const never = formatResume(0, 0, now);
  if (!series) return {films: {[entry.path]: never}, series: {}};
  const last = parseSeries(places.series[series.id])?.path ?? entry.path;
  return {
    films: Object.fromEntries(series.episodes.filter(e => places.films[e.entry.path]).map(e => [e.entry.path, never])),
    series: {[series.id]: formatSeries({path: last, pos: 0, dur: 0, at: now})},
  };
}

/**
 * All the thrillers together, all the horrors together: the groups in `first` in that order, then the rest, the widest last.
 * A narrow group that isn't in `first` is left out: it doesn't suit this person.
 * In each row the ones in `best` come first, in that order.
 * Films without a genre end up in "More films".
 */
export function genreRows(films: DriveEntry[], series: Series[], narrow: string[] = [], first = narrow, best: string[] = []): Row[] {
  const rank = new Map(best.map((id, i) => [id, i]));
  const rankOf = (c: DriveCard) => rank.get(cardId(c)) ?? best.length;
  const place = new Map(first.map((label, i) => [`genre/${label.toLowerCase()}`, i]));
  const hidden = new Set(narrow.map(label => `genre/${label.toLowerCase()}`).filter(key => !place.has(key)));
  const at = (r: Row) => place.get(r.key) ?? first.length;
  const rows = new Map<string, Row>();
  for (const c of [...fileCards(films), ...seriesCards(series)].sort((a, b) => rankOf(a) - rankOf(b)))
    for (const label of c.series?.genres ?? c.entry.genres ?? []) {
      const key = `genre/${label.toLowerCase()}`;
      const row = rows.get(key) ?? {key, label, cards: []};
      row.label = label;
      row.cards.push(c);
      rows.set(key, row);
    }
  const more: Row = {key: 'more', label: 'More films', cards: fileCards(films.filter(f => !f.genres?.length))};
  return [...[...rows.values()].filter(r => !hidden.has(r.key)).sort((a, b) => at(a) - at(b) || a.cards.length - b.cards.length || (a.label < b.label ? -1 : 1)), more].filter(r => r.cards.length);
}

export type Wanted = {title: string; year: number | null; kind: 'film' | 'series'; why: string};
/** From the hub: this person's likes (1) and dislikes (-1) by card id, and what they suggest. */
export type Taste = {ratings: Record<string, number>; suggested: string[]; wanted: Wanted[]; /** The narrow groups that suit them, best first. An older hub doesn't say. */ rows?: string[]; /** Ids that go first in each row, best match first. */ best?: string[]};
export const NO_TASTE: Taste = {ratings: {}, suggested: [], wanted: []};

/** The hub knows it by this name too (lib/driveTaste.ts). */
const wantedCard = (w: Wanted): DriveCard => ({
  wanted: true,
  entry: {path: `wanted:${w.title}${w.year ? ` (${w.year})` : ''}`, name: w.title, parent: '', kind: 'video', size: 0, mtime: 0, title: w.title, year: w.year ?? undefined, description: w.why},
});

export const homeRows = (lib: Library, places: Places, taste: Taste): Row[] => withAgain(newRows(lib, places, taste), lib, places);

/** All but Watch it again. */
function newRows(whole: Library, places: Places, taste: Taste): Row[] {
  const lib = unseen(whole, places);
  const byId = new Map([...fileCards(lib.plain), ...seriesCards(lib.series)].map(c => [cardId(c), c]));
  return [
    {key: 'continue', label: 'Continue watching', cards: continueRow(whole, places)},
    {key: 'recent', label: 'Recently added', cards: recentlyAdded(lib.plain, lib.series, RECENT)},
    {key: 'suggested', label: 'You might like', cards: taste.suggested.flatMap(id => byId.get(id) ?? [])},
    {key: 'wanted', label: 'Worth adding to the drive', cards: taste.wanted.map(wantedCard)},
    {key: 'series', label: 'Series', cards: seriesCards(lib.series)},
    ...genreRows(lib.plain, lib.series, lib.narrow, taste.rows, taste.best),
  ].filter(r => r.cards.length);
}

/** The pages with rows. */
export type RowsPage = 'home' | 'films' | 'series';

/** Films and Series are laid out like Home, with all of them in one row, in order of title, before the genres. */
export function pageRows(page: RowsPage, whole: Library, places: Places, taste: Taste): Row[] {
  if (page === 'home') return homeRows(whole, places, taste);
  const films = page === 'films';
  const own = films ? {...whole, series: []} : {...whole, plain: []};
  const lib = unseen(own, places);
  const name = (v: DriveEntry) => titleOf(v).toLowerCase();
  const all: Row = films
    ? {key: 'all', label: 'All films', cards: fileCards([...lib.plain].sort((a, b) => (name(a) < name(b) ? -1 : 1)))}
    : {key: 'all', label: 'All series', cards: seriesCards(lib.series)};
  const rows = newRows(own, places, {...taste, wanted: []});
  // A row that only holds all of them again is left out.
  const more = (r: Row) => r.key === 'continue' || (r.key === 'recent' ? all.cards.length > 1 : r.cards.length < all.cards.length && r.key !== 'more');
  const isGenre = (r: Row) => r.key.startsWith('genre/');
  return withAgain([...rows.filter(r => !isGenre(r) && more(r)), all, ...rows.filter(r => isGenre(r) && more(r))].filter(r => r.cards.length), own, places);
}

const split = (s: string) => s.toLowerCase().replace(/['’]/g, '').split(/[\s._,;:!?()[\]{}&/"-]+/).filter(Boolean);
const FOUND = 60;

/** The words each film, series or episode is found by, split once: thousands of them are looked through at every key. */
type Words = {title: string[]; more: string[]; own: string[]};
const wordsBy = new WeakMap<object, Words>();
function wordsOf(x: object, title: string, more: string[], own = title): Words {
  let w = wordsBy.get(x);
  if (!w) wordsBy.set(x, (w = {title: split(title), more: more.flatMap(split), own: split(own)}));
  return w;
}

/**
 * Films, series, episodes, other videos, songs, photos and text files for what was typed so far. Every word has to start one of a card's
 * words. Titles come first, then genres, keywords, the year and what the AI search found it by; an episode counts only by its own title.
 */
export function findCards(q: string, lib: Library): DriveCard[] {
  const asked = split(q);
  const films = fileCards(lib.plain), shows = seriesCards(lib.series);
  if (!asked.length) return [...films, ...shows];
  const starts = (list: string[], w: string) => list.some(x => x.startsWith(w));
  const score = ({title, more, own}: Words): number => {
    // Only an episode's own title differs from its whole one, and it has no `more`.
    if (!asked.every(w => starts(title, w) || starts(more, w)) || !asked.some(w => starts(own, w) || starts(more, w))) return 0;
    if (!asked.every(w => starts(title, w))) return 1;
    return own.join(' ').startsWith(asked.join(' ')) ? 3 : 2;
  };
  const tags = (x: {genres?: string[]; keywords?: string[]; found?: string[]; year?: number}) => [...(x.genres ?? []), ...(x.keywords ?? []), ...(x.found ?? []), ...(x.year ? [`${x.year}`] : [])];
  const scored = [
    ...films.map(c => ({c, n: score(wordsOf(c.entry, titleOf(c.entry), tags(c.entry)))})),
    ...shows.map(c => ({c, n: score(wordsOf(c.series!, c.series!.title, tags(c.series!)))})),
    ...lib.series.flatMap(s => s.episodes.filter(e => e.title).map(e => ({c: episodeCard(s, e), n: score(wordsOf(e, `${s.title} ${e.title}`, [], e.title!))}))),
  ];
  return scored
    .filter(x => x.n)
    .sort((a, b) => b.n - a.n)
    .slice(0, FOUND)
    .map(x => x.c);
}

/** The hub's answer to an AI search: the films (by path) and series (by folder) that fit, and the words it keeps on them. */
export type Found = {ids: string[]; words: string[]};
export const AI_SEARCH = '/api/drive/ai-search';
export const foundText = ({ids}: Found) => (ids.length ? `Found ${ids.length}` : 'The AI found nothing that fits');

/** The library as the hub keeps it after an AI search, so `findCards` finds the same without loading it again. */
export function withFound(lib: Library, {ids, words: said}: Found): Library {
  if (!ids.length) return lib;
  const fits = new Set(ids);
  const mark = <T extends {found?: string[]}>(x: T, id: string): T => {
    const was = x.found ?? [];
    const now = [...was.filter(w => !said.includes(w)), ...(fits.has(id) ? said : [])];
    // Only what changed is a new object: the others keep the words they were split into.
    return now.length === was.length && now.every((w, i) => w === was[i]) ? x : {...x, found: now};
  };
  return {...lib, plain: lib.plain.map(v => mark(v, v.path)), series: lib.series.map(s => mark(s, s.id))};
}

/** The saved places of one person on this TV: films and episodes by path, series by id. */
export type Places = {films: Record<string, string>; series: Record<string, string>};

/** What a card says about itself: one line about it, a line for under the card, the description, and how far in it was left (0 to 1). */
export function describe(c: DriveCard, places: Places): {title: string; info: string; under: string; about?: string | null; progress: number | null} {
  const {entry, series, episode} = c;
  const r = parseResume(places.films[entry.path]);
  const at = !c.wanted && (!series || episode) && r && shouldOffer(r.pos, r.dur) ? r : null;
  const left = at && timeLeft(at.pos, at.dur);
  const parts = (...p: (string | number | null | undefined)[]) => p.filter(Boolean).join('  ·  ');
  const title = cardTitle(c), progress = at && at.pos / at.dur;
  if (series && episode) {
    const name = `${episodeCode(episode)}, ${episodeLabel(episode)}`;
    return {title, info: parts(name, left), under: name, about: episode.description ?? series.description, progress};
  }
  if (series) return {title, info: parts(series.year, seriesInfo(series), series.genres?.slice(0, 2).join(', ')), under: seriesInfo(series), about: series.description, progress: null};
  const info = c.wanted ? parts(entry.year, 'Not on the drive yet') : parts(entry.year, entry.genres?.slice(0, 2).join(', '), left);
  return {title, info, under: left ?? `${entry.year ?? ''}`, about: entry.description, progress};
}
