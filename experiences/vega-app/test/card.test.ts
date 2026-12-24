import React from 'react';
import {Image, StyleSheet, View} from 'react-native';
import {act, render} from '@testing-library/react-native';

let mockFolder: any[] = [];
jest.mock('../src/drive/useFolder', () => ({loadFolder: async () => mockFolder}));

import {DriveAuth} from '../src/drive/art';
import {Card, tileColor} from '../src/drive/Card';

test('tile colour follows Java String.hashCode floor mod 8', () => {
  expect(tileColor('hello')).toBe('#059669'); // 99162322 mod 8 = 2
  expect(tileColor('polygenelubricants')).toBe('#4F46E5'); // Integer.MIN_VALUE, floor mod 8 = 0
  expect(tileColor('')).toBe('#4F46E5');
});

const film: any = {path: 'Films/A.mp4', name: 'A.mp4', parent: 'Films', kind: 'video', size: 1, mtime: 0};
async function card(props: object = {}) {
  const view = render(
    React.createElement(DriveAuth.Provider, {value: {lanBase: 'http://h', token: 't'}}, React.createElement(Card, {card: {entry: film}, width: 120, height: 180, onPress: () => {}, ...props})),
  );
  await act(async () => {});
  const pics = () => view.UNSAFE_queryAllByType(Image).filter(i => (i.props.source as any).uri);
  return {view, uris: () => pics().map(i => (i.props.source as any).uri), fail: () => act(() => pics()[0].props.onError())};
}

test("a poster comes as the hub's small copy, else the file, else a frame, else the coloured tile", async () => {
  mockFolder = [{path: 'Films/poster.jpg', name: 'poster.jpg', parent: 'Films', kind: 'image', size: 1, mtime: 0}];
  const {uris, fail} = await card();
  expect(uris()).toEqual(['http://h/api/drive/thumb?path=Films%2Fposter.jpg']);
  fail();
  expect(uris()).toEqual(['http://h/api/drive/file?path=Films%2Fposter.jpg']);
  fail();
  expect(uris()).toEqual(['http://h/api/drive/thumb?path=Films%2FA.mp4']);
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

test("the library's own pictures come first: standing on a tall card, lying on a wide one", async () => {
  mockFolder = [];
  const entry = {...film, poster: 'Library/pictures/a.jpg', backdrop: 'Library/pictures/a-wide.jpg'};
  expect((await card({card: {entry}})).uris()[0]).toContain('a.jpg');
  expect((await card({card: {entry}, width: 212, height: 119})).uris()[0]).toContain('a-wide.jpg');
});

test('a frame of the film has its title over it, a poster has none, and the progress line is at the bottom', async () => {
  mockFolder = [];
  const {view} = await card({progress: 0.5});
  expect(view.getByText('A')).toBeTruthy();
  const lines = view.UNSAFE_getAllByType(View).map(x => StyleSheet.flatten(x.props.style) as any).filter(x => x?.height === 4);
  expect(lines.map(x => x.width ?? x.bottom)).toEqual([7, '50%']);
  mockFolder = [{path: 'Films/poster.jpg', name: 'poster.jpg', parent: 'Films', kind: 'image', size: 1, mtime: 0}];
  expect((await card()).view.queryByText('A')).toBeNull();
});
