import {act, renderHook} from '@testing-library/react-native';
import {HubError} from '../src/api/hub';
import {described, driveError, lanGate, libraryRows, loadDrive, openWith, searchDrive, useDrive} from '../src/drive/useDrive';
import {DriveEntry, DriveKind} from '../src/drive/titles';

const e = (path: string, kind: DriveKind, mtime = 1): DriveEntry => {
  const name = path.slice(path.lastIndexOf('/') + 1);
  return {path, name, parent: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '', kind, size: 1, mtime};
};
const reply = (status: number, body: unknown) =>
  Promise.resolve({status, json: async () => body, text: async () => (typeof body === 'string' ? body : JSON.stringify(body))});

test('waits for the LAN address up to the timeout, and loaded lists outlive a blank address', () => {
  expect(lanGate(null, false, false)).toBe('waiting');
  expect(lanGate(null, false, true)).toBe('lanOnly');
  expect(lanGate('http://h', false, true)).toBe('go');
  expect(lanGate(null, true, true)).toBe('go');
});

test('a player keeps the address it opened with', () => {
  const v = e('Films/A.mp4', 'video');
  let lanBase: string | null = 'http://lan-1';
  const opened = openWith(v, [v], lanBase);
  lanBase = null;
  expect(opened).toEqual({entry: v, row: [v], lanBase: 'http://lan-1'});
  expect(openWith(v, [v], lanBase)).toBeNull();
});

test('drive errors', () => {
  expect(driveError(new HubError('server', 'lanOnly', 403))).toEqual({kind: 'lanOnly', message: 'Only available on the home Wi-Fi'});
  expect(driveError(new HubError('server', 'drive not connected', 503))).toEqual({kind: 'notConnected', message: "The drive isn't connected"});
  expect(driveError(new HubError('server', 'Nope', 500))).toEqual({kind: 'other', message: 'Nope'});
  expect(driveError(new HubError('unreachable', 'unreachable'))).toEqual({kind: 'other', message: "That didn't reach the hub. Try again."});
});

test('library rows: order, filters, newest documents first, empty rows left out', () => {
  const by: Record<string, DriveEntry[]> = {
    video: [e('Films/A.mp4', 'video'), e('Show/Show.S01E01.mp4', 'video'), e('Show/Show.S01E02.mp4', 'video')],
    audio: [],
    image: [e('Films/poster.jpg', 'image'), e('Pics/beach.jpg', 'image')],
    pdf: [e('Docs/old.pdf', 'pdf', 1)],
    text: [e('Docs/new.md', 'text', 5), e('Show/series.json', 'text', 9), e('Films/film.json', 'text', 9)],
    other: [e('Films/A.srt', 'other')],
  };
  const series = [{folder: 'Show', title: 'Show', id: 'Show', episodes: by.video.slice(1).map((v, i) => ({season: 1, number: i + 1, title: null, entry: v}))}];
  const rows = libraryRows(k => by[k] ?? [], series);
  expect(rows.map(r => r.label)).toEqual(['Videos', 'Series', 'Photos', 'Documents']);
  expect(rows[0].cards.map(x => x.entry.path)).toEqual(['Films/A.mp4']);
  expect(rows[1].cards.map(x => x.series)).toEqual(series);
  expect(rows[2].cards.map(x => x.entry.name)).toEqual(['beach.jpg']);
  expect(rows[3].cards.map(x => x.entry.name)).toEqual(['new.md', 'old.pdf']);
  expect(libraryRows(() => [])).toEqual([]);
});

test('loads the six kinds from the shared scope and reads series.json with a 256 KB range', async () => {
  const eps = ['TV/Lost/a.mkv', 'TV/Lost/b.mkv'].map(p => e(p, 'video'));
  const json = JSON.stringify({title: 'Lost', seasons: [{season: 1, episodes: [{episode: 1, file: 'a.mkv'}, {episode: 2, file: 'b.mkv'}]}]});
  const f = jest.fn((url: string) => {
    if (url.includes('/api/drive/file')) return reply(206, json);
    if (url.includes('q=series.json')) return reply(200, {entries: [e('TV/Lost/series.json', 'text'), e('TV/Lost/not-series.json', 'text')]});
    if (url.includes('kind=video')) return reply(200, {entries: [...eps, e('Films/A.mp4', 'video')]});
    return reply(200, {entries: []});
  });
  (globalThis as any).fetch = f;
  const d = await loadDrive('http://h', 't');
  const urls = f.mock.calls.map(c => c[0] as string);
  for (const k of ['video', 'audio', 'image', 'pdf', 'text', 'other'])
    expect(urls).toContain(`http://h/api/drive/search?scope=shared&q=&kind=${k}&limit=${k === 'video' ? 1000 : 300}`);
  expect(urls).toContain('http://h/api/drive/search?scope=shared&q=series.json&kind=text&limit=200');
  const read = f.mock.calls.filter(c => (c[0] as string).includes('/api/drive/file')) as any[];
  expect(read.map(c => c[0])).toEqual(['http://h/api/drive/file?path=TV%2FLost%2Fseries.json']);
  expect(read[0][1].headers).toMatchObject({Range: 'bytes=0-262143', Authorization: 'Bearer t'});
  expect(d.series.map(s => s.title)).toEqual(['Lost']);
  expect(d.plain.map(v => v.path)).toEqual(['Films/A.mp4']);
  expect(d.byKind.video).toHaveLength(3);
});

test('film.json gives the films their descriptions, also when found by a search', async () => {
  const f = (url: string) => {
    if (url.includes('/api/drive/file')) return reply(206, JSON.stringify({films: [{file: 'A.mp4', description: 'A quiet film.'}]}));
    if (url.includes('q=film.json')) return reply(200, {entries: [e('Films/film.json', 'text')]});
    if (url.includes('kind=video')) return reply(200, {entries: [e('Films/A.mp4', 'video'), e('Films/B.mp4', 'video')]});
    return reply(200, {entries: []});
  };
  (globalThis as any).fetch = jest.fn(f);
  const d = await loadDrive('http://h', 't');
  expect(d.plain.map(v => v.description)).toEqual(['A quiet film.', undefined]);
  expect(described([e('Films/A.mp4', 'video')], d.byKind.video)[0].description).toBe('A quiet film.');
});

test('search: shared scope, limit 200, no kind, drops folders, subtitles, artwork and series.json', async () => {
  const f = jest.fn((_url: string) =>
    reply(200, {
      entries: [e('Lost', 'folder'), e('Lost/a.mkv', 'video'), e('Lost/a.srt', 'other'), e('Lost/poster.jpg', 'image'), e('Lost/series.json', 'text'), e('Lost/Film.json', 'text')],
    }),
  );
  (globalThis as any).fetch = f;
  expect((await searchDrive('http://h', 't', 'lost & found')).map(x => x.path)).toEqual(['Lost/a.mkv']);
  expect(f.mock.calls[0][0]).toBe('http://h/api/drive/search?scope=shared&q=lost%20%26%20found&limit=200');
});

test('Retry looks for the LAN address again, and loads once it is there', async () => {
  jest.useFakeTimers();
  try {
    (globalThis as any).fetch = jest.fn(() => reply(200, {entries: []}));
    let lanBase: string | null = null;
    const refreshLan = jest.fn();
    const {result, rerender} = renderHook(() => useDrive(lanBase, 't', refreshLan));
    await act(() => jest.advanceTimersByTimeAsync(4100));
    expect(result.current.error?.kind).toBe('lanOnly');
    act(() => result.current.retry());
    expect(refreshLan).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('waiting');
    lanBase = 'http://h';
    rerender(undefined);
    await act(() => jest.advanceTimersByTimeAsync(0));
    expect(result.current.status).toBe('ready');
  } finally {
    jest.useRealTimers();
  }
});
