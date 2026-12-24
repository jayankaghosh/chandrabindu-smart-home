import {detectSeries, episodeCode, episodeLabel, episodeOf, episodeTitle, isSeriesFile, nextEpisode, plainVideos, seriesInfo, Series} from '../src/drive/series';
import {DriveEntry} from '../src/drive/titles';

const v = (path: string): DriveEntry => ({
  path, name: path.slice(path.lastIndexOf('/') + 1), parent: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '', kind: 'video', size: 1, mtime: 0,
});
const lost = ['TV/Lost/Season 1/Lost.S01E01.mkv', 'TV/Lost/Season 1/Lost.S01E02.mkv', 'TV/Lost/Season 2/Lost.S02E01.mkv'].map(v);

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
  test('listed folders are never grouped by name; listed first, then by title', () => {
    const listed: Series = {folder: 'TV/Lost', id: 'TV/Lost', title: 'Lost', episodes: lost.slice(0, 2).map((entry, i) => ({season: 1, number: i + 1, title: null, entry}))};
    const other = ['Z/Zed.S01E01.mkv', 'Z/Zed.S01E02.mkv', 'A/Able.S01E01.mkv', 'A/Able.S01E02.mkv'].map(v);
    const all = detectSeries([...lost, v('TV/Lost/Season 3/Lost.S03E01.mkv'), ...other], [listed]);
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

describe('an episode list', () => {
  const ep = (season: number, number: number, title: string | null = null) => ({season, number, title, entry: v(`TV/Lost/S${season}E${number}.mkv`), description: 'They crash.'});
  // Already in series order: specials (season 0) last.
  const show: Series = {folder: 'TV/Lost', title: 'Lost', id: 'TV/Lost', episodes: [ep(1, 1, 'Pilot'), ep(1, 2), ep(2, 1), ep(0, 1)]};

  test('info names seasons only when there are several', () => {
    expect(seriesInfo(show)).toBe('3 seasons, 4 episodes');
    expect(seriesInfo({...show, episodes: show.episodes.slice(0, 1)})).toBe('1 episode');
  });
  test('the next episode crosses seasons, specials come last, then nothing', () => {
    const next = (i: number) => nextEpisode(show, show.episodes[i].entry.path);
    expect([next(1), next(2), next(3)]).toEqual([show.episodes[2], show.episodes[3], null]);
    expect(nextEpisode(show, 'nope')).toBeNull();
  });
  test('player title', () => {
    expect(episodeTitle(show, show.episodes[3]).episode).toEqual({code: 'Special 1', long: 'Special 1', label: 'Episode 1'});
    expect(episodeTitle(show, show.episodes[0])).toMatchObject({name: 'Lost', description: 'They crash.', episode: {code: 'S1 E1', long: 'Season 1, episode 1', label: 'Pilot'}});
    expect(episodeCode(show.episodes[1])).toBe('S1 E2');
  });
});
