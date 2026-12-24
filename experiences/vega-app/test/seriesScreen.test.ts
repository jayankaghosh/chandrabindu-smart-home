import React from 'react';
import {FlatList, ScrollView, StyleSheet} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';

const mockStore: Record<string, string> = {};
jest.mock(
  '@amazon-devices/react-native-async-storage__async-storage',
  () => ({
    getItem: async (k: string) => mockStore[k] ?? null,
    setItem: async (k: string, v: string) => {
      mockStore[k] = v;
    },
    removeItem: async () => {},
    getAllKeys: async () => Object.keys(mockStore),
    multiGet: async (ks: string[]) => ks.map(k => [k, mockStore[k] ?? null]),
  }),
  {virtual: true},
);
const mockPlayer = jest.fn((_p: any) => null);
jest.mock('../src/drive/VideoPlayer', () => ({VideoPlayer: (p: any) => mockPlayer(p)}));
jest.mock('../src/drive/Home', () => ({Backdrop: () => null, Fade: () => null}));
/** What the hub knows from other devices. */
let mockHub: {films: object; series: object} = {films: {}, series: {}};
jest.mock('../src/api/hub', () => ({
  ...jest.requireActual('../src/api/hub'),
  request: async (_b: string, _p: string, o: any) => ({films: {...o.body.films, ...mockHub.films}, series: {...o.body.series, ...mockHub.series}}),
}));

import {resumeKey, seriesKey, set} from '../src/api/storage';
import {seasonInfo, SeriesScreen} from '../src/drive/SeriesScreen';

const episodes: any[] = [1, 2].flatMap(season =>
  Array.from({length: 12}, (_, i) => {
    const path = `Lost/S${season}E${i + 1}.mkv`;
    return {season, number: i + 1, title: null, description: `About ${season}x${i + 1}.`, entry: {path, name: path.slice(5), parent: 'Lost', kind: 'video', size: 1, mtime: 0}};
  }),
);
const series: any = {folder: 'Lost', id: 'Lost', title: 'Lost', year: 2004, description: 'On an island.', episodes};
const session: any = {address: 'http://h', lanBase: 'http://h', token: 't', hubId: 'h1', username: 'mia', role: 'user'};
beforeEach(() => {
  for (const k of Object.keys(mockStore)) delete mockStore[k];
  mockPlayer.mockClear();
  mockHub = {films: {}, series: {}};
});
async function show(props: object = {}) {
  const spies = {onClose: jest.fn(), onRate: jest.fn()};
  const view = render(React.createElement(SeriesScreen, {series, session, ratings: {}, ...spies, ...props}));
  await act(async () => {});
  return {view, ...spies};
}
const watched = (path: string, pos: number, dur = 1000000) =>
  Promise.all([set(resumeKey('h1', 'mia', path), `${pos}:${dur}:5`), set(seriesKey('h1', 'mia', 'Lost'), `${pos}:${dur}:5:${path}`)]);

test('the series and its episodes are described, and every season is in one list', async () => {
  const {view} = await show();
  expect(view.getByText('On an island.')).toBeTruthy();
  expect(view.getByText('About 1x1.')).toBeTruthy();
  expect(view.getByText('Play S1 E1')).toBeTruthy();
  expect(view.UNSAFE_getByType(FlatList).props.data).toHaveLength(24);
  // The seasons scroll in the room that is left, so many of them never push the rest away.
  expect(StyleSheet.flatten(view.UNSAFE_getAllByType(ScrollView).find(s => s.props.style)!.props.style)).toMatchObject({flex: 1});
});

test('a season moves the list to its first episode, and an episode moves the season along', async () => {
  const {view} = await show();
  const list = view.UNSAFE_getByType(FlatList);
  const scroll = jest.spyOn(list.instance as any, 'scrollToOffset');
  fireEvent(view.getByLabelText('Season 2'), 'focus', {});
  const row = list.props.getItemLayout!(episodes, 11);
  expect(scroll).toHaveBeenLastCalledWith({offset: row.offset, animated: false});
  // Coming back to it from an episode leaves the list alone.
  scroll.mockClear();
  fireEvent(view.getByLabelText('Season 2'), 'focus', {});
  expect(scroll).not.toHaveBeenCalled();
  fireEvent(view.getByLabelText(/^2\. Episode 2/), 'focus', {});
  fireEvent(view.getByLabelText('Season 2'), 'focus', {});
  expect(scroll).toHaveBeenCalledTimes(2);
});

test('Resume carries on with the episode left off, and the season says how many are seen', async () => {
  await watched('Lost/S1E1.mkv', 990000);
  await watched('Lost/S1E2.mkv', 400000);
  const {view} = await show();
  expect(view.getByText('1 of 12 watched')).toBeTruthy();
  expect(view.getByText('12 episodes')).toBeTruthy();
  fireEvent.press(view.getByLabelText(/^Resume S1 E2/));
  expect(mockPlayer.mock.lastCall![0]).toMatchObject({entry: episodes[1].entry, startAtMs: 400000});
});

test('an episode picked on Home plays at once and closes straight back', async () => {
  await watched('Lost/S1E2.mkv', 400000);
  const {onClose} = await show({playNow: episodes[1]});
  expect(mockPlayer.mock.lastCall![0]).toMatchObject({entry: episodes[1].entry, startAtMs: 400000});
  act(() => mockPlayer.mock.lastCall![0].onClose(episodes[1].entry));
  expect(onClose).toHaveBeenCalled();
});

test('closing the player lands on the episode watched last', async () => {
  const {view, onClose} = await show();
  fireEvent.press(view.getByLabelText(/^Play S1 E1/));
  act(() => mockPlayer.mock.lastCall![0].onClose(episodes[13].entry));
  expect(onClose).not.toHaveBeenCalled();
  const preferred = view.UNSAFE_root.findAll(x => typeof x.type === 'string' && x.props.hasTVPreferredFocus === true);
  expect(preferred.map(x => x.props['aria-label'] ?? x.props.accessibilityLabel)).toEqual([expect.stringMatching(/^2\. Episode 2/)]);
});

test('Like rates the series, and again takes it back', async () => {
  const a = await show();
  fireEvent.press(a.view.getByLabelText('Like'));
  expect(a.onRate).toHaveBeenCalledWith('Lost', 1);
  const b = await show({ratings: {Lost: 1}});
  fireEvent.press(b.view.getByLabelText('Liked'));
  expect(b.onRate).toHaveBeenCalledWith('Lost', 0);
});

test('season 0 is called Specials', async () => {
  const special = {...episodes[0], season: 0, entry: {...episodes[0].entry, path: 'Lost/S0E1.mkv'}};
  const {view} = await show({series: {...series, episodes: [...episodes, special]}});
  expect(view.getByLabelText('Specials')).toBeTruthy();
  expect(view.queryByText('Season 0')).toBeNull();
  expect(seasonInfo([special], {})).toBe('1 episode');
});

test('an episode left off on another device resumes here, and is kept on this one', async () => {
  await watched('Lost/S1E1.mkv', 500000);
  mockHub = {films: {'Lost/S2E3.mkv': '600000:1000000:9'}, series: {Lost: '600000:1000000:9:Lost/S2E3.mkv'}};
  const {view} = await show();
  fireEvent.press(view.getByLabelText(/^Resume S2 E3/));
  expect(mockPlayer.mock.lastCall![0]).toMatchObject({entry: {path: 'Lost/S2E3.mkv'}, startAtMs: 600000});
  expect(mockStore[seriesKey('h1', 'mia', 'Lost')]).toBe('600000:1000000:9:Lost/S2E3.mkv');
});
