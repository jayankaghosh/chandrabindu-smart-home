import React from 'react';
import {FlatList, Image, ScrollView, StyleSheet, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {act, fireEvent, render} from '@testing-library/react-native';

jest.mock(
  '@amazon-devices/react-native-async-storage__async-storage',
  () => ({getItem: async () => null, setItem: async () => {}, removeItem: async () => {}, getAllKeys: async () => [], multiGet: async () => []}),
  {virtual: true},
);
let mockFolder: any[] = [];
jest.mock('../src/drive/useFolder', () => ({loadFolder: async () => mockFolder}));
afterEach(() => {
  mockFolder = [];
});

import {DriveAuth} from '../src/drive/Card';
import {Library} from '../src/drive/Library';
import {Backdrop, nextLayers, Theatre, TheatreBackdrop} from '../src/drive/Theatre';

const v = (path: string, mtime: number): any => ({path, name: path.slice(path.lastIndexOf('/') + 1), parent: 'Films', kind: 'video', size: 1, mtime});
const long = v('Films/The.Extraordinary.Voyage.of.the.Midnight.Lighthouse.Keepers.2019.mp4', 9);
const plain = [long, v('Films/B.mp4', 5)];
const lost: any = {folder: 'TV/Lost', id: 'TV/Lost', title: 'Lost', episodes: [{season: 1, number: 1, title: null, entry: v('TV/Lost/S01E01.mkv', 7)}]};
const flat = (x: any): any => StyleSheet.flatten(x) ?? {};

async function theatre(props: object = {}) {
  const spies = {onHero: jest.fn(), onOpen: jest.fn(), onOpenSeries: jest.fn()};
  const drive: any = {plain, series: [lost]};
  const view = render(React.createElement(Theatre, {drive, hubId: 'h', username: 'mia', restore: null, ...spies, ...props}));
  await act(async () => {});
  return {view, ...spies};
}

test('one whole row fits under the top bar and a two-line title, and every row is exactly that tall', async () => {
  const {view} = await theatre();
  const column = view.UNSAFE_getAllByType(ScrollView).find(x => !x.props.horizontal)!;
  const page = flat(column.props.style).height;
  const label = view.getByText('Recently added');
  const rows = view.UNSAFE_getAllByType(View).filter(x => flat(x.props.style).height === page);
  expect(rows.length).toBeGreaterThanOrEqual(3);

  const line = (size: number) => Math.ceil(size * 1.3);
  const cards = flat(view.UNSAFE_getAllByType(FlatList)[0].props.contentContainerStyle);
  // Label, gap, room for the ring, the picture, its title line, room again.
  const above = flat(label.props.style).height + 10 + cards.paddingVertical;
  expect(above + (220 * 9) / 16 + 8 + line(16) + cards.paddingVertical).toBeLessThanOrEqual(page);
  // The ring and the growth stay inside that room.
  expect(3 * 1.05 + ((220 * 9) / 16) * 0.025).toBeLessThan(cards.paddingVertical);

  const title = flat(view.getAllByText(/Extraordinary/)[0].props.style);
  const topBar = 27 + Math.max(line(32), 4 * 2 + 2 + 18 + line(15), line(18) + 22) + 18;
  const hero = 2 * title.lineHeight + 10 + line(17) + 10 + 4 + line(18) + 20;
  expect(topBar + hero + page).toBeLessThanOrEqual(540 - 27);
});

test('the focused film or series is described, and three lines of it still leave the row whole', async () => {
  const about = {...plain[1], mtime: 20, description: 'A quiet film.'};
  const {view} = await theatre({drive: {plain: [about], series: [{...lost, description: 'On an island.'}]}, restore: {row: 'series', path: 'TV/Lost'}});
  const text = flat(view.getByText('On an island.').props.style);
  const title = view.getAllByText('Lost')[0];
  expect(title.props.numberOfLines).toBe(1);
  const line = (size: number) => Math.ceil(size * 1.3);
  const hero = flat(title.props.style).lineHeight + 10 + line(17) + 10 + 3 * text.lineHeight + 10 + 4 + line(18) + 20;
  expect(27 + 48 + 18 + hero + 208).toBeLessThanOrEqual(540 - 27);
  expect((await theatre({drive: {plain: [about], series: []}})).view.getByText('A quiet film.')).toBeTruthy();
});

test('the title and backdrop follow focus after 300 ms, for a series in Recently added too', async () => {
  jest.useFakeTimers();
  const {view, onHero, onOpenSeries} = await theatre();
  expect(onHero.mock.calls.map(c => c[0].entry)).toEqual([long]);
  const card = view.getAllByLabelText('Lost')[0];
  fireEvent(card, 'focus', {});
  act(() => jest.advanceTimersByTime(299));
  expect(onHero).toHaveBeenCalledTimes(1);
  act(() => jest.advanceTimersByTime(2));
  expect(onHero.mock.calls[1][0].series).toBe(lost);
  fireEvent.press(view.getByLabelText('Episodes'));
  expect(onOpenSeries.mock.calls[0][0]).toBe(lost);
  expect(onOpenSeries.mock.calls[0][1].key).toBe('recent');
  jest.useRealTimers();
});

test('after a series closes, focus and the title go straight back to its card in Recently added', async () => {
  const {view, onHero} = await theatre({restore: {row: 'recent', path: 'TV/Lost'}});
  expect(onHero.mock.calls.map(c => c[0].series)).toEqual([lost]);
  const preferred = view.UNSAFE_root.findAll(x => typeof x.type === 'string' && x.props.hasTVPreferredFocus === true);
  expect(preferred.map(x => x.props['aria-label'] ?? x.props.accessibilityLabel)).toEqual(['Lost']);
});

test('a new card goes over the last one shown, and one that never showed is dropped', () => {
  const [a, b, c] = ['a', 'b', 'c'].map(p => ({entry: v(p, 1)}));
  expect(nextLayers([], a)).toEqual([{card: a, shown: false}]);
  expect(nextLayers([{card: a, shown: true}], b)).toEqual([{card: a, shown: true}, {card: b, shown: false}]);
  expect(nextLayers([{card: a, shown: true}, {card: b, shown: false}], c)).toEqual([{card: a, shown: true}, {card: c, shown: false}]);
  expect(nextLayers([{card: a, shown: true}, {card: b, shown: false}], a)).toEqual([{card: a, shown: true}]);
});

test('one full-size picture at a time, a tall one hung from the top, all with the Bearer header', async () => {
  const at = (card: any) =>
    React.createElement(DriveAuth.Provider, {value: {lanBase: 'http://h', token: 't'}}, React.createElement(TheatreBackdrop, {card}));
  const view = render(at({entry: plain[0]}));
  await act(async () => {});
  const pics = () => view.UNSAFE_getAllByType(Image).filter(i => (i.props.source as any).uri);
  const full = () => pics().filter(i => (i.props.source as any).uri.includes('size=backdrop'));
  expect(full()).toHaveLength(1);
  expect(pics().every(i => (i.props.source as any).headers.Authorization === 'Bearer t')).toBe(true);
  act(() => full()[0].props.onLoad({nativeEvent: {source: {width: 1000, height: 1500}}}));
  expect(flat(full()[0].props.style)).toMatchObject({top: 0, width: '100%', aspectRatio: 1000 / 1500, opacity: 1});
  view.rerender(at({entry: plain[1]}));
  await act(async () => {});
  expect(full()).toHaveLength(1);
  expect((full()[0].props.source as any).uri).toContain('B.mp4');
});

describe("artwork comes as the hub's 1280-wide copy, else the file, else a frame of the film", () => {
  const FILE = 'http://h/api/drive/file?path=Films%2Ffanart.jpg';
  const COPY = 'http://h/api/drive/thumb?path=Films%2Ffanart.jpg&size=backdrop';
  const FRAME = 'http://h/api/drive/thumb?path=Films%2FB.mp4&size=backdrop';
  const show = async (child: React.ReactElement) => {
    mockFolder = [{path: 'Films/fanart.jpg', name: 'fanart.jpg', parent: 'Films', kind: 'image', size: 1, mtime: 0}];
    const view = render(React.createElement(DriveAuth.Provider, {value: {lanBase: 'http://h', token: 't'}}, child));
    await act(async () => {});
    const full = () => view.UNSAFE_queryAllByType(Image).filter(i => /size=backdrop|drive\/file/.test((i.props.source as any).uri));
    return {uris: () => full().map(i => (i.props.source as any).uri), fail: () => act(() => full()[0].props.onError())};
  };
  it.each([
    ['Theatre', () => React.createElement(TheatreBackdrop, {card: {entry: plain[1]}})],
    ['a series', () => React.createElement(Backdrop, {entry: plain[1], color: '#000', style: null})],
  ])('%s', async (_n, make) => {
    const {uris, fail} = await show(make());
    expect(uris()).toEqual([COPY]);
    fail();
    expect(uris()).toEqual([FILE]);
    fail();
    expect(uris()).toEqual([FRAME]);
    fail();
    expect(uris()).toEqual([]);
  });
});

test.each([true, false])('each row is its own focus group that remembers its last card (Theatre: %s)', paged => {
  const rows: any[] = ['a', 'b'].map(key => ({key, label: key, cards: plain.map(entry => ({entry}))}));
  const view = render(React.createElement(Library, {rows, restore: null, onOpen: () => {}, onSeries: () => {}, paged}));
  const groups = view.UNSAFE_getAllByType(TVFocusGuideView);
  expect(groups.map(g => [g.props.autoFocus, g.findAllByType(FlatList).length])).toEqual([[true, 1], [true, 1]]);
  expect(groups.every(g => !!g.props.trapFocusRight === paged)).toBe(true);
});

test('a row leads back to the card focused in it, also one that got the focus when a film closed', () => {
  const {setDestinations} = require('@amazon-devices/react-native-kepler');
  const rows: any[] = [{key: 'a', label: 'a', cards: plain.map(entry => ({entry}))}];
  const view = render(React.createElement(Library, {rows, restore: {row: 'a', path: plain[1].path}, onOpen: () => {}, onSeries: () => {}, paged: true}));
  const card = {};
  fireEvent(view.getByLabelText('B'), 'focus', {currentTarget: card});
  expect(setDestinations.mock.lastCall[0][0]).toBe(card);
});
