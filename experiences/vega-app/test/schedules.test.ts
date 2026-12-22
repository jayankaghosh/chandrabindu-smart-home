import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';

import {ScheduleSheet} from '../src/home/ScheduleSheet';
import {SchedulesView} from '../src/home/SchedulesView';

const fn: any = {code: 'sw', name: 'Lamp', type: 'Boolean'};
const device: any = {id: 'd1', name: 'Panel', category: 'kg', online: true, roomId: 'r1', functions: [fn]};
const room: any = {id: 'r1', name: 'Hall', devices: [device]};
const row = (id: string) => ({id, deviceId: 'd1', code: 'sw', value: false, runAt: Date.now() + 3600000, createdBy: 'mia'});
const VIEWS: [string, (house: any) => React.ReactElement][] = [
  ['Schedules', house => React.createElement(SchedulesView, {house, firstRef: {current: null}, onEmpty: jest.fn()})],
  ['the schedule sheet', house => React.createElement(ScheduleSheet, {house, control: {room, device, fn}, target: fn, onClose: jest.fn()})],
];

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test.each(VIEWS)('in %s, repeat presses on Cancel cancel one schedule only', async (_, el) => {
  let done = () => {};
  const house: any = {rooms: [room], schedules: [row('a'), row('b')], cancelSchedule: jest.fn(() => new Promise<void>(r => (done = r)))};
  const view = render(el(house));
  const first = view.getAllByLabelText('Cancel')[0];
  act(() => {
    fireEvent.press(first);
    fireEvent.press(first);
  });
  fireEvent.press(view.getAllByLabelText('Cancel')[1]);
  expect(house.cancelSchedule.mock.calls).toEqual([['a']]);

  // The row goes and the focus lands on the next Cancel: a late or held press there does nothing.
  await act(async () => done());
  view.rerender(el({...house, schedules: [row('b')]}));
  for (let i = 0; i < 5; i++) {
    fireEvent.press(view.getByLabelText('Cancel'));
    act(() => jest.advanceTimersByTime(400));
  }
  expect(house.cancelSchedule).toHaveBeenCalledTimes(1);

  act(() => jest.advanceTimersByTime(700));
  fireEvent.press(view.getByLabelText('Cancel'));
  expect(house.cancelSchedule).toHaveBeenLastCalledWith('b');
});

test('Save pressed twice before a render adds one schedule', async () => {
  const house: any = {rooms: [room], schedules: [], schedule: jest.fn(async () => true)};
  const view = render(VIEWS[1][1](house));
  fireEvent.press(view.getByLabelText('Turn off'));
  const save = view.getByLabelText('Save');
  await act(async () => {
    fireEvent.press(save);
    fireEvent.press(save);
  });
  expect(house.schedule.mock.calls).toEqual([['d1', 'sw', false, 60]]);
  fireEvent.press(view.getByLabelText('Turn on'));
  await act(async () => fireEvent.press(view.getByLabelText('Save')));
  expect(house.schedule).toHaveBeenCalledTimes(2);
});
