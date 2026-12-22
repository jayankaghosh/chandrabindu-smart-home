import React from 'react';
import {View} from 'react-native';
import {act, render} from '@testing-library/react-native';

let mockHandlers: ((e: {type: string; action: 0 | 1}) => void)[] = [];
jest.mock('../src/tv/keys', () => ({
  ...jest.requireActual('../src/tv/keys'),
  useRemote: (h: any) => {
    mockHandlers.push(h);
  },
}));

import {TileGrid} from '../src/home/Tile';

const fan = {code: 'fan', name: 'Fan', type: 'Enum', range: ['0', '25', '50', '75', '100']};
const device = {id: 'd1', name: 'Panel', category: 'kg', online: true, roomId: 'r1', functions: [fan]};
const room = {id: 'r1', name: 'Hall', devices: [device]};
const key = (type: string, action: 0 | 1) => act(() => mockHandlers[mockHandlers.length - 1]({type, action}));

function setup() {
  mockHandlers = [];
  const send = jest.fn();
  const openMenu = jest.fn();
  const ctx: any = {
    house: {statusByDevice: {d1: {reachable: true, values: {fan: '25'}}}, schedules: [], favourites: [], isAdmin: true, appLocked: false, setupIncomplete: false},
    act: send,
    openMenu,
    menuOpen: false,
    lastTile: {current: null},
  };
  const view = render(React.createElement(TileGrid, {refs: [{room, device, fn: fan}] as any, ctx}));
  const grid = view.UNSAFE_getAllByType(View).find(v => v.props.onLayout)!;
  act(() => grid.props.onLayout({nativeEvent: {layout: {width: 800}}}));
  return {send, openMenu};
}

describe('a pending step', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('is dropped by a Select: one command, the Select value', () => {
    const {send} = setup();
    key('right', 0);
    act(() => jest.advanceTimersByTime(100));
    key('select', 0);
    key('select', 1);
    act(() => jest.advanceTimersByTime(2000));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toBe('75');
  });

  it('is dropped when the menu opens', () => {
    const {send, openMenu} = setup();
    key('right', 0);
    key('menu', 0);
    act(() => jest.advanceTimersByTime(2000));
    expect(openMenu).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
  });
});
