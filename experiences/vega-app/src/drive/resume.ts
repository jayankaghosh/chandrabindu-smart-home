// Where films and series were left, and TV seek steps. Port of DrivePlayback.kt (Resume, TvSeek) and SeriesProgress in Series.kt.
import {DriveEntry} from './titles';
import {Episode, episodeCode, Series, seriesInfo} from './series';

const WATCHED = 0.95;
const num = (s: string) => (/^-?\d+$/.test(s) ? Number(s) : null);

/** Worth asking about: 30 seconds in or more, and short of the last 5 %. */
export const shouldOffer = (posMs: number, durMs: number) => durMs > 0 && posMs >= 30000 && posMs < durMs * WATCHED;

/** "position:duration:watchedAt" in milliseconds. */
export const formatResume = (posMs: number, durMs: number, at: number) => `${posMs}:${durMs}:${at}`;

export function parseResume(s: string | null | undefined): {pos: number; dur: number; at: number} | null {
  const p = s?.split(':');
  if (!p || p.length < 2 || p.length > 3) return null;
  const pos = num(p[0]), dur = num(p[1]), at = p.length === 3 ? num(p[2]) : 0;
  return pos === null || dur === null || at === null ? null : {pos, dur, at};
}

/** 41:20, or 1:02:03 past the hour. */
export function clock(ms: number): string {
  const t = Math.floor(Math.max(ms, 0) / 1000);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** What to do with a film's saved place when playback leaves it. A finished one stays, so its episode shows as watched. */
export function progressAction(posMs: number, durMs: number, asking: boolean): 'write' | 'delete' | 'skip' {
  if (durMs <= 0 || asking) return 'skip';
  return posMs >= 30000 ? 'write' : 'delete';
}

/** Saved is keyed by drive path. Videos with a place worth offering, most recently watched first. */
export function continueWatching(saved: Record<string, string>, videos: DriveEntry[]): DriveEntry[] {
  return videos
    .flatMap(v => {
      const r = parseResume(saved[v.path]);
      return r && shouldOffer(r.pos, r.dur) ? [{v, at: r.at}] : [];
    })
    .sort((a, b) => b.at - a.at)
    .map(x => x.v);
}

/** Where a series was left: the last episode's path and position. */
export interface SeriesProgress {path: string; pos: number; dur: number; at: number}

export const isFinished = (p: SeriesProgress) => p.dur > 0 && p.pos >= p.dur * WATCHED;

// The path goes last, so a colon in it survives.
export const formatSeries = (p: SeriesProgress) => `${p.pos}:${p.dur}:${p.at}:${p.path}`;

export function parseSeries(s: string | null | undefined): SeriesProgress | null {
  if (!s) return null;
  const parts: string[] = [];
  let rest = s;
  for (let i = 0; i < 3; i++) {
    const c = rest.indexOf(':');
    if (c < 0) return null;
    parts.push(rest.slice(0, c));
    rest = rest.slice(c + 1);
  }
  const [pos, dur, at] = parts.map(num);
  return !rest || pos === null || dur === null || at === null ? null : {path: rest, pos, dur, at};
}

/** The episode to play and where: the same one at its place, or the next from the start. */
export function seriesResume(s: Series, p?: SeriesProgress | null): {episode: Episode; at: number} | null {
  const i = p ? s.episodes.findIndex(e => e.entry.path === p.path) : -1;
  if (!p || i < 0) return null;
  if (!isFinished(p)) return {episode: s.episodes[i], at: p.pos};
  const next = s.episodes[i + 1];
  return next ? {episode: next, at: 0} : null;
}

/** "Resume S2 E4, 12:31", "Play S2 E5" from its start, or "Play". */
export function playLabel(s: Series, p?: SeriesProgress | null): string {
  const r = seriesResume(s, p);
  if (!r) return 'Play';
  return r.at > 0 ? `Resume ${episodeCode(r.episode)}, ${clock(r.at)}` : `Play ${episodeCode(r.episode)}`;
}

/** A series card's badge: the episode Resume plays ("Next: S2 E5" after a finished one), else the series' size. */
export function seriesBadge(s: Series, p?: SeriesProgress | null): string {
  const r = seriesResume(s, p);
  if (!r) return seriesInfo(s);
  return p && isFinished(p) ? `Next: ${episodeCode(r.episode)}` : episodeCode(r.episode);
}

/** `saved` is keyed by series id. Series with something to resume, most recently watched first. */
export function inProgress(saved: Record<string, string>, series: Series[]): {series: Series; progress: SeriesProgress}[] {
  return series
    .flatMap(s => {
      const progress = parseSeries(saved[s.id]);
      return progress && seriesResume(s, progress) ? [{series: s, progress}] : [];
    })
    .sort((a, b) => b.progress.at - a.progress.at);
}

// Remotes repeat a held key about 20 times a second; every 4th keeps a hold quick but watchable.
const HOLD_EVERY = 4;

/** Left / right on a song (films scan instead, see scan.ts): a press jumps 10 s; holding jumps 30 s every few key repeats. */
export const seekStep = (repeat: number) => (repeat === 0 ? 10000 : repeat % HOLD_EVERY === 0 ? 30000 : 0);

/** Never before the start or past the end (when the end is known). */
export function seekTarget(posMs: number, durMs: number, deltaMs: number): number {
  const t = Math.max(posMs + deltaMs, 0);
  return durMs > 0 ? Math.min(t, durMs) : t;
}

/** Up on a song: past 3 s (or on the first song) it restarts the song, else it goes back one. */
export const previousAction = (posMs: number, index: number): 'restart' | 'previous' =>
  posMs > 3000 || index === 0 ? 'restart' : 'previous';
