import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';

jest.mock('../src/tv/keys', () => ({...jest.requireActual('../src/tv/keys'), useRemote: () => {}}));
jest.mock('../src/api/storage', () => ({}));
let mockCtx: any;
jest.mock('../src/home/HomeView', () => ({
  HomeView: (p: any) => {
    mockCtx = p.ctx;
    return null;
  },
}));

import {HomeControl} from '../src/home/HomeControl';

const fan = (o: any = {}) => ({code: 'fan', name: 'Fan', type: 'Enum', range: ['0', '50', '100'], ...o});
const open = (fn: any) => {
  const device: any = {id: 'd1', name: 'Panel', category: 'kg', online: true, roomId: 'r1', functions: [fn]};
  const room: any = {id: 'r1', name: 'Hall', devices: [device]};
  const house: any = {
    rooms: [room],
    houseName: 'Sandbox',
    statusByDevice: {d1: {reachable: true, values: {fan: '0'}}},
    favourites: [],
    routines: [],
    schedules: [],
    isAdmin: true,
    appLocked: false,
    setupIncomplete: false,
    send: jest.fn(async () => true),
  };
  const view = render(React.createElement(HomeControl, {house, driveEnabled: false, onDrive: jest.fn(), onExit: jest.fn()} as any));
  const focusTile = jest.fn();
  mockCtx.lastTile.current = {current: {requestTVFocus: focusTile}};
  act(() => mockCtx.openMenu({room, device, fn}, 'menu'));
  return {view, house, focusTile};
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('a level picked for a protected fan asks first, keeps the focus, and Yes sends it once', () => {
  const {view, house, focusTile} = open(fan({protected: true}));
  fireEvent.press(view.getByLabelText('Medium'));
  expect(house.send).not.toHaveBeenCalled();
  expect(view.getByText('Protected control')).toBeTruthy();
  act(() => jest.runAllTimers());
  // The tile is behind the question: focus there would take the next Select.
  expect(focusTile).not.toHaveBeenCalled();
  const yes = view.getByLabelText('Yes');
  act(() => {
    fireEvent.press(yes);
    fireEvent.press(yes);
  });
  expect(house.send.mock.calls).toEqual([['d1', 'fan', '50']]);
  expect(view.queryByText('Protected control')).toBeNull();
  act(() => jest.runAllTimers());
  expect(focusTile).toHaveBeenCalledTimes(1);
});

test('a level picked for any other fan is sent at once and the tile gets the focus back', () => {
  const {view, house, focusTile} = open(fan());
  fireEvent.press(view.getByLabelText('Medium'));
  expect(house.send.mock.calls).toEqual([['d1', 'fan', '50']]);
  expect(view.queryByText('Schedule…')).toBeNull();
  act(() => jest.runAllTimers());
  expect(focusTile).toHaveBeenCalledTimes(1);
});
