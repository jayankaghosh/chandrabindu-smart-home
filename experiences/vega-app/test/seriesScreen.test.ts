import React from 'react';
import {FlatList, ScrollView, StyleSheet, View} from 'react-native';
import {act, render} from '@testing-library/react-native';

jest.mock(
  '@amazon-devices/react-native-async-storage__async-storage',
  () => ({getItem: async () => null, setItem: async () => {}, removeItem: async () => {}}),
  {virtual: true},
);
jest.mock('../src/drive/VideoPlayer', () => ({VideoPlayer: () => null}));
jest.mock('../src/drive/Theatre', () => ({Backdrop: () => null, Fade: () => null}));

import {SeriesScreen} from '../src/drive/SeriesScreen';

const episodes: any[] = [1, 2].flatMap(season =>
  Array.from({length: 12}, (_, i) => {
    const path = `TV/Lost/S${season}E${i + 1}.mkv`;
    return {season, number: i + 1, title: null, entry: {path, name: path.slice(8), parent: 'TV/Lost', kind: 'video', size: 1, mtime: 0}};
  }),
);
const series: any = {folder: 'TV/Lost', id: 'TV/Lost', title: 'A title long enough to need a second line on the TV', episodes};
const session: any = {address: 'http://h', lanBase: 'http://h', token: 't', hubId: 'h1', username: 'mia', role: 'user'};

const told: any = {...series, description: 'On an island.', episodes: episodes.map(e => ({...e, description: `About ${e.season}x${e.number}.`}))};

test('the series and its episodes are described', async () => {
  const view = render(React.createElement(SeriesScreen, {series: told, session, onClose: () => {}}));
  await act(async () => {});
  expect(view.getByText('On an island.')).toBeTruthy();
  expect(view.getByText('About 1x1.')).toBeTruthy();
});

test.each([
  ['a two-line title', series, 2, 0],
  ['a description', told, 1, 2],
])('the header and season chips keep their height, and two episodes fit under %s', async (_name, series, titleLines, aboutLines) => {
  const view = render(React.createElement(SeriesScreen, {series, session, onClose: () => {}}));
  await act(async () => {});
  const flat = (x: any): any => StyleSheet.flatten(x) ?? {};
  const list = view.UNSAFE_getByType(FlatList);
  const chips = view.UNSAFE_getAllByType(ScrollView).find(v => v.props.horizontal)!;
  expect(flat(chips.props.style)).toMatchObject({flexGrow: 0, flexShrink: 0});
  // The list takes what is left instead of asking for its whole content's height.
  expect(flat(list.props.style)).toMatchObject({flex: 1});

  // The sums, with text lines at a generous 1.3 x the font size.
  const line = (size: number) => Math.ceil(size * 1.3);
  expect(view.getByText(series.title).props.numberOfLines).toBe(titleLines);
  const title = flat(view.getByText(series.title).props.style);
  const box = view.UNSAFE_getAllByType(View).map(v => flat(v.props.style)).find(s => s.paddingTop);
  const row = list.props.getItemLayout!(episodes, 1);
  const listPad = flat(list.props.contentContainerStyle).paddingVertical;
  const chipRow = flat(chips.props.style), chipPad = flat(chips.props.contentContainerStyle).paddingVertical;
  const header =
    titleLines * line(title.fontSize) +
    (aboutLines ? aboutLines * flat(view.getByText(series.description).props.style).lineHeight + box.gap : 0) +
    (line(18) + 20) + // main button, with the info beside it
    (chipRow.marginTop + 2 * chipPad + line(17) + 18) +
    3 * box.gap;
  const left = 540 - box.paddingTop - box.paddingBottom - header;
  expect(left).toBeGreaterThanOrEqual(listPad + 2 * row.length);
});

test('season 0 is called Specials, on the chip and to a screen reader', async () => {
  const special = {...episodes[0], season: 0, entry: {...episodes[0].entry, path: 'TV/Lost/S0E1.mkv'}};
  const view = render(React.createElement(SeriesScreen, {series: {...series, episodes: [...episodes, special]}, session, onClose: () => {}}));
  await act(async () => {});
  expect(view.getByLabelText('Specials')).toBeTruthy();
  expect(view.getByText('Specials')).toBeTruthy();
  expect(view.getByLabelText('Season 1')).toBeTruthy();
  expect(view.getByText('Season 1')).toBeTruthy();
  expect(view.queryByText('Season 0')).toBeNull();
});
