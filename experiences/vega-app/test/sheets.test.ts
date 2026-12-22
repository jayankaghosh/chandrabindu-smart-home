import React from 'react';
import {act, fireEvent, render, renderHook} from '@testing-library/react-native';

jest.mock('../src/tv/keys', () => ({...jest.requireActual('../src/tv/keys'), useRemote: () => {}}));

import {AllOffConfirm, OfflineSheet, useKeepFocus, WhatsOnSheet} from '../src/home/Sheets';

const sw = (code: string, o: any = {}) => ({code, name: code, type: 'Boolean', ...o});
const dev = (id: string, functions: any[], o: any = {}) => ({id, name: `Panel ${id}`, category: 'kg', online: true, roomId: 'r1', functions, ...o});
const ROOMS = [
  {id: 'r1', name: 'Hall', devices: [dev('d1', [sw('lamp'), sw('modem', {protected: true}), sw('mains', {protected: true, superProtected: true}), sw('child_lock')]), dev('d2', [sw('tube')]), dev('bt', [sw('ble')], {bluetooth: true})]},
  {id: 'r2', name: 'Study', locked: true, unlocked: false, devices: [dev('d3', [sw('desk')])]},
];
const house = (o: any = {}): any => ({
  rooms: ROOMS,
  statusByDevice: {
    d1: {reachable: true, values: {lamp: true, modem: true, mains: true, child_lock: true}},
    d2: {reachable: true, values: {tube: true}},
    d3: {reachable: true, values: {desk: true}},
    bt: {reachable: true, values: {ble: true}},
  },
  appLocked: false,
  setupIncomplete: false,
  isAdmin: true,
  send: jest.fn(async () => true),
  refreshDevice: jest.fn(async () => false),
  allOff: jest.fn(async () => {}),
  ...o,
});
const el = (c: any, h: any, onClose = jest.fn()) => React.createElement(c, {house: h, onClose});

test("Turn all off sends only to what can be switched from What's on, after a confirm focused on Cancel", async () => {
  const h = house();
  const view = render(el(WhatsOnSheet, h));
  expect(view.getByText("What's on · 3")).toBeTruthy();
  fireEvent.press(view.getByLabelText('Turn all off'));
  expect(view.getByText('Turn off 2 things?')).toBeTruthy();
  expect(h.send).not.toHaveBeenCalled();
  expect(view.getByLabelText('Cancel').props.hasTVPreferredFocus).toBe(true);
  await act(async () => fireEvent.press(view.getByLabelText('Turn all off')));
  expect(h.send.mock.calls).toEqual([['d1', 'lamp', false], ['d2', 'tube', false]]);
});

test('a refused Turn off says so', async () => {
  const view = render(el(WhatsOnSheet, house({send: jest.fn(async () => false)})));
  await act(async () => fireEvent.press(view.getAllByLabelText('Turn off')[0]));
  expect(view.getByText("Couldn't turn it off")).toBeTruthy();
});

test('Check again reads the panel itself and says when it is still down', async () => {
  const h = house({statusByDevice: {d2: {reachable: false, values: {}}}});
  const view = render(el(OfflineSheet, h));
  expect(view.getByText('Offline · 1')).toBeTruthy();
  await act(async () => fireEvent.press(view.getByLabelText('Check again')));
  expect(h.refreshDevice).toHaveBeenCalledWith('d2', true);
  expect(view.getByText('Still not answering')).toBeTruthy();
});

test('All off starts on Cancel, sends once, and is off while the app is locked', async () => {
  const h = house();
  const onClose = jest.fn();
  const view = render(el(AllOffConfirm, h, onClose));
  expect(view.getByLabelText('Cancel').props.hasTVPreferredFocus).toBe(true);
  expect(view.getByLabelText('Turn all off').props.hasTVPreferredFocus).toBeFalsy();
  await act(async () => fireEvent.press(view.getByLabelText('Turn all off')));
  expect(h.allOff).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
  const locked = house({appLocked: true});
  const view2 = render(el(AllOffConfirm, locked));
  fireEvent.press(view2.getByLabelText('Turn all off'));
  expect(locked.allOff).not.toHaveBeenCalled();
});

test('focus moves on when its row goes, and back to a row that returns at once', () => {
  jest.useFakeTimers();
  try {
    const fallback = jest.fn();
    const focus = jest.fn();
    let ids = ['a', 'b', 'c'];
    const {result, rerender} = renderHook(() => useKeepFocus(ids, fallback));
    const mount = (id: string) => result.current(id).ref({requestTVFocus: () => focus(id)});
    const go = (next: string[]) => {
      ids.filter(i => !next.includes(i)).forEach(i => result.current(i).ref(null));
      const back = next.filter(i => !ids.includes(i));
      ids = next;
      rerender(undefined);
      back.forEach(mount);
    };
    ids.forEach(mount);
    result.current('c').onFocus();
    go(['a', 'b']);
    go(['a', 'b', 'c']);
    jest.runAllTimers();
    expect(focus.mock.calls).toEqual([['c']]);
    result.current('a').onFocus();
    go(['b', 'c']);
    jest.runAllTimers();
    expect(focus).toHaveBeenLastCalledWith('b');
    result.current('b').onFocus();
    go([]);
    jest.runAllTimers();
    expect(fallback).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});

test('a double press on Turn off does not reach the row that takes its place', () => {
  jest.useFakeTimers();
  try {
    const h = house();
    const view = render(el(WhatsOnSheet, h));
    fireEvent.press(view.getAllByLabelText('Turn off')[0]);
    // The row goes at once, and the focus lands on the next one's button.
    const after = {...h, statusByDevice: {...h.statusByDevice, d1: {reachable: true, values: {lamp: false, modem: true}}}};
    view.rerender(el(WhatsOnSheet, after));
    for (let i = 0; i < 3; i++) {
      act(() => jest.advanceTimersByTime(200));
      fireEvent.press(view.getByLabelText('Turn off'));
    }
    expect(h.send.mock.calls).toEqual([['d1', 'lamp', false]]);
    act(() => jest.advanceTimersByTime(700));
    fireEvent.press(view.getByLabelText('Turn off'));
    expect(h.send).toHaveBeenLastCalledWith('d2', 'tube', false);
  } finally {
    jest.useRealTimers();
  }
});
