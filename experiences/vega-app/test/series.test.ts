import {detectSeries, episodeCode, episodeLabel, episodeOf, episodeTitle, isSeriesFile, parseFilmJson, parseSeriesJson, plainVideos, seasonsOf} from '../src/drive/series';
import {DriveEntry} from '../src/drive/titles';

const v = (path: string): DriveEntry => ({
  path, name: path.slice(path.lastIndexOf('/') + 1), parent: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '', kind: 'video', size: 1, mtime: 0,
});
const byPath = (l: DriveEntry[]) => new Map(l.map(e => [e.path, e]));

const lost = ['TV/Lost/Season 1/Lost.S01E01.mkv', 'TV/Lost/Season 1/Lost.S01E02.mkv', 'TV/Lost/Season 2/Lost.S02E01.mkv'].map(v);
const JSON_LOST = '{"title":"Lost","seasons":[{"season":1,"episodes":[{"episode":1,"file":"Season 1/Lost.S01E01.mkv","title":"Pilot"},{"episode":2,"file":"Season 1/Lost.S01E02.mkv"}]}]}';

describe('episodeOf', () => {
  test('finds season and episode', () => {
    expect(episodeOf('Lost.S01E02.mkv')).toEqual([1, 2]);
    expect(episodeOf('lost s1e2')).toEqual([1, 2]);
    expect(episodeOf('Show 1x02.mp4')).toEqual([1, 2]);
    expect(episodeOf('Show_S10E113.mkv')).toEqual([10, 113]);
  });
  test('rejects look-alikes', () => {
    expect(episodeOf('Movie.1080p.mkv')).toBeNull();
    expect(episodeOf('Mass1x02')).toBeNull();
    expect(episodeOf('S01E0123')).toBeNull();
    expect(episodeOf('1920x1080 clip.mp4')).toBeNull();
    expect(episodeOf('Bless1e2.mkv')).toBeNull();
  });
});

describe('parseSeriesJson', () => {
  const path = 'TV/Lost/series.json';
  test('reads titles, labels and the id', () => {
    const s = parseSeriesJson(JSON_LOST, path, byPath(lost))!;
    expect(s.title).toBe('Lost');
    expect(s.id).toBe('TV/Lost');
    expect(s.folder).toBe('TV/Lost');
    expect(s.episodes.map(episodeLabel)).toEqual(['Pilot', 'Episode 2']);
    expect(episodeCode(s.episodes[1])).toBe('S1 E2');
    expect(seasonsOf(s)).toEqual([1]);
  });
  test('a BOM-prefixed file parses the same', () => {
    expect(parseSeriesJson('﻿' + JSON_LOST, path, byPath(lost))).toEqual(parseSeriesJson(JSON_LOST, path, byPath(lost)));
  });
  test('skips absolute, parent and unknown files; sorts; specials last', () => {
    const json = JSON.stringify({seasons: [
      {season: 0, episodes: [{episode: 1, file: 'Season 1/Lost.S01E01.mkv'}]},
      {season: 2, episodes: [{episode: 1, file: 'Season 2/Lost.S02E01.mkv'}]},
      {season: 1, episodes: [
        {episode: 2, file: 'Season 1/Lost.S01E02.mkv'},
        {episode: 1, file: './Season 1/Lost.S01E01.mkv'},
        {episode: 3, file: 'Season 1/gone.mkv'},
        {episode: 4, file: '../x.mkv'},
        {episode: 5, file: '/abs.mkv'},
      ]},
    ]});
    const s = parseSeriesJson(json, path, byPath(lost))!;
    expect(s.episodes.map(e => [e.season, e.number])).toEqual([[1, 1], [1, 2], [2, 1], [0, 1]]);
  });
  test('null title falls back to the cleaned folder name', () => {
    const json = '{"title":null,"seasons":[{"season":1,"episodes":[{"episode":1,"file":"Season 1/Lost.S01E01.mkv"}]}]}';
    expect(parseSeriesJson(json, path, byPath(lost))!.title).toBe('Lost');
  });
  test('nothing playable or invalid JSON gives null', () => {
    expect(parseSeriesJson(null, path, byPath(lost))).toBeNull();
    expect(parseSeriesJson('{not json', path, byPath(lost))).toBeNull();
    expect(parseSeriesJson('{"seasons":"nope"}', path, byPath(lost))).toBeNull();
    expect(parseSeriesJson('{"seasons":[{"season":1,"episodes":[{"episode":1,"file":"none.mkv"}]}]}', path, byPath(lost))).toBeNull();
  });
  test('one season of 101 long-named episodes, files relative to the folder', () => {
    const name = (n: number) => `Chronologically LOST HD - ${String(n).padStart(3, '0')} - Nov 20-21 2004 (Day 60 to 61).mkv`;
    const vids = Array.from({length: 101}, (_, i) => v(`TV/Chronologically LOST/${name(i + 1)}`));
    const json = JSON.stringify({title: 'Chronologically LOST', seasons: [{season: 1, episodes: vids.map((_, i) => ({episode: i + 1, file: name(i + 1)}))}]});
    const s = parseSeriesJson(json, 'TV/Chronologically LOST/series.json', byPath(vids))!;
    expect(s.episodes).toHaveLength(101);
    expect(s.episodes[52].entry.name).toBe(name(53));
    expect(seasonsOf(s)).toEqual([1]);
  });
});

describe('detectSeries', () => {
  test('under a season folder the show is the folder above', () => {
    const found = detectSeries([...lost, v('Films/Film.2001.mkv'), v('Clips/one.S01E01.mkv')], []);
    expect(found).toHaveLength(1);
    expect(found[0].id).toBe('TV/Lost');
    expect(found[0].title).toBe('Lost');
    expect(found[0].episodes.map(e => [e.season, e.number])).toEqual([[1, 1], [1, 2], [2, 1]]);
    expect(episodeLabel(found[0].episodes[0])).toBe('Episode 1');
  });
  test('Shows/Office', () => {
    const l = ['Shows/Office/Season 1/The.Office.S01E01.mkv', 'Shows/Office/Season 1/The.Office.S01E02.mkv'].map(v);
    const [s] = detectSeries(l, []);
    expect([s.id, s.title]).toEqual(['Shows/Office', 'Office']);
  });
  test('loose shows in one folder are separate series', () => {
    const l = ['TV/Show.A.S01E01.mkv', 'TV/Show.A.S01E02.mkv', 'TV/Show.B.S01E01.mkv', 'TV/Show.B.S01E02.mkv'].map(v);
    expect(detectSeries(l, []).map(s => s.id)).toEqual(['TV|show a', 'TV|show b']);
  });
  test('a single episode stays plain', () => {
    expect(detectSeries([v('TV/Show.A.S01E01.mkv')], [])).toEqual([]);
  });
  test('series.json folders are never grouped by name; json first, then sorted by title', () => {
    const js = parseSeriesJson(JSON_LOST, 'TV/Lost/series.json', byPath(lost))!;
    const extra = v('TV/Lost/Season 3/Lost.S03E01.mkv');
    const other = ['Z/Zed.S01E01.mkv', 'Z/Zed.S01E02.mkv', 'A/Able.S01E01.mkv', 'A/Able.S01E02.mkv'].map(v);
    const all = detectSeries([...lost, extra, ...other], [js]);
    expect(all.map(s => s.title)).toEqual(['Lost', 'Able', 'Zed']);
    expect(all[0].episodes).toHaveLength(2);
  });
  test('plainVideos removes every episode path', () => {
    const films = [v('Films/Film.2001.mkv')];
    const all = detectSeries([...lost, ...films], []);
    expect(plainVideos([...lost, ...films], all).map(e => e.path)).toEqual(['Films/Film.2001.mkv']);
  });
  test('cleans folder names like titles', () => {
    const l = ['The.Office.US.2005.720p/Season 1/a.S01E01.mkv', 'The.Office.US.2005.720p/Season 1/a.S01E02.mkv'].map(v);
    expect(detectSeries(l, [])[0].title).toBe('The Office US (2005)');
  });
});

test('isSeriesFile', () => {
  expect(isSeriesFile('Series.JSON')).toBe(true);
  expect(isSeriesFile('my-series.json')).toBe(false);
});

describe('descriptions', () => {
  const v = (path: string): any => ({path, name: path.slice(path.lastIndexOf('/') + 1), parent: '', kind: 'video', size: 1, mtime: 0});

  test('series.json can describe the series and each episode', () => {
    const json = JSON.stringify({title: 'Lost', description: ' On an island. ', seasons: [{season: 1, episodes: [
      {episode: 1, file: 'a.mkv', description: 'They crash.'}, {episode: 2, file: 'b.mkv', description: 7}]}]});
    const s = parseSeriesJson(json, 'Lost/series.json', new Map(['Lost/a.mkv', 'Lost/b.mkv'].map(p => [p, v(p)])))!;
    expect(s.description).toBe('On an island.');
    expect(s.episodes.map(e => e.description)).toEqual(['They crash.', null]);
    expect(episodeTitle(s, s.episodes[0]).description).toBe('They crash.');
  });

  test('film.json describes films by their file, only inside its own folder', () => {
    const films = [{file: 'A.mkv', description: 'A film.'}, {file: 'x/B.mkv', description: 'Another.'}, {file: '../C.mkv', description: 'Out'}, {file: '/D.mkv', description: 'Out'}, {file: 'E.mkv'}, null];
    expect([...parseFilmJson(JSON.stringify({films}), 'Movies/film.json')]).toEqual([['Movies/A.mkv', 'A film.'], ['Movies/x/B.mkv', 'Another.']]);
    expect([...parseFilmJson(JSON.stringify({films: [films[0]]}), 'film.json')]).toEqual([['A.mkv', 'A film.']]);
    for (const bad of [null, '{', 'null', '{"films":3}']) expect(parseFilmJson(bad, 'film.json').size).toBe(0);
  });
});
