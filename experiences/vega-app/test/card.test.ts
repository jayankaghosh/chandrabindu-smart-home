import React from 'react';
import {Image, StyleSheet, View} from 'react-native';
import {act, render} from '@testing-library/react-native';

let mockFolder: any[] = [];
jest.mock('../src/drive/useFolder', () => ({loadFolder: async () => mockFolder}));

import {Card, DriveAuth, tileColor} from '../src/drive/Card';

test('tile colour follows Java String.hashCode floor mod 8', () => {
  expect(tileColor('hello')).toBe('#059669'); // 99162322 mod 8 = 2
  expect(tileColor('polygenelubricants')).toBe('#4F46E5'); // Integer.MIN_VALUE, floor mod 8 = 0
  expect(tileColor('')).toBe('#4F46E5');
});

const film: any = {path: 'Films/A.mp4', name: 'A.mp4', parent: 'Films', kind: 'video', size: 1, mtime: 0};
async function card(props: object = {}) {
  const view = render(
    React.createElement(DriveAuth.Provider, {value: {lanBase: 'http://h', token: 't'}}, React.createElement(Card, {entry: film, title: 'A', onPress: () => {}, ...props})),
  );
  await act(async () => {});
  const pics = () => view.UNSAFE_queryAllByType(Image).filter(i => (i.props.source as any).uri);
  return {view, uris: () => pics().map(i => (i.props.source as any).uri), fail: () => act(() => pics()[0].props.onError())};
}

test("a poster comes as the hub's small copy, else the file, else the coloured tile", async () => {
  mockFolder = [{path: 'Films/poster.jpg', name: 'poster.jpg', parent: 'Films', kind: 'image', size: 1, mtime: 0}];
  const {uris, fail} = await card();
  expect(uris()).toEqual(['http://h/api/drive/thumb?path=Films%2Fposter.jpg']);
  fail();
  expect(uris()).toEqual(['http://h/api/drive/file?path=Films%2Fposter.jpg']);
  fail();
  expect(uris()).toEqual([]);
});

test('a film with no poster never loads the film itself as a picture', async () => {
  mockFolder = [];
  const {uris, fail} = await card();
  expect(uris()).toEqual(['http://h/api/drive/thumb?path=Films%2FA.mp4']);
  fail();
  expect(uris()).toEqual([]);
});

test("the badge sits bottom left with the progress line above it; without one the line is at the bottom", async () => {
  const {view} = await card({badge: 'S1 E2', progress: 0.5});
  const flat = (x: any): any => StyleSheet.flatten(x) ?? {};
  const badge = flat(view.getByText('S1 E2').props.style);
  expect(badge).toMatchObject({position: 'absolute', left: 8, bottom: 8});
  expect(badge.top).toBeUndefined();
  const line = (v: typeof view) => v.UNSAFE_getAllByType(View).map(x => flat(x.props.style)).find(x => x.position === 'absolute' && x.height === 4)!;
  expect(line(view).bottom).toBe(36);
  expect(line((await card({progress: 0.5})).view).bottom).toBe(8);
});
