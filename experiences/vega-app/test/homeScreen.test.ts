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

import {DriveAuth} from '../src/drive/art';
import {Card} from '../src/drive/Card';
import {Backdrop, Home, nextLayers} from '../src/drive/Home';
import {NO_TASTE, parseLibrary} from '../src/drive/library';
import {PAGE, Rows} from '../src/drive/Rows';
import {useRemoteRoot} from '../src/tv/keys';

/** The app's listener for the remote, which every hold needs. */
const Remote = ({children}: any) => {
  useRemoteRoot();
  return children;
};

const v = (path: string, mtime: number): any => ({path, name: path.slice(path.lastIndexOf('/') + 1), parent: 'Films', kind: 'video', size: 1, mtime});
const plain = [v('Films/A.mp4', 9), v('Films/B.mp4', 5)];
const files = [...plain, v('Lost/S01E01.mkv', 7), v('Lost/S01E02.mkv', 7)];
const LIB = {
  films: [{file: 'Films/A.mp4', title: 'Alpha', year: 2019, genres: ['Drama'], description: 'A quiet film.'}, {file: 'Films/B.mp4', title: 'Beta', genres: ['Drama']}],
  series: [{folder: 'Lost', title: 'Lost', description: 'On an island.', genres: ['Mystery'], seasons: [{season: 1, episodes: [1, 2].map(n => ({episode: n, file: `Lost/S01E0${n}.mkv`}))}]}],
};
const library = parseLibrary(JSON.stringify(LIB), files);
const flat = (x: any): any => StyleSheet.flatten(x) ?? {};

async function home(props: object = {}) {
  const spies = {onHero: jest.fn(), onOpen: jest.fn(), held: jest.fn(), onFocus: jest.fn()};
  const view = render(React.createElement(Remote, null, React.createElement(Home, {page: 'home', library, taste: NO_TASTE, session: {address: 'http://h', lanBase: null, token: 't', hubId: 'h', username: 'mia', role: 'user'}, restore: null, ...spies, onHold: () => spies.held, ...props})));
  await act(async () => {});
  return {view, ...spies};
}

test('one whole row and the words above it fit the screen', async () => {
  const {view} = await home();
  const hero = flat(view.UNSAFE_getAllByType(View).find(x => flat(x.props.style).width === 560)!.props.style);
  const lines = ['Alpha', '2019  ·  Drama', 'A quiet film.', 'Hold Select to like or dislike'].map(t => view.getAllByText(t)[0]);
  const height = lines.reduce((n, t) => n + flat(t.props.style).lineHeight * (t.props.numberOfLines ?? 1), hero.gap * 3);
  expect(hero.paddingTop + height).toBeLessThanOrEqual(hero.height);
  const column = view.UNSAFE_getAllByType(ScrollView).find(x => !x.props.horizontal)!;
  expect(hero.height + flat(column.props.style).height).toBe(540);
  // The name, a standing poster and room for the ring, in one row's height.
  const cards = flat(view.UNSAFE_getAllByType(FlatList)[0].props.contentContainerStyle);
  expect(28 + 180 + 2 * cards.paddingVertical).toBeLessThanOrEqual(PAGE);
});

test('the words and the picture follow focus after 300 ms; Select opens the card, holding it does not', async () => {
  jest.useFakeTimers();
  const {view, onHero, onOpen, held} = await home();
  expect(onHero.mock.calls.map(c => c[0].entry.path)).toEqual(['Films/A.mp4']);
  const lost = view.getAllByLabelText('Lost')[0];
  fireEvent(lost, 'focus', {});
  act(() => jest.advanceTimersByTime(299));
  expect(onHero).toHaveBeenCalledTimes(1);
  act(() => jest.advanceTimersByTime(2));
  expect(onHero.mock.calls[1][0].series.id).toBe('Lost');
  expect(view.getByText('On an island.')).toBeTruthy();
  const {sendKey} = require('@amazon-devices/react-native-kepler');
  act(() => sendKey('select', 0));
  act(() => jest.advanceTimersByTime(700));
  expect(held.mock.calls[0][1]).toBe('hold');
  act(() => sendKey('select', 1));
  expect(onOpen).not.toHaveBeenCalled();
  act(() => sendKey('select', 0));
  act(() => sendKey('select', 1));
  expect(onOpen.mock.calls[0][0].series.id).toBe('Lost');
  jest.useRealTimers();
});

test('after a series closes, focus and the title go straight back to its card in Recently added', async () => {
  const {view, onHero} = await home({restore: {row: 'recent', path: 'Lost', series: 'Lost'}});
  expect(onHero.mock.calls.map(c => c[0].series.id)).toEqual(['Lost']);
  const preferred = view.UNSAFE_root.findAll(x => typeof x.type === 'string' && x.props.hasTVPreferredFocus === true);
  expect(preferred).toHaveLength(1);
});

test('what is liked says so, and a title not on the drive is offered', async () => {
  const taste = {ratings: {'Films/A.mp4': 1 as const}, suggested: [], wanted: [{title: 'Heat', year: 1995, kind: 'film' as const, why: 'Tense.'}]};
  const {view} = await home({taste});
  expect(view.getByText('You like this')).toBeTruthy();
  expect(view.getByText('Worth adding to the drive')).toBeTruthy();
  expect(view.getByLabelText('Heat')).toBeTruthy();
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
    React.createElement(DriveAuth.Provider, {value: {lanBase: 'http://h', token: 't'}}, React.createElement(Backdrop, {card}));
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

test("artwork comes as the hub's 1280-wide copy, else the file, else a frame of the film", async () => {
  mockFolder = [{path: 'Films/fanart.jpg', name: 'fanart.jpg', parent: 'Films', kind: 'image', size: 1, mtime: 0}];
  const view = render(React.createElement(DriveAuth.Provider, {value: {lanBase: 'http://h', token: 't'}}, React.createElement(Backdrop, {card: {entry: plain[1]}})));
  await act(async () => {});
  const full = () => view.UNSAFE_queryAllByType(Image).filter(i => /size=backdrop|drive\/file/.test((i.props.source as any).uri));
  const seen = [];
  while (full().length) {
    seen.push(full().map(i => (i.props.source as any).uri));
    act(() => full()[0].props.onError());
  }
  expect(seen).toEqual([
    ['http://h/api/drive/thumb?path=Films%2Ffanart.jpg&size=backdrop'],
    ['http://h/api/drive/file?path=Films%2Ffanart.jpg'],
    ['http://h/api/drive/thumb?path=Films%2FB.mp4&size=backdrop'],
  ]);
});

describe('rows', () => {
  const rows: any[] = ['a', 'b'].map(key => ({key, label: key, cards: plain.map(entry => ({entry}))}));
  const props = {places: {films: {}, series: {}}, restore: null, onOpen: () => {}, onHold: () => {}, onFocus: () => {}};

  test('each is its own focus group that remembers its last card, closed at the right, the top and the bottom', () => {
    const view = render(React.createElement(Rows, {rows, ...props}));
    const groups = view.UNSAFE_getAllByType(TVFocusGuideView);
    expect(groups.map(g => [g.props.autoFocus, g.props.trapFocusRight, g.props.trapFocusUp, g.props.trapFocusDown])).toEqual([[true, true, true, false], [true, true, false, true]]);
  });

  test('a row leads back to the card focused in it, also one that got the focus when a film closed', () => {
    const {setDestinations} = require('@amazon-devices/react-native-kepler');
    const view = render(React.createElement(Rows, {rows, ...props}));
    const card = {};
    fireEvent(view.getAllByLabelText('B')[0], 'focus', {currentTarget: card});
    expect(setDestinations.mock.lastCall[0][0]).toBe(card);
  });

  describe('with as many films as the house has', () => {
    const many: any[] = Array.from({length: 35}, (_, r) => ({key: `r${r}`, label: `Row ${r}`, cards: Array.from({length: 60}, (_, i) => ({entry: v(`${r}/${i}.mp4`, 1)}))}));
    /** The rows that have any card on them. */
    const drawn = (view: any) => [...new Set(view.UNSAFE_getAllByType(Card).map((c: any) => Number(c.props.card.entry.path.split('/')[0])))];
    const card = (view: any, path: string) => view.UNSAFE_getAllByType(Card).find((c: any) => c.props.card.entry.path === path)!;
    const focus = (view: any, path: string) => act(() => card(view, path).props.onFocus());

    test('only the row in focus and its neighbours are drawn; the others are taken away again', () => {
      const view = render(React.createElement(Rows, {rows: many, ...props}));
      expect(drawn(view)).toEqual([0, 1]);
      expect(view.UNSAFE_getAllByType(Card).length).toBeLessThanOrEqual(2 * 16);
      focus(view, '1/0.mp4');
      expect(drawn(view)).toEqual([0, 1, 2]);
      focus(view, '2/0.mp4');
      expect(drawn(view)).toEqual([1, 2, 3]);
      // Every row keeps its place, so nothing on screen moves.
      const column = view.UNSAFE_getAllByType(ScrollView).find((x: any) => !x.props.horizontal)!;
      expect(React.Children.count(column.props.children)).toBe(35);
    });

    test('Down never leaves the rows while the next one is still to be drawn', () => {
      const view = render(React.createElement(Rows, {rows: many, ...props}));
      focus(view, '1/0.mp4');
      expect(view.UNSAFE_getAllByType(TVFocusGuideView).map(g => [g.props.trapFocusUp, g.props.trapFocusDown])).toEqual([[true, false], [false, false], [false, true]]);
    });

    test('a row that was taken away comes back at the card last focused in it', () => {
      const {setDestinations} = require('@amazon-devices/react-native-kepler');
      const view = render(React.createElement(Rows, {rows: many, ...props}));
      focus(view, '0/5.mp4');
      focus(view, '1/0.mp4');
      focus(view, '2/0.mp4');
      expect(drawn(view)).not.toContain(0);
      setDestinations.mockClear();
      focus(view, '1/0.mp4');
      expect(card(view, '0/5.mp4')).toBeTruthy();
      expect(view.UNSAFE_getAllByType(FlatList)[0].props.initialScrollIndex).toBe(5);
      expect(setDestinations.mock.calls.some(([d]: any) => d[0])).toBe(true);
    });

    test('moving on draws no card again that has not changed', () => {
      let drawnTimes = 0;
      const counted = [0, 1].map(r => ({...many[r], cards: many[r].cards.map(({entry}: any) => ({entry: Object.defineProperty({...entry}, 'title', {get: () => (drawnTimes++, 'T')})}))}));
      const view = render(React.createElement(Rows, {rows: counted, ...props}));
      drawnTimes = 0;
      // What the page above does each time the words follow the focus.
      view.rerender(React.createElement(Rows, {rows: counted, ...props, onOpen: () => {}, onHold: () => {}, onFocus: () => {}}));
      expect(drawnTimes).toBe(0);
    });

    test('when the whole row in focus goes, its neighbour is there to take the focus', () => {
      const view = render(React.createElement(Rows, {rows: many, ...props}));
      focus(view, '1/0.mp4');
      focus(view, '2/0.mp4');
      view.rerender(React.createElement(Rows, {rows: many.filter(r => r.key !== 'r2'), ...props}));
      expect(drawn(view)).toEqual([1, 3, 4]);
    });
  });
});
