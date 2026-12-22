import {cueAt, parseCues, pickSidecar, sidecars, subsChoice} from '../src/drive/subtitles';
import {DriveEntry, DriveKind} from '../src/drive/titles';

const e = (name: string, kind: DriveKind = 'other'): DriveEntry => ({path: `Films/${name}`, name, parent: 'Films', kind, size: 1, mtime: 0});
const v = (n: string) => e(n, 'video');

test('a lone video gets every srt and vtt, never sub or ass', () => {
  const out = sidecars('Movie.mkv', [v('Movie.mkv'), e('a.srt'), e('b.vtt'), e('c.sub'), e('d.ass'), e('notes.txt')]);
  expect(out.map(s => s.path)).toEqual(['Films/a.srt', 'Films/b.vtt']);
});

test('with several videos a subtitle must belong to the video', () => {
  const folder = [v('Movie.mkv'), v('Movie.2001.1080p.mkv'), v('Other.mkv'), e('Movie.en.srt'), e('Movie.2001.REPACK.EngHi.srt'), e('Movie.forced.en.srt'), e('Other.srt')];
  const a = sidecars('Movie.mkv', folder);
  expect(a.map(s => [s.path, s.label, s.lang])).toEqual([
    ['Films/Movie.en.srt', 'English', 'en'],
    ['Films/Movie.2001.REPACK.EngHi.srt', 'English (SDH)', 'en'], // also "Movie." + tags, as on Android
    ['Films/Movie.forced.en.srt', 'English (forced)', 'en'],
  ]);
  const b = sidecars('Movie.2001.1080p.mkv', folder);
  expect(b.map(s => [s.path, s.label])).toEqual([['Films/Movie.2001.REPACK.EngHi.srt', 'English (SDH)']]);
  expect(sidecars('Other.mkv', folder).map(s => s.path)).toEqual(['Films/Other.srt']);
});

test('no language: label is the base name, cut when longer than 28', () => {
  expect(sidecars('Movie.mkv', [v('Movie.mkv'), e('Movie.srt')])[0]).toMatchObject({lang: null, label: 'Movie'});
  const long = 'A'.repeat(28);
  expect(sidecars('x.mkv', [e(`${long}.srt`)])[0].label).toBe(long);
  expect(sidecars('x.mkv', [e(`${long}B.srt`)])[0].label).toBe(`${'A'.repeat(27)}…`);
});

test('language by three-letter code and by name', () => {
  const f = [v('M.mkv'), v('N.mkv'), e('M.hin.srt'), e('M.French.vtt')];
  expect(sidecars('M.mkv', f).map(s => s.label)).toEqual(['Hindi', 'French']);
});

test('parseCues: SRT with CRLF, BOM and tags', () => {
  const srt = '﻿1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Hello</i>\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\n{\\an8}Line one\r\nLine two\r\n';
  expect(parseCues(srt)).toEqual([{start: 1, end: 2.5, text: 'Hello'}, {start: 3, end: 4, text: 'Line one\nLine two'}]);
});

test('parseCues: VTT with header, short times, settings, notes and malformed blocks', () => {
  const vtt = 'WEBVTT\n\nNOTE hi\n\nintro\n00:01.000 --> 00:02.000 align:start\nHi\n\ngarbage block\n\n01:00:00.500 --> 01:00:01.000\nLate\n\n00:05.000 --> 00:04.000\n\n';
  expect(parseCues(vtt)).toEqual([{start: 1, end: 2, text: 'Hi'}, {start: 3600.5, end: 3601, text: 'Late'}]);
  expect(parseCues('')).toEqual([]);
});

test('cueAt', () => {
  const cues = parseCues('1\n00:00:01,000 --> 00:00:02,000\nHello\n');
  expect(cueAt(cues, 1.2)).toBe('Hello');
  expect(cueAt(cues, 1)).toBe('Hello');
  expect(cueAt(cues, 2)).toBeNull();
  expect(cueAt(cues, 0.5)).toBeNull();
});

test('the subtitle choice carries over like the Android TV', () => {
  const en = {path: 'a.en.srt', lang: 'en', label: 'English'};
  const none = {path: 'a.srt', lang: null, label: 'a'};
  expect(subsChoice(null)).toBe('off');
  expect(subsChoice(en)).toBe('en');
  expect(subsChoice(none)).toBe('on');
  expect(pickSidecar(null, [en, none])).toBeNull();
  expect(pickSidecar('off', [en, none])).toBeNull();
  expect(pickSidecar('en', [none, en])).toBe(en);
  expect(pickSidecar('on', [en, none])).toBe(none);
  expect(pickSidecar('fr', [en, none])).toBeNull();
});
