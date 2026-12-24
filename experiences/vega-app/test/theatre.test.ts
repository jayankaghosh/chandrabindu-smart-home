import {Episode, episodeTitle, nextEpisode, Series, seriesInfo} from '../src/drive/series';
import {playLabel, seriesBadge} from '../src/drive/resume';
import {cardId, filesOf, pickIn, recentlyAdded, Row, theatreRows} from '../src/drive/useDrive';
import {DriveEntry} from '../src/drive/titles';

const v = (path: string, mtime = 0): DriveEntry => ({
  path, name: path.slice(path.lastIndexOf('/') + 1), parent: path.slice(0, path.lastIndexOf('/')), kind: 'video', size: 1, mtime,
});
const ep = (season: number, number: number, title: string | null = null): Episode => ({season, number, title, entry: v(`TV/Lost/S${season}E${number}.mkv`)});
// Already in series order: specials (season 0) last.
const lost: Series = {folder: 'TV/Lost', title: 'Lost', id: 'TV/Lost', episodes: [ep(1, 1, 'Pilot'), ep(1, 2), ep(2, 1), ep(0, 1)]};
const one: Series = {folder: 'TV/One', title: 'One', id: 'TV/One', episodes: [ep(1, 1)]};

test('series info names seasons only when there are several', () => {
  expect(seriesInfo(lost)).toBe('3 seasons  ·  4 episodes');
  expect(seriesInfo(one)).toBe('1 episode');
});

test('the next episode crosses seasons, specials come last, then nothing', () => {
  expect(nextEpisode(lost, lost.episodes[1].entry.path)).toBe(lost.episodes[2]);
  expect(nextEpisode(lost, lost.episodes[2].entry.path)).toBe(lost.episodes[3]);
  expect(nextEpisode(lost, lost.episodes[3].entry.path)).toBeNull();
  expect(nextEpisode(lost, 'nope')).toBeNull();
});

test('player title', () => {
  expect(episodeTitle(lost, lost.episodes[3])).toEqual({name: 'Lost', episode: {code: 'Special 1', long: 'Special 1', label: 'Episode 1'}});
  expect(episodeTitle(lost, lost.episodes[0])).toEqual({name: 'Lost', episode: {code: 'S1 E1', long: 'Season 1, episode 1', label: 'Pilot'}});
});

test('series card badge: the episode to resume, the next one after a finished one, else the info', () => {
  const at = (path: string, pos: number) => ({path, pos, dur: 1000, at: 1});
  expect(seriesBadge(lost, null)).toBe('3 seasons  ·  4 episodes');
  expect(seriesBadge(lost, at(lost.episodes[1].entry.path, 400))).toBe('S1 E2');
  expect(seriesBadge(lost, at(lost.episodes[1].entry.path, 960))).toBe('Next: S2 E1');
  expect(seriesBadge(lost, at(lost.episodes[2].entry.path, 960))).toBe('Next: Special 1');
  expect(playLabel(lost, at(lost.episodes[3].entry.path, 400))).toBe('Resume Special 1, 0:00');
  expect(seriesBadge(lost, at(lost.episodes[3].entry.path, 960))).toBe('3 seasons  ·  4 episodes');
});

test('theatre rows: continue watching, recently added, series, then one per top folder', () => {
  const films = [v('Movies/A.mp4'), v('Movies/B.mp4'), v('mia/C.mp4'), v('Root.mp4')];
  const saved = {'Movies/A.mp4': '60000:100000:1', 'mia/C.mp4': '60000:100000:5', 'Movies/B.mp4': '99000:100000:9'};
  const started = {'TV/Lost': `400:1000:3:${lost.episodes[0].entry.path}`, 'TV/One': `990:1000:3:${one.episodes[0].entry.path}`};
  const rows = theatreRows(films, [lost, one], saved, started);
  expect(rows.map(r => [r.key, r.label])).toEqual([
    ['continue', 'Continue watching'],
    ['recent', 'Recently added'],
    ['series', 'Series'],
    ['folder/mia', 'mia'],
    ['folder/Movies', 'Movies'],
  ]);
  const ids = (r: Row) => r.cards.map(cardId);
  // Last watched first, films and series together; B is nearly done and One finished its only episode, so neither is offered.
  expect(ids(rows[0])).toEqual(['mia/C.mp4', 'TV/Lost', 'Movies/A.mp4']);
  expect(ids(rows[1])).toEqual(['Movies/A.mp4', 'Movies/B.mp4', 'mia/C.mp4', 'Root.mp4', 'TV/Lost', 'TV/One']);
  expect(ids(rows[2])).toEqual(['TV/Lost', 'TV/One']);
  expect(ids(rows[4])).toEqual(['Movies/A.mp4', 'Movies/B.mp4']);
});

test('a series watched last comes first in Continue watching, before every film', () => {
  const saved = {'Movies/A.mp4': '60000:100000:5'};
  const started = {'TV/Lost': `400:1000:9:${lost.episodes[0].entry.path}`};
  expect(theatreRows([v('Movies/A.mp4')], [lost], saved, started)[0].cards.map(cardId)).toEqual(['TV/Lost', 'Movies/A.mp4']);
});

test('theatre rows: only the first 30 are recent, and empty rows are left out', () => {
  const many = Array.from({length: 40}, (_, i) => v(`Movies/F${i}.mp4`));
  const rows = theatreRows(many, [], {}, {});
  expect(rows.map(r => r.key)).toEqual(['recent', 'folder/Movies']);
  expect(rows[0].cards).toHaveLength(30);
});

describe('recently added', () => {
  const show = (title: string, ...mtimes: number[]): Series => ({
    folder: `tv/${title}`, id: `tv/${title}`, title,
    episodes: mtimes.map((m, i) => ({season: 1, number: i + 1, title: null, entry: v(`tv/${title}/S01E0${i + 1}.mkv`, m)})),
  });
  const ids = (films: DriveEntry[], series: Series[], limit = 30) => recentlyAdded(films, series, limit).map(cardId);

  test('mixes films and series, newest first', () => {
    expect(ids([v('a.mkv', 50), v('b.mkv', 20)], [show('Old', 10), show('Lost', 30)])).toEqual(['a.mkv', 'tv/Lost', 'b.mkv', 'tv/Old']);
  });

  test('a series is one card, dated by its newest episode wherever that sits', () => {
    expect(ids([v('a.mkv', 50)], [show('Lost', 1, 90, 2)])).toEqual(['tv/Lost', 'a.mkv']);
  });

  test('films and series share the limit', () => {
    const films = Array.from({length: 30}, (_, i) => v(`f${30 - i}.mkv`, (30 - i) * 10));
    const got = ids(films, [show('New', 295), show('Older', 5)]);
    expect(got).toHaveLength(30);
    expect(got.slice(0, 3)).toEqual(['f30.mkv', 'tv/New', 'f29.mkv']);
    expect(got[29]).toBe('f2.mkv');
  });

  test('ties keep the given order, films first', () => {
    expect(ids([v('b.mkv', 5), v('a.mkv', 5)], [show('Z', 5), show('A', 5)])).toEqual(['b.mkv', 'a.mkv', 'tv/Z', 'tv/A']);
  });

  test('either side may be empty', () => {
    expect(ids([], [show('Lost', 1)])).toEqual(['tv/Lost']);
    expect(ids([v('a.mkv', 1)], [])).toEqual(['a.mkv']);
    expect(ids([], [])).toEqual([]);
  });

  test('a mixed row plays only its files, and a pick follows the card in its own row, else the first card', () => {
    const [a, b, sr] = [v('a.mkv', 50), v('b.mkv', 20), show('Lost', 30)];
    const recent: Row = {key: 'recent', label: 'Recently added', cards: recentlyAdded([a, b], [sr], 30)};
    const shows: Row = {key: 'series', label: 'Series', cards: [{entry: sr.episodes[0].entry, series: sr}]};
    expect(filesOf(recent)).toEqual([a, b]);
    const at = (rows: Row[], row: string, path: string) => pickIn(rows, {row, path});
    expect(at([recent, shows], 'recent', 'tv/Lost')).toEqual({row: recent, card: recent.cards[1]});
    expect(at([recent, shows], 'series', 'tv/Lost')).toEqual({row: shows, card: shows.cards[0]});
    expect(at([recent, shows], 'recent', 'b.mkv')).toEqual({row: recent, card: recent.cards[2]});
    expect(pickIn([recent, shows], null)).toEqual({row: recent, card: recent.cards[0]});
    expect(at([recent, shows], 'continue', 'a.mkv')).toEqual({row: recent, card: recent.cards[0]});
    expect(at([shows], 'recent', 'gone.mkv')).toEqual({row: shows, card: shows.cards[0]});
  });
});
