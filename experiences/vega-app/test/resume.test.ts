import {clock, continueWatching, formatResume, formatSeries, inProgress, isFinished, parseResume, parseSeries, playLabel, previousAction, progressAction, seekStep, seekTarget, seriesResume, shouldOffer} from '../src/drive/resume';
import {detectSeries} from '../src/drive/series';
import {DriveEntry} from '../src/drive/titles';

const v = (path: string): DriveEntry => ({
  path, name: path.slice(path.lastIndexOf('/') + 1), parent: path.slice(0, path.lastIndexOf('/')), kind: 'video', size: 1, mtime: 0,
});
const files = ['TV/Lost/Season 1/Lost.S01E01.mkv', 'TV/Lost/Season 1/Lost.S01E02.mkv', 'TV/Lost/Season 2/Lost.S02E01.mkv', 'TV/Lost/Season 2/Lost.S02E02.mkv'].map(v);
const [lost] = detectSeries(files, []);
const at = (i: number) => files[i].path;

test('shouldOffer', () => {
  expect(shouldOffer(29999, 100000)).toBe(false);
  expect(shouldOffer(30000, 100000)).toBe(true);
  expect(shouldOffer(95000, 100000)).toBe(false);
  expect(shouldOffer(40000, 0)).toBe(false);
});

test('resume strings and clock', () => {
  expect(parseResume('40000:100000')).toEqual({pos: 40000, dur: 100000, at: 0});
  expect(parseResume(formatResume(1, 2, 3))).toEqual({pos: 1, dur: 2, at: 3});
  expect(parseResume('a:b:c')).toBeNull();
  expect(parseResume('1')).toBeNull();
  expect(parseResume('1:2:3:4')).toBeNull();
  expect(clock(2480000)).toBe('41:20');
  expect(clock(3723000)).toBe('1:02:03');
});

test('progressAction', () => {
  expect(progressAction(0, 0, false)).toBe('skip');
  expect(progressAction(40000, 100000, true)).toBe('skip');
  expect(progressAction(40000, 100000, false)).toBe('write');
  expect(progressAction(98000, 100000, false)).toBe('write');
  expect(progressAction(9000, 100000, false)).toBe('delete');
});

test('series progress string keeps a colon path', () => {
  const p = {path: 'TV/Lost: Pilot.mkv', pos: 1, dur: 2, at: 3};
  expect(parseSeries(formatSeries(p))).toEqual(p);
  expect(parseSeries('1:2:3:')).toBeNull();
  expect(parseSeries('x:2:3:p')).toBeNull();
});

test('isFinished', () => {
  expect(isFinished({path: 'p', pos: 95, dur: 100, at: 0})).toBe(true);
  expect(isFinished({path: 'p', pos: 94, dur: 100, at: 0})).toBe(false);
  expect(isFinished({path: 'p', pos: 5, dur: 0, at: 0})).toBe(false);
});

describe('seriesResume and playLabel', () => {
  const p = (i: number, pos: number, dur = 100000) => ({path: at(i), pos, dur, at: 9});
  test('unfinished stays on the episode', () => {
    expect(seriesResume(lost, p(1, 40000))).toEqual({episode: lost.episodes[1], at: 40000});
  });
  test('finished goes to the next, across seasons', () => {
    expect(seriesResume(lost, p(1, 99000))).toEqual({episode: lost.episodes[2], at: 0});
  });
  test('finished last episode, gone path, no progress', () => {
    expect(seriesResume(lost, p(3, 99000))).toBeNull();
    expect(seriesResume(lost, {path: 'gone.mkv', pos: 1, dur: 2, at: 0})).toBeNull();
    expect(seriesResume(lost, undefined)).toBeNull();
  });
  test('labels', () => {
    expect(playLabel(lost, p(2, 751000, 2000000))).toBe('Resume S2 E1, 12:31');
    expect(playLabel(lost, p(1, 99000))).toBe('Play S2 E1');
    expect(playLabel(lost)).toBe('Play');
  });
});

test('inProgress is newest first and skips nothing-to-resume', () => {
  const [a, b] = [lost, {...lost, id: 'other', episodes: lost.episodes.slice(0, 1)}];
  const saved = {
    [a.id]: formatSeries({path: at(0), pos: 40000, dur: 100000, at: 5}),
    other: formatSeries({path: at(0), pos: 40000, dur: 100000, at: 8}),
  };
  expect(inProgress(saved, [a, b]).map(x => x.series.id)).toEqual(['other', a.id]);
  saved.other = formatSeries({path: at(0), pos: 99000, dur: 100000, at: 8});
  expect(inProgress(saved, [a, b]).map(x => x.series.id)).toEqual([a.id]);
});

test('continueWatching', () => {
  const saved = {
    [at(0)]: formatResume(40000, 100000, 1),
    [at(1)]: formatResume(50000, 100000, 7),
    [at(2)]: formatResume(99000, 100000, 9),
    'gone.mkv': formatResume(40000, 100000, 9),
    [at(3)]: 'junk',
  };
  expect(continueWatching(saved, files).map(e => e.path)).toEqual([at(1), at(0)]);
});

test('seek', () => {
  expect(seekStep(0)).toBe(10000);
  expect(seekStep(1)).toBe(0);
  expect(seekStep(4)).toBe(30000);
  expect(seekTarget(5000, 60000, -10000)).toBe(0);
  expect(seekTarget(55000, 60000, 10000)).toBe(60000);
  expect(seekTarget(5000, 0, 10000)).toBe(15000);
});

test('previousAction', () => {
  expect(previousAction(3001, 2)).toBe('restart');
  expect(previousAction(3000, 2)).toBe('previous');
  expect(previousAction(0, 0)).toBe('restart');
});
