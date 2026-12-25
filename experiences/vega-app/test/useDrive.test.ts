import {act, renderHook} from '@testing-library/react-native';
import {HubError} from '../src/api/hub';
import {driveError, lanGate, loadDrive, openWith, useDrive, useTaste} from '../src/drive/useDrive';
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

test('reads the library file and four lists from the shared scope, and leaves out what belongs to a film', async () => {
  const lists: Record<string, DriveEntry[]> = {
    video: [e('Films/A.mp4', 'video')],
    audio: [e('Songs/a.mp3', 'audio')],
    image: [e('Films/poster.jpg', 'image'), e('Library/pictures/a.jpg', 'image'), e('Pics/beach.jpg', 'image')],
    text: [e('Docs/new.md', 'text'), e('Films/film.json', 'text'), e('Library/library.json', 'text'), e('Films/A.srt', 'text')],
  };
  const f = jest.fn((url: string, _o?: any) =>
    url.includes('/api/drive/file') ? reply(206, {films: [{file: 'Films/A.mp4', title: 'Alpha'}]}) : reply(200, {entries: lists[/kind=(\w+)/.exec(url)![1]]}),
  );
  (globalThis as any).fetch = f;
  const d = await loadDrive('http://h', 't');
  expect(f).toHaveBeenCalledTimes(5);
  const read = f.mock.calls.find(c => c[0].includes('/file'))!;
  expect(read[0]).toBe('http://h/api/drive/file?path=Library%2Flibrary.json');
  expect(read[1].headers).toMatchObject({Range: expect.stringMatching(/^bytes=0-/), Authorization: 'Bearer t'});
  expect(f.mock.calls.filter(c => c[0].includes('/search')).every(c => c[0].includes('scope=shared') && c[0].includes('limit=1000'))).toBe(true);
  expect(d.library.plain[0].title).toBe('Alpha');
  expect([d.audio, d.image, d.text].map(l => l.map(x => x.name))).toEqual([['a.mp3'], ['beach.jpg'], ['new.md']]);
});

test('a list longer than one part is loaded to its end, and an older hub gives only the first', async () => {
  const films = Array.from({length: 2500}, (_, i) => e(`Films/${i}.mkv`, 'video'));
  const hub = (total: boolean) => {
    const f = jest.fn((url: string) => {
      if (url.includes('/file')) return reply(404, {});
      const at = total ? Number(/offset=(\d+)/.exec(url)![1]) : 0;
      const all = url.includes('kind=video') ? films : [];
      return reply(200, {entries: all.slice(at, at + 1000), ...(total && {total: all.length})});
    });
    (globalThis as any).fetch = f;
    return f;
  };
  const f = hub(true);
  expect((await loadDrive('http://h', 't')).library.plain).toHaveLength(2500);
  expect(f.mock.calls.filter(c => c[0].includes('kind=video')).map(c => /offset=(\d+)/.exec(c[0])![1])).toEqual(['0', '1000', '2000']);
  hub(false);
  expect((await loadDrive('http://h', 't')).library.plain).toHaveLength(1000);
});

test('without a library file the films still load, under their file names', async () => {
  (globalThis as any).fetch = jest.fn((url: string) => (url.includes('/file') ? reply(404, {error: 'Not found'}) : reply(200, {entries: url.includes('kind=video') ? [e('A.mp4', 'video')] : []})));
  expect((await loadDrive('http://h', 't')).library.plain.map(x => x.path)).toEqual(['A.mp4']);
});

describe('taste', () => {
  const T = {ratings: {a: 1}, suggested: ['b'], wanted: []};
  test('asks again and waits only when new titles are due, and keeps a rating given meanwhile', async () => {
    let late: (r: any) => void = () => {};
    const f = jest.fn((url: string, o: any) => {
      if (o?.method === 'PUT') return reply(200, {...T, ratings: {a: 1, c: -1}});
      return url.includes('wait=1') ? new Promise<any>(r => (late = r)) : reply(200, {...T, due: true});
    });
    (globalThis as any).fetch = f;
    const {result} = renderHook(() => useTaste('http://h', 't'));
    await act(async () => {});
    expect(result.current.taste.suggested).toEqual(['b']);
    await act(() => result.current.rate('c', -1));
    expect(JSON.parse(f.mock.calls.find(c => c[1]?.method === 'PUT')![1].body)).toEqual({id: 'c', rating: -1});
    const wanted = [{title: 'Heat', year: 1995, kind: 'film', why: 'Tense.'}];
    await act(async () => late(await reply(200, {...T, wanted})));
    expect(result.current.taste).toMatchObject({ratings: {a: 1, c: -1}, wanted});
  });
  test('an older hub suggests nothing, and off the home Wi-Fi a rating says so', async () => {
    (globalThis as any).fetch = jest.fn(() => reply(404, {}));
    const {result, rerender} = renderHook(({lan}: {lan: string | null}) => useTaste(lan, 't'), {initialProps: {lan: 'http://h' as string | null}});
    await act(async () => {});
    expect(result.current.taste).toEqual({ratings: {}, suggested: [], wanted: []});
    rerender({lan: null});
    await expect(result.current.rate('a', 1)).rejects.toThrow('home Wi-Fi');
  });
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
