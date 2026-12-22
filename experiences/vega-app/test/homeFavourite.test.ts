import React, {useState} from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';

jest.mock('../src/api/storage', () => ({}));
jest.mock('react-native/Libraries/ReactNative/RendererProxy', () => ({...jest.requireActual('react-native/Libraries/ReactNative/RendererProxy'), findNodeHandle: () => 1}));
const mockFocus = jest.fn();
jest.mock('../src/ui/Focusable', () => {
  const {useImperativeHandle, createElement} = require('react');
  const {Pressable} = require('react-native');
  return {
    ...jest.requireActual('../src/ui/Focusable'),
    Focusable: ({ref, label, onPress, onFocus, children}: any) => {
      useImperativeHandle(ref, () => ({requestTVFocus: () => mockFocus(label)}));
      return createElement(Pressable, {'aria-label': label, onPress, onFocus}, typeof children === 'function' ? children(false) : children);
    },
  };
});

import {HomeControl} from '../src/home/HomeControl';
import {useRemoteRoot} from '../src/tv/keys';
const {sendKey} = require('@amazon-devices/react-native-kepler');

const sw = (code: string) => ({code, name: code, type: 'Boolean'});
const device: any = {id: 'd1', name: 'Panel', category: 'kg', online: true, roomId: 'r1', functions: [sw('Lamp'), sw('Tube')]};

function Home({refuse}: {refuse?: boolean}) {
  useRemoteRoot();
  const [favourites, setFavourites] = useState([{deviceId: 'd1', code: 'Lamp'}, {deviceId: 'd1', code: 'Tube'}]);
  const house: any = {
    rooms: [{id: 'r1', name: 'Hall', devices: [device]}],
    houseName: 'Sandbox',
    statusByDevice: {d1: {reachable: true, values: {Lamp: false, Tube: false}}},
    favourites,
    routines: [],
    schedules: [],
    isAdmin: true,
    toggleFavourite: (_: string, code: string) => refuse || setFavourites(f => f.filter(x => x.code !== code)),
  };
  return React.createElement(HomeControl, {house, driveEnabled: false, onDrive: jest.fn(), onExit: jest.fn()} as any);
}

const remove = (refuse = false) => {
  const view = render(React.createElement(Home, {refuse}));
  const grid = view.UNSAFE_root.findAll((n: any) => typeof n.type === 'string' && n.props.onLayout && n.props.style?.flexWrap === 'wrap')[0];
  fireEvent(grid as any, 'layout', {nativeEvent: {layout: {width: 800}}});
  act(() => jest.runOnlyPendingTimers());
  fireEvent(view.getByLabelText('Lamp'), 'focus');
  act(() => sendKey('menu', 0));
  mockFocus.mockClear();
  fireEvent.press(view.getByLabelText('Remove from favourites'));
  act(() => jest.advanceTimersByTime(100));
  return view;
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('a favourite removed from Home hands the focus to the first thing on Home', () => {
  const view = remove();
  expect(view.queryByLabelText('Lamp')).toBeNull();
  expect(mockFocus.mock.calls).toEqual([['0 on']]);
});

test('a tile that is still there gets its focus back', () => {
  remove(true);
  expect(mockFocus.mock.calls).toEqual([['Lamp']]);
});
