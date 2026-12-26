import React from 'react';
import {AppState} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';

const mockStore: Record<string, string> = {};
jest.mock(
  '@amazon-devices/react-native-async-storage__async-storage',
  () => ({
    getItem: async (k: string) => mockStore[k] ?? null,
    setItem: async (k: string, v: string) => void (mockStore[k] = v),
    removeItem: async () => {},
    getAllKeys: async () => Object.keys(mockStore),
    multiGet: async (ks: string[]) => ks.map(k => [k, mockStore[k] ?? null]),
  }),
  {virtual: true},
);
const mockPlayer = jest.fn((_p: any) => null);
jest.mock('../src/drive/VideoPlayer', () => ({VideoPlayer: (p: any) => mockPlayer(p)}));
const mockToast = jest.fn();
jest.mock('../src/ui/Toast', () => ({useToast: () => mockToast}));

import {typed} from '../src/drive/Search';
import {DriveScreen} from '../src/drive/DriveScreen';
import {useRemoteRoot} from '../src/tv/keys';

/** The app's listener for the remote, which every hold needs. */
const Remote = ({children}: any) => {
  useRemoteRoot();
  return children;
};

const e = (path: string, kind: string) => ({path, name: path.slice(path.lastIndexOf('/') + 1), parent: path.split('/').slice(0, -1).join('/'), kind, size: 1, mtime: 1});
const LISTS: Record<string, any[]> = {
  video: [e('Swan/s.mp4', 'video'), e('Menu/m.mkv', 'video'), e('Lost/S01E01.mkv', 'video'), e('Lost/S01E02.mkv', 'video'), e('Family/VID_1.mp4', 'video')],
  audio: [],
  image: [e('Pics/beach.jpg', 'image')],
  text: [],
};
const LIB = {films: [{file: 'Swan/s.mp4', title: 'Black Swan', genres: ['Thriller'], keywords: ['ballet']}, {file: 'Menu/m.mkv', title: 'The Menu', genres: ['Thriller']}], series: []};
const json = (body: unknown, status = 200) => Promise.resolve({status, json: async () => body, text: async () => JSON.stringify(body)});
const put = jest.fn();
beforeEach(() => {
  jest.useFakeTimers();
  for (const k of Object.keys(mockStore)) delete mockStore[k];
  [put, mockPlayer, mockToast].forEach(f => f.mockClear());
  (globalThis as any).fetch = jest.fn((url: string, o: any) => {
    if (url.includes('/taste')) {
      if (o?.method === 'PUT') put(JSON.parse(o.body));
      return json({ratings: o?.method === 'PUT' ? {'Swan/s.mp4': 1} : {}, suggested: [], wanted: []});
    }
    if (url.includes('library.json')) return json(LIB, 206);
    if (url.includes('/file')) return json({}, 404);
    return json({entries: LISTS[/kind=(\w+)/.exec(url)?.[1] ?? ''] ?? []});
  });
});
afterEach(() => jest.useRealTimers());

const kepler = require('@amazon-devices/react-native-kepler');
async function drive() {
  const spies = {onHome: jest.fn(), onExit: jest.fn()};
  const session: any = {address: 'http://h', lanBase: 'http://h', token: 't', hubId: 'h1', username: 'mia', role: 'user'};
  const view = render(React.createElement(Remote, null, React.createElement(DriveScreen, {session, refreshLan: () => {}, ...spies})));
  await act(() => jest.advanceTimersByTimeAsync(400));
  const pick = async (label: string) => {
    fireEvent.press(view.getByLabelText(label));
    await act(() => jest.advanceTimersByTimeAsync(10));
  };
  /** A card: Select counts on its release. */
  const select = async (label: string) => {
    fireEvent(view.getAllByLabelText(label)[0], 'focus', {});
    act(() => kepler.sendKey('select', 0));
    act(() => kepler.sendKey('select', 1));
    await act(() => jest.advanceTimersByTimeAsync(10));
  };
  return {view, pick, select, ...spies};
}

test('the menu lists films and series and no other files, and no folder name shows on Home', async () => {
  const {view, onHome, pick} = await drive();
  for (const l of ['Search', 'Home', 'Films', 'Series', 'Home Control']) expect(view.getByLabelText(l)).toBeTruthy();
  for (const l of ['Videos', 'Photos', 'Music', 'Text files', 'VID 1']) expect(view.queryByLabelText(l)).toBeNull();
  expect(view.getAllByText('Thriller').length).toBeGreaterThan(0);
  expect(view.queryByText('Swan')).toBeNull();
  await pick('Home Control');
  expect(onHome).toHaveBeenCalled();
});

test('Right in the menu goes back to the card it was opened from', async () => {
  const {view} = await drive();
  const node = {requestTVFocus: jest.fn()};
  fireEvent(view.getAllByLabelText('The Menu')[0], 'focus', {currentTarget: node});
  fireEvent(view.getByLabelText('Home'), 'focus', {currentTarget: {}});
  act(() => kepler.sendKey('right', 0));
  expect(node.requestTVFocus).toHaveBeenCalled();
});

test('Films is laid out like Home, plays the films in order, and closes back onto the film', async () => {
  const {view, pick, select} = await drive();
  await pick('Films');
  expect(view.getByText('All films')).toBeTruthy();
  expect(view.getByText('Hold Select to like or dislike')).toBeTruthy();
  await select('The Menu');
  expect(mockPlayer.mock.lastCall![0].row.map((x: any) => x.path)).toEqual(['Swan/s.mp4', 'Menu/m.mkv']);
  act(() => mockPlayer.mock.lastCall![0].onClose({path: 'Menu/m.mkv'}));
  await act(() => jest.advanceTimersByTimeAsync(10));
  const preferred = view.UNSAFE_root.findAll(x => typeof x.type === 'string' && x.props.hasTVPreferredFocus === true);
  expect(preferred.map(x => x.props['aria-label'] ?? x.props.accessibilityLabel)).toEqual(['The Menu']);
});

test('a drive with only own videos says there are no films, and still has its menu', async () => {
  const was = LISTS.video;
  LISTS.video = [e('Family/VID_1.mp4', 'video')];
  const {view} = await drive();
  LISTS.video = was;
  expect(view.getByText('No films yet')).toBeTruthy();
  expect(view.getByLabelText('Home Control')).toBeTruthy();
});

test('search narrows as the letters are picked', async () => {
  const {view, pick} = await drive();
  await pick('Search');
  for (const l of ['b', 'a', 'l', 'l']) await pick(l);
  expect(view.getByLabelText(/^Black Swan/)).toBeTruthy();
  expect(view.queryByLabelText(/^The Menu/)).toBeNull();
  for (const l of ['x', 'x']) await pick(l);
  expect(view.getByText('Nothing on the drive matches that')).toBeTruthy();
});

test('Search with AI asks the hub, and what it finds joins the results', async () => {
  const {view, pick} = await drive();
  await pick('Search');
  expect(view.queryByLabelText('Search with AI')).toBeNull();
  for (const l of ['z', 'o', 'e']) await pick(l);
  expect(view.getByText('Nothing on the drive matches that')).toBeTruthy();
  const plain = (globalThis as any).fetch;
  let answer = json({ids: ['Menu/m.mkv'], words: ['zoe', 'zoe kravitz']});
  const asked = jest.fn();
  (globalThis as any).fetch = jest.fn((url: string, o: any) => (url.endsWith('/ai-search') ? (asked(o.method, JSON.parse(o.body)), answer) : plain(url, o)));
  await pick('Search with AI');
  expect(asked).toHaveBeenCalledWith('POST', {q: 'zoe'});
  expect(view.getByLabelText(/^The Menu/)).toBeTruthy();
  expect(mockToast).toHaveBeenCalledWith('Found 1');
  answer = json({error: 'Turn on AI features in Settings first'}, 503);
  await pick('Search with AI');
  expect(mockToast).toHaveBeenLastCalledWith('Turn on AI features in Settings first');
  expect(view.getByLabelText(/^The Menu/)).toBeTruthy();
});

test('the keyboard', () => {
  expect(['a', 'Space', 'Space', 'b'].reduce(typed, '')).toBe('a b');
  expect(typed('', 'Space')).toBe('');
  expect(typed('ab', 'Delete')).toBe('a');
  expect(typed('ab', 'Clear')).toBe('');
});

test('holding Select offers Like, which is saved on the hub', async () => {
  const {view} = await drive();
  fireEvent(view.getAllByLabelText('Black Swan')[0], 'focus', {});
  act(() => kepler.sendKey('select', 0));
  await act(() => jest.advanceTimersByTimeAsync(700));
  expect(view.getByLabelText('Like')).toBeTruthy();
  // The hold's own release presses nothing.
  fireEvent.press(view.getByLabelText('Like'));
  expect(put).not.toHaveBeenCalled();
  act(() => kepler.sendKey('select', 1));
  await act(() => jest.advanceTimersByTimeAsync(300));
  fireEvent.press(view.getByLabelText('Like'));
  await act(() => jest.advanceTimersByTimeAsync(100));
  expect(put).toHaveBeenCalledWith({id: 'Swan/s.mp4', rating: 1});
  expect(mockToast).toHaveBeenCalledWith('Liked');
  expect(mockPlayer).not.toHaveBeenCalled();
});

test('a film taken out of Continue watching leaves the row, and the hub hears of it; the others have no such choice', async () => {
  let films: Record<string, string> = {'Swan/s.mp4': '600000:7200000:9'};
  const plain = (globalThis as any).fetch;
  (globalThis as any).fetch = jest.fn((url: string, o: any) => {
    if (!url.endsWith('/places')) return plain(url, o);
    films = {...films, ...JSON.parse(o.body).films};
    return json({films, series: {}});
  });
  const {view} = await drive();
  const hold = async (label: string) => {
    fireEvent(view.getAllByLabelText(label)[0], 'focus', {});
    act(() => kepler.sendKey('select', 0));
    await act(() => jest.advanceTimersByTimeAsync(700));
    act(() => kepler.sendKey('select', 1));
    await act(() => jest.advanceTimersByTimeAsync(300));
    fireEvent(view.getAllByLabelText(label)[0], 'blur', {});
  };
  await hold('The Menu');
  expect(view.queryByLabelText('Remove from Continue watching')).toBeNull();
  fireEvent.press(view.getByLabelText('Close'));
  await act(() => jest.advanceTimersByTimeAsync(100));
  await hold('Black Swan');
  fireEvent.press(view.getByLabelText('Remove from Continue watching'));
  await act(() => jest.advanceTimersByTimeAsync(400));
  expect(films['Swan/s.mp4']).toMatch(/^0:0:\d+$/);
  expect(view.queryByText('Continue watching')).toBeNull();
  expect(view.getAllByLabelText('Black Swan').length).toBeGreaterThan(0);
  expect(mockToast).toHaveBeenCalledWith('Removed from Continue watching');
  expect(put).not.toHaveBeenCalled();
});

test('coming back to the app shows what was watched on another device meanwhile', async () => {
  let change: (s: any) => void = () => {};
  const on = jest.spyOn(AppState, 'addEventListener').mockImplementation((_n, f: any) => ((change = f), {remove: () => {}} as any));
  let films = {};
  const plain = (globalThis as any).fetch;
  (globalThis as any).fetch = jest.fn((url: string, o: any) => (url.endsWith('/places') ? json({films, series: {}}) : plain(url, o)));
  const {view} = await drive();
  expect(view.queryByText('Continue watching')).toBeNull();
  films = {'Swan/s.mp4': '600000:7200000:9'};
  act(() => change('background'));
  act(() => change('active'));
  await act(() => jest.advanceTimersByTimeAsync(400));
  expect(view.getByText('Continue watching')).toBeTruthy();
  on.mockRestore();
});
