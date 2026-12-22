import React from 'react';
import {BackHandler, Text} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';

const sw = (code: string, o: any = {}) => ({code, name: code, type: 'Boolean', protected: true, ...o});
const dev = (id: string, functions: any[], o: any = {}) => ({id, name: `Panel ${id}`, category: 'kg', online: true, roomId: 'r1', functions, ...o});
const ROOMS: any[] = [
  {
    id: 'r1',
    name: 'Hall',
    devices: [
      dev('d1', [sw('modem'), sw('router'), sw('lamp', {protected: false}), sw('child_lock')]),
      dev('bt', [sw('ble')], {bluetooth: true}),
    ],
  },
  {id: 'r2', name: 'Study', locked: true, unlocked: false, devices: [dev('d2', [sw('desk')])]},
];
const values = (o: any = {}) => ({d1: {reachable: true, values: {modem: false, router: false, lamp: false, child_lock: false, ...o}}, bt: {values: {ble: false}}, d2: {values: {desk: false}}});
const house = (o: any = {}): any => ({
  rooms: ROOMS,
  statusByDevice: values(),
  appLocked: false,
  setupIncomplete: false,
  isAdmin: true,
  send: jest.fn(async () => true),
  unlockApp: jest.fn(async () => {}),
  ...o,
});

let HouseOverlays: any;
beforeEach(() => {
  // "Not now" is remembered for the run of the app, so each test starts a new run.
  jest.isolateModules(() => {
    jest.doMock('react', () => React);
    jest.doMock('../src/tv/keys', () => ({...jest.requireActual('../src/tv/keys'), useRemote: () => {}}));
    HouseOverlays = require('../src/home/Overlays').HouseOverlays;
  });
});
const el = (h: any, inDrive = false) => React.createElement(HouseOverlays, {house: h, inDrive}, React.createElement(Text, null, 'behind'));

test('the app lock takes the place of every screen, swallows Back, and only an admin can unlock', async () => {
  const back = jest.spyOn(BackHandler, 'addEventListener');
  const h = house({appLocked: true, lockReason: 'Lamp toggled 21 times', setupIncomplete: true});
  const view = render(el(h, true));
  expect(view.getByText('APP IS LOCKED')).toBeTruthy();
  expect(view.getByText(/Lamp toggled 21 times/)).toBeTruthy();
  expect(view.queryByText('behind')).toBeNull();
  const handlers = back.mock.calls.map(c => c[1] as () => boolean);
  expect(handlers.map(f => f())).toEqual([true]);
  await act(async () => fireEvent.press(view.getByLabelText('Unlock')));
  expect(h.unlockApp).toHaveBeenCalledTimes(1);

  view.rerender(el(house({appLocked: true, isAdmin: false})));
  expect(view.queryByLabelText('Unlock')).toBeNull();
  expect(view.getByText(/Ask an administrator to unlock the app\./)).toBeTruthy();
  back.mockRestore();
});

test('the setup gate offers no choice, and tells an admin where to make it', () => {
  const view = render(el(house({setupIncomplete: true})));
  expect(view.getByText('Setup incomplete')).toBeTruthy();
  expect(view.getByText(/Choose the main switch on your phone or the web app\./)).toBeTruthy();
  expect(view.queryByText('behind')).toBeNull();
  view.rerender(el(house({setupIncomplete: true, isAdmin: false})));
  expect(view.queryByText(/Choose the main switch/)).toBeNull();
});

test('protected switches found off at launch can be turned on, and only on', async () => {
  const h = house();
  const view = render(el(h));
  expect(view.getByText('Protected controls off')).toBeTruthy();
  expect(view.getAllByLabelText('Turn on')).toHaveLength(2);
  await act(async () => fireEvent.press(view.getByLabelText('Turn all on')));
  expect(h.send.mock.calls).toEqual([['d1', 'modem', true], ['d1', 'router', true]]);
  view.rerender(el(house({statusByDevice: values({modem: true, router: true})})));
  expect(view.getByText('behind')).toBeTruthy();
  // The launch check is over: one switched off later doesn't bring it up.
  view.rerender(el(house()));
  expect(view.getByText('behind')).toBeTruthy();
});

test('a refused Turn on keeps the alert, and Not now ends it for the run', async () => {
  let answer = (_: boolean) => {};
  const h = house({statusByDevice: values({router: true}), send: jest.fn(() => new Promise<boolean>(r => (answer = r)))});
  const view = render(el(h));
  expect(view.getByText('Protected control off')).toBeTruthy();
  fireEvent.press(view.getByLabelText('Turn on'));
  view.rerender(el({...h, statusByDevice: values({router: true, modem: true})}));
  expect(view.queryByText('behind')).toBeNull();
  view.rerender(el(h));
  await act(async () => answer(false));
  expect(view.getByLabelText('Turn on')).toBeTruthy();
  fireEvent.press(view.getByLabelText('Not now'));
  expect(view.getByText('behind')).toBeTruthy();
  view.unmount();
  expect(render(el(house())).getByText('behind')).toBeTruthy();
});

test('no alert for a standard user, over Drive, or before the house is known', () => {
  expect(render(el(house({isAdmin: false}))).getByText('behind')).toBeTruthy();
  expect(render(el(house(), true)).getByText('behind')).toBeTruthy();
  const view = render(el(house({rooms: [], statusByDevice: {}})));
  expect(view.getByText('behind')).toBeTruthy();
  view.rerender(el(house({statusByDevice: {}})));
  view.rerender(el(house()));
  expect(view.getByText('Protected controls off')).toBeTruthy();
});

test('a protected switch on a panel that is offline at launch is still caught when it connects switched off', () => {
  const offline = {reachable: false, values: {}};
  const view = render(el(house({statusByDevice: {d1: offline}})));
  expect(view.getByText('behind')).toBeTruthy();
  view.rerender(el(house()));
  expect(view.getByText('Protected controls off')).toBeTruthy();
});

test('a panel that stays offline does not hold back the alert for the others', () => {
  const rooms = [{...ROOMS[0], devices: [...ROOMS[0].devices, dev('dead', [sw('pump')])]}];
  const view = render(el(house({rooms, statusByDevice: {...values({modem: true}), dead: {reachable: false, values: {}}}})));
  expect(view.getByText('Protected control off')).toBeTruthy();
  expect(view.getByText('router')).toBeTruthy();
});
