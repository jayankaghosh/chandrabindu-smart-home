// Titles, artwork and rows for Library and Theatre. Port of MediaTitles.kt.
export type DriveKind = 'folder' | 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'other';
export interface DriveEntry {path: string; name: string; parent: string; kind: DriveKind; size: number; mtime: number; /** From a film.json. */ description?: string}

const YEAR = /^(19|20)\d\d$/;
const RES = /^\d{3,4}p$/;
const JUNK = new Set(['4k', 'uhd', 'hdr', 'x264', 'x265', 'h264', 'h265', 'hevc', 'avc', 'bluray', 'brrip', 'bdrip', 'webrip', 'web', 'web-dl',
  'webdl', 'hdrip', 'dvdrip', 'hdtv', 'aac', 'ac3', 'dts', 'remux', 'proper', 'repack', 'extended', '10bit']);
const isTag = (t: string) => RES.test(t.toLowerCase()) || JUNK.has(t.toLowerCase());

const stripExt = (name: string) => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
};

/** "The.Movie.2019.1080p.mkv" -> "The Movie (2019)". With two years, the release year is the last one followed only by tags. */
export function cleanTitle(name: string): string {
  if (name.startsWith('.') && name.indexOf('.', 1) < 0) return name; // a dotfile has no extension to strip
  const base = stripExt(name);
  const tokens = base.replace(/\[[^\]]*]/g, ' ').split(/[\s._()]+/).filter(t => t);
  let stop = tokens.findIndex((t, i) => i > 0 && isTag(t));
  if (stop < 0) stop = tokens.length;
  const years = tokens.map((_, i) => i).filter(i => i >= 1 && i < stop && YEAR.test(tokens[i]));
  const y = [...years].reverse().find(i => tokens.slice(i + 1).every(isTag)) ?? years[0];
  if (y !== undefined) return `${tokens.slice(0, y).join(' ')} (${tokens[y]})`;
  return tokens.slice(0, stop).join(' ') || base;
}

const ART_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp']);
const POSTER = new Set(['poster', 'folder', 'cover']);
const BACKDROP = new Set(['backdrop', 'fanart', 'background']);

/** Lower-case name without extension, when it is a picture usable as artwork. */
function artBase(name: string): string | null {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || !ART_EXTS.has(name.slice(dot + 1).toLowerCase())) return null;
  return name.slice(0, dot).toLowerCase();
}

export function isArtwork(name: string): boolean {
  const b = artBase(name);
  return b !== null && (POSTER.has(b) || BACKDROP.has(b) || b.endsWith('-poster') || b.endsWith('-fanart'));
}

export function isSubtitleFile(name: string): boolean {
  const dot = name.lastIndexOf('.');
  return dot >= 0 && ['srt', 'vtt', 'ass', 'ssa', 'sub'].includes(name.slice(dot + 1).toLowerCase());
}

/** A "<video>-poster" or "<video>-fanart" picture wins over the folder's shared one; the poster stands in for a missing backdrop. */
export function artwork(videoName: string, folder: DriveEntry[]): {poster?: DriveEntry; backdrop?: DriveEntry} {
  const video = stripExt(videoName).toLowerCase();
  const pics = folder.flatMap(f => { const b = artBase(f.name); return b === null ? [] : [{f, b}]; });
  const find = (own: string, shared: Set<string>) =>
    (pics.find(p => p.b === `${video}-${own}`) ?? pics.find(p => shared.has(p.b)))?.f;
  const poster = find('poster', POSTER);
  return {poster, backdrop: find('fanart', BACKDROP) ?? poster};
}

export function topFolder(path: string): string | null {
  const i = path.indexOf('/');
  return i > 0 ? path.slice(0, i) : null;
}

/** One row per top-level folder, folders by name (case-insensitive), each keeping the given order. */
export function byTopFolder(entries: DriveEntry[]): [string, DriveEntry[]][] {
  const m = new Map<string, DriveEntry[]>();
  for (const e of entries) {
    const t = topFolder(e.path);
    if (t !== null) m.set(t, [...(m.get(t) ?? []), e]);
  }
  const lc = (s: string) => s.toLowerCase();
  return [...m].sort((a, b) => (lc(a[0]) < lc(b[0]) ? -1 : lc(a[0]) > lc(b[0]) ? 1 : 0));
}

/** The next entry of the same kind after `path` in `row`, or null. */
export function nextInRow(row: DriveEntry[], path: string): DriveEntry | null {
  const i = row.findIndex(e => e.path === path);
  return i < 0 ? null : row.slice(i + 1).find(e => e.kind === row[i].kind) ?? null;
}

const MB = 1024 * 1024;
export function fmtSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < MB) return `${Math.floor(n / 1024)} KB`;
  if (n < 1024 * MB) return `${(n / MB).toFixed(1)} MB`;
  return `${(n / MB / 1024).toFixed(2)} GB`;
}
