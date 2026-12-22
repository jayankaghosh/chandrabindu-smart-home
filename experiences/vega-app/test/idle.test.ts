import React from 'react';
import {AppState, BackHandler, Text} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';
import {createWakeGate, touchIdle, useBack, useIdle, useKeepAwake, useRemote, useRemoteRoot, wakeGate} from '../src/tv/keys';
import {Focusable} from '../src/ui/Focusable';

const {sendKey} = require('@amazon-devices/react-native-kepler');
const pass = (sec: number) => act(() => jest.advanceTimersByTime(sec * 1000));
const key = (type: string, action: number) => act(() => sendKey(type, action));
let appState: (s: any) => void = () => {};
let back: () => boolean = () => false;

beforeEach(() => {
  jest.useFakeTimers();
  (AppState as any).currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_n, f: any) => ((appState = f), {remove: () => {}} as any));
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_n, f: any) => ((back = f), {remove: () => {}} as any));
  touchIdle();
});
afterEach(() => {
  wakeGate.arm(false);
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('the press that wakes the TV', () => {
  it('is swallowed whole: down, repeats and up; the next press is not', () => {
    const g = createWakeGate();
    g.arm(true);
    expect(g.key('select', false, 0)).toBe(true);
    // The first repeat comes later than the rest.
    for (let t = 500; t < 3000; t += 40) expect(g.key('select', false, t)).toBe(true);
    expect(g.pressed(3000)).toBe(true);
    expect(g.key('select', true, 3010)).toBe(true);
    expect(g.pressed(3010)).toBe(false);
    expect(g.key('select', false, 3050)).toBe(false);
    expect(g.key('select', true, 3100)).toBe(false);
  });

  it('takes other keys pressed while it is down with it', () => {
    const g = createWakeGate();
    g.arm(true);
    g.key('right', false, 0);
    expect(g.key('select', false, 100)).toBe(true);
    expect(g.key('select', true, 150)).toBe(true);
    expect(g.key('right', true, 200)).toBe(true);
    expect(g.key('select', false, 300)).toBe(false);
  });

  it('does not eat the remote when its release never comes', () => {
    const g = createWakeGate();
    g.arm(true);
    g.key('select', false, 0);
    expect(g.pressed(4000)).toBe(false);
    expect(g.key('down', false, 4000)).toBe(false);
  });

  it.each(['before', 'after'])('swallows Back once when the platform tells of it %s the key events', when => {
    const g = createWakeGate();
    g.arm(true);
    if (when === 'before') expect(g.back(0)).toBe(true);
    expect(g.key('back', false, 5)).toBe(true);
    expect(g.key('back', true, 90)).toBe(true);
    if (when === 'after') expect(g.back(95)).toBe(true);
    expect(g.key('back', false, 300)).toBe(false);
    expect(g.back(305)).toBe(false);
    expect(g.back(4000)).toBe(false);
  });

  it('lets everything through while nothing covers the screen', () => {
    const g = createWakeGate();
    expect([g.key('select', false, 0), g.key('select', true, 50), g.back(60), g.blocks(70)]).toEqual([false, false, false, false]);
  });

  it('reaches no screen, tile or Back handler', () => {
    const onKey = jest.fn();
    const onBack = jest.fn(() => true);
    const onPress = jest.fn();
    const Screen = () => {
      useRemoteRoot();
      useRemote(onKey, true);
      useBack(onBack, true);
      return React.createElement(Focusable, {label: 'Lamp', onPress, children: null});
    };
    const view = render(React.createElement(Screen));
    act(() => wakeGate.arm(true));
    key('select', 0);
    fireEvent.press(view.getByLabelText('Lamp'));
    key('select', 2);
    key('select', 1);
    fireEvent.press(view.getByLabelText('Lamp'));
    act(() => wakeGate.arm(true));
    key('back', 0);
    expect(back()).toBe(true);
    key('back', 1);
    expect([onKey, onBack, onPress].map(f => f.mock.calls.length)).toEqual([0, 0, 0]);

    key('select', 0);
    fireEvent.press(view.getByLabelText('Lamp'));
    key('select', 1);
    expect(back()).toBe(true);
    expect([onKey, onBack, onPress].map(f => f.mock.calls.length)).toEqual([2, 1, 1]);
  });
});

describe('useIdle', () => {
  const Probe = ({ms = 10000, awake = false}: {ms?: number; awake?: boolean}) => {
    useRemoteRoot();
    useKeepAwake(awake);
    return React.createElement(Text, null, useIdle(ms) ? 'idle' : 'in use');
  };
  const show = (props = {}) => render(React.createElement(Probe, props));

  it('turns true after the time with no key, and false at the next one', () => {
    const v = show();
    pass(9);
    key('left', 0);
    pass(9.9);
    expect(v.getByText('in use')).toBeTruthy();
    pass(0.2);
    expect(v.getByText('idle')).toBeTruthy();
    key('left', 0);
    expect(v.getByText('in use')).toBeTruthy();
    pass(10.1);
    expect(v.getByText('idle')).toBeTruthy();
  });

  it('goes by a new time at once, counted from the last key', () => {
    const v = show({ms: 120000});
    pass(30);
    v.rerender(React.createElement(Probe, {ms: 40000}));
    pass(9);
    expect(v.getByText('in use')).toBeTruthy();
    pass(2);
    expect(v.getByText('idle')).toBeTruthy();
  });

  it('does not run in the background, and starts again on return', () => {
    const v = show();
    pass(8);
    act(() => appState('background'));
    pass(600);
    expect(v.getByText('in use')).toBeTruthy();
    act(() => appState('active'));
    pass(9);
    expect(v.getByText('in use')).toBeTruthy();
    pass(2);
    expect(v.getByText('idle')).toBeTruthy();
    act(() => appState('background'));
    expect(v.getByText('in use')).toBeTruthy();
  });

  it('stays away while something keeps the TV awake', () => {
    const v = show({awake: true});
    pass(600);
    expect(v.getByText('in use')).toBeTruthy();
    v.rerender(React.createElement(Probe, {awake: false}));
    pass(10.1);
    expect(v.getByText('idle')).toBeTruthy();
    v.unmount();
    expect(jest.getTimerCount()).toBe(0);
  });
});
