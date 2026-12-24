import {cardId, filesOf, pickIn, recentlyAdded, Row} from '../src/drive/library';
import {Series} from '../src/drive/series';
import {DriveEntry} from '../src/drive/titles';

const v = (path: string, mtime = 0): DriveEntry => ({
  path, name: path.slice(path.lastIndexOf('/') + 1), parent: path.slice(0, path.lastIndexOf('/')), kind: 'video', size: 1, mtime,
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
    expect(filesOf(recent.cards)).toEqual([a, b]);
    const at = (rows: Row[], row: string, path: string) => pickIn(rows, {row, path});
    expect(at([recent, shows], 'recent', 'tv/Lost')).toEqual({row: recent, card: recent.cards[1]});
    expect(at([recent, shows], 'series', 'tv/Lost')).toEqual({row: shows, card: shows.cards[0]});
    expect(at([recent, shows], 'recent', 'b.mkv')).toEqual({row: recent, card: recent.cards[2]});
    expect(pickIn([recent, shows], null)).toEqual({row: recent, card: recent.cards[0]});
    expect(at([recent, shows], 'continue', 'a.mkv')).toEqual({row: recent, card: recent.cards[0]});
    expect(at([shows], 'recent', 'gone.mkv')).toEqual({row: shows, card: shows.cards[0]});
  });
});
