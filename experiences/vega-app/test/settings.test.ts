const store: Record<string, string> = {};
jest.mock(
  '@amazon-devices/react-native-async-storage__async-storage',
  () => ({getItem: async (k: string) => store[k] ?? null, setItem: async (k: string, v: string) => void (store[k] = v)}),
  {virtual: true},
);
import React from 'react';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import {setTimeFormat} from '../src/home/timeFormat';
import {SettingsView, VERSION} from '../src/home/SettingsView';
import {MeContext} from '../src/session/me';
import {duration, UsageView} from '../src/home/UsageView';
import {dark, SetThemeContext, ThemeContext} from '../src/ui/theme';

const session: any = {address: 'http://hub.local', token: 'tok', hubId: 'h1', username: 'mia', role: 'admin'};
const firstRef = {current: null};

test('the version shown is the one in the package manifest', () => {
  const manifest = jest.requireActual('fs').readFileSync('manifest.toml', 'utf8');
  expect(/^version = "(.+)"$/m.exec(manifest)?.[1]).toBe(VERSION);
});

test('settings show the hub and account, and save the theme and the screensaver switch', async () => {
  store['screensaver-on'] = 'false';
  const setDark = jest.fn();
  const onChangeHub = jest.fn();
  const onSignOut = jest.fn(async () => {});
  const onEdit = jest.fn();
  const switchUser = jest.fn();
  const view = render(
    React.createElement(
      ThemeContext.Provider,
      {value: dark},
      React.createElement(SetThemeContext.Provider, {value: setDark}, React.createElement(MeContext.Provider, {value: {name: 'Mia R', address: 'http://hub.local', avatars: [], switchUser, save: async () => true, clearError: () => {}}}, React.createElement(SettingsView, {session, rooms: [{id: 'liv', name: 'Living Room', devices: [{}]}, {id: 'empty', name: 'Attic', devices: []}] as any, isAdmin: true, onChangeHub, onSignOut, onEdit, firstRef}))),
    ),
  );
  expect(view.getByText('hub.local')).toBeTruthy();
  // Their chosen name, never the username.
  expect(view.getByText('Mia R')).toBeTruthy();
  expect(view.queryByText(/\bmia\b/)).toBeNull();
  fireEvent.press(view.getByLabelText('Change avatar'));
  expect(onEdit).toHaveBeenCalledWith('avatar', expect.anything());
  fireEvent.press(view.getByLabelText('Switch user'));
  expect(switchUser).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(view.getByLabelText('Screensaver on this TV: Off')).toBeTruthy());
  await act(async () => fireEvent.press(view.getByLabelText('Screensaver on this TV: Off')));
  expect(store['screensaver-on']).toBe('true');
  await act(async () => fireEvent.press(view.getByLabelText('Starts after 5 min')));
  await act(async () => fireEvent.press(view.getByLabelText('Photo changes every 30 s')));
  expect([store['screensaver-idle'], store['screensaver-photo']]).toEqual(['300', '30']);
  expect(view.queryByLabelText(/Attic/)).toBeNull();
  await act(async () => fireEvent.press(view.getByLabelText("This TV's room: Living Room")));
  expect(store['tv-room:h1']).toBe('liv');
  expect(view.getByLabelText("This TV's room: Living Room, chosen")).toBeTruthy();
  fireEvent.press(view.getByLabelText('Light'));
  expect(setDark).toHaveBeenCalledWith(false);
  fireEvent.press(view.getByLabelText('Change'));
  expect(onChangeHub).toHaveBeenCalledTimes(1);
  await act(async () => fireEvent.press(view.getByLabelText('Sign out')));
  expect(onSignOut).toHaveBeenCalledTimes(1);
});

test('the time format is saved on the hub, and goes back when that fails', async () => {
  let status = 200;
  const fetched = jest.fn(async (_url: string, _init: any) => ({status, json: async () => ({}), text: async () => '{}'}));
  (globalThis as any).fetch = fetched;
  const view = render(
    React.createElement(ThemeContext.Provider, {value: dark}, React.createElement(MeContext.Provider, {value: {name: 'Mia', address: 'http://hub.local', avatars: [], switchUser: () => {}, save: async () => true, clearError: () => {}}}, React.createElement(SettingsView, {session, rooms: [], isAdmin: false, onChangeHub: () => {}, onSignOut: async () => {}, onEdit: () => {}, firstRef}))),
  );
  await act(async () => fireEvent.press(view.getByLabelText('24-hour')));
  expect(fetched.mock.calls[0][0]).toContain('/api/profile');
  expect(JSON.parse(fetched.mock.calls[0][1].body)).toEqual({timeFormat: '24'});
  expect(view.getByText('24-hour, like 18:30')).toBeTruthy();
  status = 500;
  await act(async () => fireEvent.press(view.getByLabelText('12-hour')));
  expect(view.getByText('24-hour, like 18:30')).toBeTruthy();
  setTimeFormat('12');
});

test('duration reads in hours and minutes', () => {
  expect(duration(0)).toBe('0 min');
  expect(duration(59 * 60000)).toBe('59 min');
  expect(duration(60 * 60000)).toBe('1 h');
  expect(duration(26 * 3600000 + 5 * 60000)).toBe('26 h 5 min');
});

test('usage follows the range, drops a late answer for the last one, and refreshes every minute', async () => {
  jest.useFakeTimers();
  try {
    const asked: {days: number; answer: (status: number, name?: string) => void}[] = [];
    (globalThis as any).fetch = jest.fn(
      (url: string) =>
        new Promise(r => {
          const q = /from=(\d+)&to=(\d+)/.exec(url)!;
          const body = (name: string) => ({
            rooms: [{id: 'r', name: 'Hall', devices: [{id: 'd', name: 'Panel', controls: [{code: 'a', name, onMs: 3600000, toggles: 1, hasData: true}, {code: 'b', name: 'Fan', onMs: 0, toggles: 0, hasData: false}]}]}],
          });
          asked.push({days: (+q[2] - +q[1]) / 86400000, answer: (status, name = '') => r({status, json: async () => ({}), text: async () => JSON.stringify(body(name))})});
        }),
    );
    const view = render(React.createElement(UsageView, {session, firstRef}));
    fireEvent.press(view.getByLabelText('7 days'));
    expect(asked.map(a => a.days)).toEqual([1, 7]);
    await act(async () => asked[1].answer(200, 'Week lamp'));
    await act(async () => asked[0].answer(200, 'Day lamp'));
    expect(view.getByText('Week lamp')).toBeTruthy();
    expect(view.getByText('1 h · 1 toggle')).toBeTruthy();
    expect(view.getByText('No activity recorded')).toBeTruthy();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(60000);
    });
    expect(asked).toHaveLength(3);
    // A failed refresh says so and keeps the last figures.
    await act(async () => asked[2].answer(500));
    expect(view.getByText("Couldn't load usage.")).toBeTruthy();
    expect(view.getByText('Week lamp')).toBeTruthy();
    view.unmount();
    await jest.advanceTimersByTimeAsync(120000);
    expect(asked).toHaveLength(3);
  } finally {
    jest.useRealTimers();
  }
});
