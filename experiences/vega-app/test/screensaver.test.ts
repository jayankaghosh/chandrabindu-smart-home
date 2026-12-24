import React from 'react';
import {AppState, Image, View} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';

const mockStore: Record<string, string> = {};
jest.mock(
  '@amazon-devices/react-native-async-storage__async-storage',
  () => ({getItem: async (k: string) => mockStore[k] ?? null, setItem: async (k: string, v: string) => void (mockStore[k] = v)}),
  {virtual: true},
);
jest.mock('@amazon-devices/react-native-w3cmedia', () => ({}));
import {clockText, nextPicture, Screensaver} from '../src/home/Screensaver';
import {setSaverTime} from '../src/home/saverTimes';
import {DriveScreen} from '../src/drive/DriveScreen';
import {HouseOverlays} from '../src/home/Overlays';
import {useKeepFocus} from '../src/home/Sheets';
import {Field} from '../src/session/Field';
import {Button} from '../src/ui/Button';
import {lastFocused} from '../src/ui/Focusable';
import {touchIdle, useRemoteRoot, wakeGate} from '../src/tv/keys';

const {sendKey} = require('@amazon-devices/react-native-kepler');
/** In steps, so each change is drawn before the next timer is due. */
const pass = async (sec: number) => {
  for (let ms = Math.round(sec * 1000); ms > 0; ms -= 100) await act(() => jest.advanceTimersByTimeAsync(Math.min(ms, 100)));
};
const fn = (code: string, o: any = {}) => ({code, name: code, type: 'Boolean', ...o});
const HOUSE: any = {
  rooms: [
    {id: 'r1', name: 'Hall', devices: [{id: 'd1', name: 'P', functions: [fn('a'), fn('b'), fn('modem', {protected: true})]}]},
    {id: 'r2', name: 'Study', devices: []},
  ],
  statusByDevice: {d1: {values: {a: true, b: false, modem: true}}},
  appLocked: false,
  setupIncomplete: false,
};
const SESSION: any = {address: 'http://hub', token: 't'};
let answer: () => any;
const App = ({house = HOUSE, children}: any) => {
  useRemoteRoot();
  return React.createElement(View, null, children, React.createElement(Screensaver, {house, session: SESSION}));
};
const el = (house = HOUSE) => React.createElement(App, {house});
const COUNTS = '2 rooms · 1 device · 1 on';

beforeEach(() => {
  jest.useFakeTimers();
  for (const k of Object.keys(mockStore)) delete mockStore[k];
  (AppState as any).currentState = 'active';
  answer = () => ({idleSec: 10, imageSec: 5, images: []});
  (globalThis as any).fetch = jest.fn(async () => {
    const body = answer();
    return {status: 200, json: async () => body, text: async () => JSON.stringify(body)};
  });
  lastFocused.current = {requestTVFocus: jest.fn()};
  touchIdle();
});
afterEach(() => {
  wakeGate.arm(false);
  jest.useRealTimers();
});

test('clockText reads like a clock', () => {
  expect(clockText(new Date(2026, 11, 22, 0, 5))).toEqual({time: '12:05 AM', date: 'Tuesday, December 22'});
  expect(clockText(new Date(2026, 0, 4, 18, 30))).toEqual({time: '6:30 PM', date: 'Sunday, January 4'});
});

test('nextPicture goes round, passes over the one on screen and copes with a changed list', () => {
  expect(nextPicture(['a', 'b', 'c'], null, null)).toBe('a');
  expect(nextPicture(['a', 'b', 'c'], 'c', 'c')).toBe('a');
  expect(nextPicture(['a', 'b'], 'b', 'a')).toBe('b');
  expect(nextPicture(['a'], 'a', 'a')).toBeNull();
  expect(nextPicture(['a'], 'a', null)).toBe('a');
  expect(nextPicture(['b', 'c'], 'gone', 'gone')).toBe('b');
  expect(nextPicture([], 'a', 'a')).toBeNull();
});

test('with no pictures it shows the clock and the counts, and a key takes it away and gives the focus back', async () => {
  const view = render(el());
  await pass(9);
  expect(view.queryByText(COUNTS)).toBeNull();
  await pass(1.1);
  expect(view.getByText(COUNTS)).toBeTruthy();
  expect(view.UNSAFE_queryAllByType(Image)).toHaveLength(1); // only the fade under the text
  fireEvent(view.getByLabelText('Screensaver'), 'focus', {});
  act(() => sendKey('select', 0));
  await pass(2);
  for (let i = 0; i < 20; i++) {
    act(() => sendKey('select', 0));
    await pass(0.04);
  }
  // Still held: the focus stays here, so the release can't press what's behind.
  expect(lastFocused.current.requestTVFocus).not.toHaveBeenCalled();
  act(() => sendKey('select', 1));
  await pass(1);
  expect(lastFocused.current.requestTVFocus).toHaveBeenCalledTimes(1);
  expect(view.queryByText(COUNTS)).toBeNull();
});

test('the switch in Settings turns it off, and on again, with no restart', async () => {
  mockStore['screensaver-on'] = 'false';
  const view = render(el());
  await pass(30);
  expect(view.queryByText(COUNTS)).toBeNull();
  mockStore['screensaver-on'] = 'true';
  act(() => sendKey('select', 0));
  await pass(10.1);
  expect(view.getByText(COUNTS)).toBeTruthy();
});

test("this TV's own times win over the house's, and a change applies with no restart", async () => {
  mockStore['screensaver-idle'] = '60';
  const view = render(el());
  await pass(59);
  expect(view.queryByText(COUNTS)).toBeNull();
  await pass(1.2);
  expect(view.getByText(COUNTS)).toBeTruthy();
  act(() => sendKey('select', 0));
  act(() => sendKey('select', 1));
  await pass(1);
  act(() => setSaverTime('idle', 120));
  await pass(110);
  expect(view.queryByText(COUNTS)).toBeNull();
  await pass(10);
  expect(view.getByText(COUNTS)).toBeTruthy();
});

test('the app lock and the setup gate come first', async () => {
  const view = render(el({...HOUSE, appLocked: true}));
  await pass(30);
  expect(view.queryByText(COUNTS)).toBeNull();
  act(() => sendKey('up', 0));
  view.rerender(el());
  await pass(10.1);
  expect(view.getByText(COUNTS)).toBeTruthy();
  view.rerender(el({...HOUSE, setupIncomplete: true}));
  expect(view.queryByText(COUNTS)).toBeNull();
  // Its buttons work at once.
  expect(wakeGate.blocks(Date.now())).toBe(false);
});

describe('waking when what had the focus has gone', () => {
  let got: string[];
  const nodes: Record<string, any> = {};
  const node = (id: string) => (n: any) => {
    if (n) (nodes[id] = n).requestTVFocus = () => got.push(id);
  };
  const Rows = ({ids}: any) => {
    const keep = useKeepFocus(ids, () => got.push('fallback'));
    return ids.map((id: string) => {
      const row = keep(id);
      const ref = (n: any) => {
        node(id)(n);
        row.ref(n);
      };
      return React.createElement(Button, {key: id, ...row, ref, label: id, onPress: () => {}});
    });
  };
  const other = (id: string, preferred = false) => React.createElement(Button, {key: id, ref: node(id), label: id, preferred, onPress: () => {}});
  const screen = (...children: any[]) => React.createElement(App, null, ...children);
  const rows = (...ids: string[]) => React.createElement(Rows, {key: 'rows', ids});

  const focus = (view: any, id: string) => fireEvent(view.getByLabelText(id), 'focus', {currentTarget: nodes[id]});
  /** The overlay takes the focus, so the platform blurs what had it. */
  const cover = async (view: any, id: string) => {
    await pass(10.1);
    expect(view.getByText(COUNTS)).toBeTruthy();
    fireEvent(view.getByLabelText(id), 'blur', {});
    fireEvent(view.getByLabelText('Screensaver'), 'focus', {});
  };
  const wake = async () => {
    act(() => sendKey('select', 0));
    act(() => sendKey('select', 1));
    await pass(1);
  };
  beforeEach(() => void (got = []));

  it('goes to the row that took its place, and not before', async () => {
    const view = render(screen(other('rail'), rows('a', 'b', 'c')));
    focus(view, 'b');
    await cover(view, 'b');
    view.rerender(screen(other('rail'), rows('a', 'c')));
    await pass(1);
    expect(got).toEqual([]);
    view.rerender(screen(other('rail'), rows('a')));
    await pass(1);
    expect(got).toEqual([]);
    await wake();
    expect(got).toEqual(['a']);
  });

  it('goes to the fallback when no row is left', async () => {
    const view = render(screen(rows('a')));
    focus(view, 'a');
    await cover(view, 'a');
    view.rerender(screen(rows()));
    await pass(1);
    await wake();
    expect(got).toEqual(['fallback']);
  });

  it('goes back to a row that is still there', async () => {
    const view = render(screen(rows('a', 'b')));
    focus(view, 'b');
    await cover(view, 'b');
    view.rerender(screen(rows('b')));
    await pass(1);
    await wake();
    expect(got).toEqual(['b']);
  });

  it("goes to the open sheet's own first choice, else the screen's first control", async () => {
    const view = render(screen(other('rail'), other('tile'), other('close', true)));
    focus(view, 'tile');
    await cover(view, 'tile');
    view.rerender(screen(other('rail'), other('close', true)));
    await wake();
    expect(got).toEqual(['close']);
    view.rerender(screen(other('rail'), other('tile')));
    focus(view, 'tile');
    await cover(view, 'tile');
    view.rerender(screen(other('rail')));
    await wake();
    expect(got).toEqual(['close', 'rail']);
  });

  it('a text field that went is not given the focus either', async () => {
    const field = React.createElement(Field, {key: 'f', ref: node('field'), 'aria-label': 'field'});
    const view = render(screen(other('rail'), field));
    focus(view, 'field');
    await cover(view, 'field');
    view.rerender(screen(other('rail')));
    await wake();
    expect(got).toEqual(['rail']);
  });
});

test('typing in a field or the Drive search keeps it away', async () => {
  const type = async (view: any, field: any) => {
    for (let i = 0; i < 4; i++) {
      await pass(6);
      fireEvent.changeText(field(), 'abc'.slice(0, i));
    }
    expect(view.queryByText(COUNTS)).toBeNull();
    await pass(10.1);
    expect(view.getByText(COUNTS)).toBeTruthy();
    view.unmount();
    touchIdle();
  };
  const changed = jest.fn();
  const field = render(React.createElement(App, null, React.createElement(Field, {placeholder: 'Room password', onChangeText: changed})));
  await type(field, () => field.getByPlaceholderText('Room password'));
  expect(changed).toHaveBeenCalledTimes(4);
  const props: any = {session: {...SESSION, lanBase: 'http://lan', hubId: 'h', username: 'mia', role: 'user'}, onHome: () => {}, onExit: () => {}};
  const drive = render(React.createElement(App, null, React.createElement(DriveScreen, props)));
  await pass(0.1);
  fireEvent.press(drive.getByLabelText('Search'));
  await type(drive, () => drive.getByPlaceholderText('Search the drive'));
});

test('the protected-switch alert takes it away and keeps it away', async () => {
  const house = (modem: boolean) => ({...HOUSE, isAdmin: true, statusByDevice: {d1: {values: {a: true, b: false, modem}}}});
  const full = (h: any) => React.createElement(App, {house: h}, React.createElement(HouseOverlays, {house: h, inDrive: false, children: null}));
  const unknown = {...house(true), statusByDevice: {}};
  const view = render(full(unknown));
  await pass(10.1);
  expect(view.getByLabelText('Screensaver')).toBeTruthy();
  view.rerender(full(house(false)));
  await pass(1);
  expect(view.queryByLabelText('Screensaver')).toBeNull();
  await pass(60);
  expect(view.getByText('Protected control off')).toBeTruthy();
  expect(view.queryByLabelText('Screensaver')).toBeNull();
});

describe('pictures', () => {
  const pictures = (view: any) =>
    view.UNSAFE_queryAllByType(Image).map((i: any) => i.props).filter((p: any) => p.source?.uri).map((p: any) => ({...p, id: p.source.uri.split('/').pop()}));
  const ids = (view: any) => pictures(view).map((p: any) => p.id);
  const load = (view: any) => act(async () => pictures(view).at(-1).onLoad());

  beforeEach(() => {
    answer = () => ({idleSec: 10, imageSec: 5, images: ['a.jpg', 'b.jpg', 'c.jpg']});
  });

  it('go round with a fade, never more than two at a time', async () => {
    const view = render(el());
    await pass(10.1);
    expect(ids(view)).toEqual(['a.jpg']);
    expect(pictures(view)[0].source).toEqual({uri: 'http://hub/api/screensaver/images/a.jpg', headers: {Authorization: 'Bearer t'}});
    // A slow one is waited for.
    await pass(20);
    expect(ids(view)).toEqual(['a.jpg']);
    for (const [now, next] of [['a.jpg', 'b.jpg'], ['b.jpg', 'c.jpg'], ['c.jpg', 'a.jpg']]) {
      await load(view);
      await pass(2);
      expect(ids(view)).toEqual([now]);
      await pass(5);
      expect(ids(view)).toEqual([now, next]);
    }
  });

  it('one that fails is passed over and the last one stays', async () => {
    const view = render(el());
    await pass(10.1);
    await load(view);
    await pass(7);
    await act(async () => pictures(view).at(-1).onError());
    expect(ids(view)).toEqual(['a.jpg']);
    await pass(5.1);
    expect(ids(view)).toEqual(['a.jpg', 'c.jpg']);
  });

  it('stay, with the last settings, when the hub stops answering', async () => {
    const view = render(el());
    await pass(10.1);
    await load(view);
    answer = () => {
      throw new Error('down');
    };
    await pass(601);
    expect(ids(view)[0]).toBe('a.jpg');
    act(() => sendKey('select', 0));
    act(() => sendKey('select', 1));
    await pass(1);
    expect(view.queryByText(COUNTS)).toBeNull();
    await pass(9.2);
    expect(view.getByText(COUNTS)).toBeTruthy();
    expect(ids(view)).toEqual(['a.jpg']);
    view.unmount();
    // A fade under way ends by itself; nothing may start again.
    await pass(3);
    expect(jest.getTimerCount()).toBe(0);
  });
});
