// Subtitle files next to a video, and their cues. Port of Subtitles.kt matching; the app draws the cues itself.
// shortcut: ass/ssa files are not shown, only the ones inside an MKV (mkv/feed.ts); add them here if people keep such files
import type {Track} from './mkv/mkv';
import {DriveEntry} from './titles';

/** A subtitle to choose: a file, or with `track` one inside the film. */
export interface Sidecar {track?: Track; path: string; lang: string | null; label: string}
export interface Cue {start: number; end: number; text: string}

// shortcut: language names come from a fixed table of common languages, use Intl.DisplayNames if Hermes ships it
const LANG_TABLE: [string, string, string, string?][] = [
  ['en', 'eng', 'English'], ['hi', 'hin', 'Hindi'], ['bn', 'ben', 'Bengali'], ['ta', 'tam', 'Tamil'], ['te', 'tel', 'Telugu'],
  ['ml', 'mal', 'Malayalam'], ['kn', 'kan', 'Kannada'], ['mr', 'mar', 'Marathi'], ['gu', 'guj', 'Gujarati'], ['pa', 'pan', 'Punjabi'],
  ['ur', 'urd', 'Urdu'], ['es', 'spa', 'Spanish'], ['fr', 'fra', 'French', 'fre'], ['de', 'deu', 'German', 'ger'], ['it', 'ita', 'Italian'],
  ['pt', 'por', 'Portuguese'], ['nl', 'nld', 'Dutch', 'dut'], ['sv', 'swe', 'Swedish'], ['ru', 'rus', 'Russian'], ['pl', 'pol', 'Polish'],
  ['tr', 'tur', 'Turkish'], ['ar', 'ara', 'Arabic'], ['ja', 'jpn', 'Japanese'], ['ko', 'kor', 'Korean'], ['zh', 'zho', 'Chinese', 'chi'],
];
const LANGS = new Map<string, string>();
const NAMES = new Map<string, string>();
for (const [two, three, name, alt] of LANG_TABLE) {
  for (const k of [two, three, name.toLowerCase(), alt]) if (k) LANGS.set(k, two);
  NAMES.set(two, name);
}

/** "en" or "eng" -> "English"; null for one not in the table. */
export const languageName = (code: string | null) => NAMES.get(LANGS.get(code?.split('-')[0].toLowerCase() ?? '') ?? '') ?? null;

/** Names for the sounds or subtitles inside a film. Their own titles often say little ("DTS @ 1.5 mbps"), so only a commentary's counts. */
export function trackLabels(tracks: Track[]): string[] {
  const names = tracks.map((t, i) => {
    const lang = languageName(t.lang) ?? `Track ${i + 1}`;
    return /comment/i.test(t.name) ? `${lang}, commentary` : /sdh/i.test(t.name) ? `${lang} (SDH)` : /forced/i.test(t.name) ? `${lang} (forced)` : lang;
  });
  return names.map((n, i) => {
    const same = names.slice(0, i).filter(x => x === n).length;
    return same ? `${n} ${same + 1}` : n;
  });
}

/** The subtitles inside a film, as choices. */
export function insideSubs(tracks: Track[]): Sidecar[] {
  const labels = trackLabels(tracks);
  return tracks.map((track, i) => ({track, path: `#${track.no}`, lang: LANGS.get(track.lang?.split('-')[0].toLowerCase() ?? '') ?? null, label: labels[i]}));
}

const YEAR = /^(19|20)\d\d$/;
const SEP = /[._\- ]+/;
const SDH = new Set(['hi', 'sdh', 'cc']);

const ext = (name: string) => { const d = name.lastIndexOf('.'); return d > 0 ? name.slice(d + 1).toLowerCase() : null; };
const base = (name: string) => { const d = name.lastIndexOf('.'); return d > 0 ? name.slice(0, d) : name; };
const tokens = (s: string) => s.split(SEP).filter(t => t);

/** "Mulholland.Drive.2001.REPACK" -> [mulholland, drive, 2001]: up to the first year, or null without one. */
function stem(b: string): string[] | null {
  const t = tokens(b.toLowerCase());
  const y = t.findIndex((x, i) => i > 0 && YEAR.test(x));
  return y < 0 ? null : t.slice(0, y + 1);
}

/** The .srt and .vtt files in `folder` that subtitle `videoName`, in folder order. The only video in a folder gets them all. */
export function sidecars(videoName: string, folder: DriveEntry[]): Sidecar[] {
  const video = base(videoName);
  const alone = folder.filter(f => f.kind === 'video').length <= 1;
  const videoStem = stem(video);
  const out: Sidecar[] = [];
  for (const f of folder) {
    const x = ext(f.name);
    if (x !== 'srt' && x !== 'vtt') continue;
    const b = base(f.name);
    const tagged = b.toLowerCase() === video.toLowerCase() || (b.length > video.length + 1 && b.toLowerCase().startsWith(`${video.toLowerCase()}.`));
    if (!alone && !tagged) {
      const s = stem(b);
      if (!videoStem || !s || s.join(' ') !== videoStem.join(' ')) continue;
    }
    out.push(describe(f.path, b, tagged ? video.length : null));
  }
  return out;
}

/** Language and flags from the name: the part after the video's name, else after the year, else all of it. */
function describe(path: string, b: string, after: number | null): Sidecar {
  const all = tokens(b);
  const yi = all.findIndex(t => YEAR.test(t));
  const rest = after !== null ? tokens(b.slice(after)) : yi > 0 ? all.slice(yi + 1) : all;
  const toks = rest.flatMap(t => t.split(/(?<=[a-z])(?=[A-Z])/)).map(t => t.toLowerCase());
  let lang: string | null = null;
  let sdh = false;
  for (const t of toks) {
    if (lang === null) lang = t.length >= 2 ? LANGS.get(t) ?? null : null;
    else if (SDH.has(t)) sdh = true;
  }
  const label = lang
    ? NAMES.get(lang) + (sdh || toks.includes('sdh') ? ' (SDH)' : '') + (toks.includes('forced') ? ' (forced)' : '')
    : b.length > 28 ? `${b.slice(0, 27)}…` : b;
  return {path, lang, label};
}

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
const seconds = (s: string): number | null => {
  const m = TIME.exec(s);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(`0.${m[4]}`) : null;
};

/** SRT and WebVTT. Blocks without a valid timing line, or with no text, are skipped. */
export function parseCues(text: string): Cue[] {
  const cues: Cue[] = [];
  for (const block of text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/)) {
    const lines = block.split('\n');
    const i = lines.findIndex(l => l.includes('-->'));
    if (i < 0) continue;
    const [a, b] = lines[i].split('-->');
    const start = seconds(a);
    const end = seconds(b);
    const body = lines.slice(i + 1).join('\n').replace(/<[^>]*>/g, '').replace(/\{\\[^}]*}/g, '').trim();
    if (start === null || end === null || end < start || !body) continue;
    cues.push({start, end, text: body});
  }
  return cues;
}

/** The text showing at `t` seconds (start inclusive, end exclusive), or null. */
export function cueAt(cues: Cue[], t: number): string | null {
  return cues.find(c => t >= c.start && t < c.end)?.text ?? null;
}

/** The `drive-subs` value for a choice: off, its language, or `on` for a file with none. */
export const subsChoice = (s: Sidecar | null) => (s ? s.lang ?? 'on' : 'off');

/** The last choice carried over to this film: nothing for off, else the first file with that language (`on`: with none). */
export function pickSidecar(choice: string | null, list: Sidecar[]): Sidecar | null {
  if (!choice || choice === 'off') return null;
  return list.find(s => s.lang === (choice === 'on' ? null : choice)) ?? null;
}
