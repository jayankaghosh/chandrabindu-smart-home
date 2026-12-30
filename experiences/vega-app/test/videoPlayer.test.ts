import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import {AppState, BackHandler, Text} from 'react-native';

const mockStore: Record<string, string> = {};
jest.mock(
  '@amazon-devices/react-native-async-storage__async-storage',
  () => ({
    getItem: async (k: string) => mockStore[k] ?? null,
    setItem: async (k: string, v: string) => void (mockStore[k] = v),
    removeItem: async (k: string) => void delete mockStore[k],
    getAllKeys: async () => Object.keys(mockStore),
    multiGet: async (ks: string[]) => ks.map(k => [k, mockStore[k] ?? null]),
  }),
  {virtual: true},
);
const mockHeard = new Map<object, (e: {type: string; action: 0 | 1}) => void>();
const mockKey = (e: {type: string; action: 0 | 1}) => [...mockHeard.values()].forEach(f => f(e));
jest.mock('../src/tv/keys', () => ({
  ...jest.requireActual('../src/tv/keys'),
  useRemote: (h: any, active: boolean) => {
    const {useEffect, useRef} = require('react');
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const me = useRef({}).current;
    active ? mockHeard.set(me, h) : mockHeard.delete(me);
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useEffect(() => () => void mockHeard.delete(me), [me]);
  },
}));

/** What the film reader hands over; null: a film it can't read, which the plain player then gets. */
let mockFeed: any = null;
jest.mock('../src/drive/mkv/feed', () => ({
  openFeed: async () => {
    if (!mockFeed) throw new Error('unsupported');
    if (mockFeed instanceof Error) throw mockFeed;
    return mockFeed;
  },
}));

/** Plays in step with the fake clock. `refuse`: like MKV on the stick, `seeked` fires and nothing moves. */
class MockPlayer {
  static last: MockPlayer;
  static refuse = false;
  static stallAfter: number | null = null;
  duration = 7200;
  paused = true;
  ended = false;
  autoplay = true;
  playbackRate = 1;
  seeks: number[] = [];
  private at = 0;
  private since = 0;
  private limit = Infinity;
  private on: Record<string, (() => void)[]> = {};
  constructor() {
    MockPlayer.last = this;
  }
  async initialize() {}
  async deinitialize() {}
  addEventListener(n: string, f: () => void) {
    (this.on[n] ??= []).push(f);
  }
  emit(n: string) {
    this.on[n]?.forEach(f => f());
  }
  src = '';
  setSrcWithCustomHeaders(url: string) {
    this.src = url;
    this.land(0);
  }
  setSurfaceHandle() {
    this.emit('loadedmetadata');
  }
  clearSurfaceHandle() {}
  private land(sec: number) {
    this.at = sec;
    this.since = Date.now();
    this.limit = MockPlayer.stallAfter === null ? Infinity : sec + MockPlayer.stallAfter;
  }
  get currentTime() {
    return Math.min(this.limit, this.duration || Infinity, this.at + (this.paused ? 0 : (Date.now() - this.since) / 1000));
  }
  set currentTime(sec: number) {
    this.seeks.push(sec);
    if (!MockPlayer.refuse) {
      this.ended = sec >= this.duration;
      this.land(sec);
    }
    this.emit('seeked');
  }
  play() {
    this.since = Date.now();
    this.paused = false;
    this.emit('playing');
  }
  /** Runs out; the platform leaves `paused` false. */
  finish() {
    this.land(this.duration);
    this.ended = true;
    this.emit('ended');
  }
  pause() {
    this.at = this.currentTime;
    this.paused = true;
    this.emit('pause');
  }
}
jest.mock('@amazon-devices/react-native-w3cmedia', () => ({
  VideoPlayer: function () {
    return new MockPlayer();
  },
  KeplerVideoSurfaceView: ({onSurfaceViewCreated}: any) => {
    const {useEffect} = require('react');
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useEffect(() => onSurfaceViewCreated('s'), []);
    return null;
  },
}));

import {HubError} from '../src/api/hub';
import {episodeTitle} from '../src/drive/series';
import {HouseContext, lightsFor, pickableRooms} from '../src/home/lights';
import {VideoPlayer} from '../src/drive/VideoPlayer';
import {touchIdle, useIdle} from '../src/tv/keys';

const KEY = 'drive-resume:h1|mia|Films/Film.mkv';
const entry: any = {path: 'Films/Film.mkv', name: 'Film.mkv', parent: 'Films', kind: 'video', size: 1, mtime: 0};
const MP4: any = {...entry, path: 'Films/Film.mp4', name: 'Film.mp4'};
const CANT = "This film can't play on this TV";
const FAILED_FILM = "Couldn't play this film";
const LOST = 'The hub stopped answering';
const NO_JUMP = "Can't jump in this film";
const place = () => (mockStore[KEY] ? Number(mockStore[KEY].split(':')[0]) / 1000 : null);
/** One act: timers set by an effect of what happens in it only start after it. */
const pass = (sec: number) => act(() => jest.advanceTimersByTimeAsync(sec * 1000));
const down = (type: string) => act(() => mockKey({type, action: 0}));
const up = (type: string) => act(() => mockKey({type, action: 1}));
const tap = async (type: string) => {
  down(type);
  await pass(0.1);
  up(type);
};
let backs: (() => boolean)[] = [];
let appState: (s: any) => void = () => {};

async function open(startAtMs: number | null = 0, film = entry, onNext: jest.Mock = jest.fn(() => null), more: any = {}) {
  const onClose = jest.fn();
  const view = render(
    React.createElement(VideoPlayer, {entry: film, row: [film], lanBase: 'http://lan', token: 't', hubId: 'h1', username: 'mia', startAtMs, title: {name: 'Film'}, onClose, onNext, ...more}),
  );
  await pass(0);
  return {view, onClose, onNext, p: MockPlayer.last};
}

beforeEach(() => {
  jest.useFakeTimers();
  for (const k of Object.keys(mockStore)) delete mockStore[k];
  mockFeed = null;
  MockPlayer.refuse = false;
  MockPlayer.stallAfter = null;
  MockPlayer.last = undefined as any;
  (globalThis as any).fetch = jest.fn(async () => ({status: 200, json: async () => ({entries: []}), text: async () => '{"entries":[]}'}));
  backs = [];
  (AppState as any).currentState = 'active';
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_n, f: any) => (backs.push(f), {remove: () => {}} as any));
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_n, f: any) => ((appState = f), {remove: () => {}} as any));
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('a refused jump', () => {
  it('never closes a film that plays on, and the bar goes back to the real time', async () => {
    const {view, p} = await open();
    await pass(60);
    MockPlayer.refuse = true;
    await tap('right');
    expect(p.seeks).toHaveLength(1);
    await pass(1);
    expect(view.getByText('1:01')).toBeTruthy();
    await pass(30);
    expect(view.queryByText(CANT)).toBeNull();
    down('down');
    expect(view.getByText('1:31')).toBeTruthy();
    // And saving goes on from where the film really is.
    expect(place()).toBeGreaterThan(80);
    expect(place()).toBeLessThan(92);
  });

  it('at resume plays from the start and keeps the saved place', async () => {
    MockPlayer.refuse = true;
    mockStore[KEY] = '1800000:7200000:1';
    const {view, onClose} = await open(1800000);
    await pass(300);
    await pass(5);
    expect(view.queryByText(CANT)).toBeNull();
    act(() => void backs[backs.length - 1]());
    expect(onClose).toHaveBeenCalled();
    expect(mockStore[KEY]).toBe('1800000:7200000:1');
  });

  it('back to the start right after a refused resume keeps the saved place', async () => {
    MockPlayer.refuse = true;
    mockStore[KEY] = '1800000:7200000:1';
    const {p} = await open(1800000);
    await pass(2);
    await tap('left');
    expect(p.seeks).toEqual([1800, 0]);
    await pass(30);
    expect(mockStore[KEY]).toBe('1800000:7200000:1');
  });

  it('to a marker close by after a refused resume keeps the saved place', async () => {
    MockPlayer.refuse = true;
    mockStore[KEY] = '1800000:7200000:1';
    const {p} = await open(1800000);
    await pass(60);
    down('right');
    await pass(0.55);
    up('right');
    await tap('select');
    expect(p.seeks).toHaveLength(2);
    await pass(30);
    expect(mockStore[KEY]).toBe('1800000:7200000:1');
  });

  it('after the end is not a film that cannot play', async () => {
    const {view, p} = await open(0, MP4);
    await pass(60);
    act(() => p.finish());
    await pass(1);
    MockPlayer.refuse = true;
    await tap('select');
    expect(p.seeks).toEqual([0]);
    await pass(2);
    expect(view.getByText(NO_JUMP)).toBeTruthy();
    await pass(20);
    expect(view.queryByText(CANT)).toBeNull();
    down('left');
    await pass(2);
    up('left');
    await tap('select');
    expect(p.seeks).toHaveLength(2);
    await pass(20);
    expect(view.queryByText(CANT)).toBeNull();
  });

  it.each(['select', 'tap'])('is said briefly on the bar while the film plays on (%s)', async how => {
    const {view, p} = await open();
    await pass(60);
    MockPlayer.refuse = true;
    if (how === 'tap') await tap('right');
    else {
      down('right');
      await pass(2);
      up('right');
      await tap('select');
    }
    await pass(2);
    expect(view.getByText(NO_JUMP)).toBeTruthy();
    expect(p.paused).toBe(false);
    await pass(5);
    expect(view.queryByText(NO_JUMP)).toBeNull();
    // Gone for good, not just hidden with the bar.
    down('down');
    expect(view.queryByText(NO_JUMP)).toBeNull();
  });
});

test('a jump that works says nothing, replaying from the end included', async () => {
  const {view, p} = await open(0, MP4);
  const quiet = async () => {
    for (let i = 0; i < 8; i++) {
      await pass(0.5);
      expect(view.queryByText(NO_JUMP)).toBeNull();
    }
  };
  await pass(60);
  await tap('right');
  await quiet();
  act(() => p.finish());
  await quiet();
  await tap('right');
  await quiet();
  await tap('select');
  await quiet();
  expect(p.currentTime).toBeLessThan(10);
});

describe('a format this TV cannot play still gets the message', () => {
  beforeEach(() => {
    MockPlayer.stallAfter = 0.56;
  });
  it('at the start', async () => {
    const {view} = await open();
    await pass(12);
    expect(view.getByText(CANT)).toBeTruthy();
  });
  it('after resuming, without touching the saved place', async () => {
    mockStore[KEY] = '1800000:7200000:1';
    const {view} = await open(1800000);
    await pass(12);
    expect(view.getByText(CANT)).toBeTruthy();
    expect(mockStore[KEY]).toBe('1800000:7200000:1');
  });
});

describe('a film that has played stops', () => {
  const stall = async (film = MP4) => {
    const o = await open(0, film);
    await pass(60);
    MockPlayer.stallAfter = 0.56;
    await tap('right');
    return o;
  };
  it('with the hub gone: says so, and keeps the place', async () => {
    const {view} = await stall();
    (globalThis as any).fetch = jest.fn(async () => {
      throw new Error('down');
    });
    await pass(16);
    expect(view.getByText(LOST)).toBeTruthy();
    expect(mockStore['drive-resume:h1|mia|Films/Film.mp4']).toBeTruthy();
  });
  it('with a slow hub: waits once more, and never blames the format', async () => {
    const {view} = await stall();
    await pass(12);
    expect(view.queryByText(CANT)).toBeNull();
    expect(view.queryByText(FAILED_FILM)).toBeNull();
    await pass(12);
    expect(view.getByText(FAILED_FILM)).toBeTruthy();
  });
  it('and starts again by itself: nothing is said', async () => {
    const {view, p} = await stall();
    await pass(12);
    MockPlayer.stallAfter = null;
    act(() => void (p.currentTime = 80));
    await pass(30);
    expect(view.queryByText(FAILED_FILM)).toBeNull();
    expect(p.paused).toBe(false);
  });
  it('with an error and the hub gone: says so', async () => {
    const {view, p} = await open(0, MP4);
    await pass(60);
    (globalThis as any).fetch = jest.fn(async () => {
      throw new Error('down');
    });
    act(() => p.emit('error'));
    await pass(5);
    expect(view.getByText(LOST)).toBeTruthy();
  });
});

test('Home while a film opens: it waits paused, and Select plays it', async () => {
  const play = jest.spyOn(MockPlayer.prototype, 'play').mockImplementationOnce(function (this: MockPlayer) {
    this.paused = false;
  });
  const {p} = await open(0, MP4);
  act(() => appState('background'));
  act(() => appState('active'));
  expect(p.paused).toBe(true);
  play.mockClear();
  await tap('select');
  expect(play).toHaveBeenCalled();
});

test('an accepted jump saves the new place once the film plays there', async () => {
  const {p} = await open(1800000);
  await pass(10);
  await tap('left');
  await pass(8);
  expect(p.currentTime).toBeGreaterThan(1800);
  act(() => p.pause());
  expect(place()).toBeCloseTo(p.currentTime, 0);
});

describe('hold to scan', () => {
  const HINT = 'Select to play from here, Back to return';
  const back = () => act(() => void backs[backs.length - 1]());
  /** Plays a minute, then holds `type` for `sec`. */
  const hold = async (type: string, sec: number) => {
    down(type);
    await pass(sec);
    up(type);
  };
  const setup = async () => {
    const o = await open();
    await pass(60);
    return o;
  };

  it('a tap jumps 10 s, once', async () => {
    const {p} = await setup();
    await tap('right');
    expect(p.seeks).toHaveLength(1);
    expect(p.seeks[0]).toBeCloseTo(70.1, 1);
    await tap('skip_backward');
    expect(p.seeks).toHaveLength(2);
    expect(p.paused).toBe(false);
  });

  it('a hold pauses and scans without jumping; release stops it there', async () => {
    const {view, p} = await setup();
    down('right');
    await pass(1.5);
    expect(p.paused).toBe(true);
    expect(view.getByText('2x')).toBeTruthy();
    expect(view.getByText(HINT)).toBeTruthy();
    await pass(1.5);
    expect(view.getByText('3x')).toBeTruthy();
    up('right');
    expect(view.queryByText('3x')).toBeNull();
    const shown = view.getByText(/^-1:/).props.children;
    await pass(20);
    expect(view.getByText(/^-1:/).props.children).toBe(shown);
    expect(view.getByText(HINT)).toBeTruthy();
    expect(p.seeks).toEqual([]);
  });

  it('Select makes one jump to the marker and plays', async () => {
    const {view, p} = await setup();
    await hold('skip_forward', 1.5);
    await tap('right');
    await tap('select');
    expect(p.seeks).toHaveLength(1);
    // 60.5 s when the hold began, 1 s at 60 s a second, and a tap.
    expect(p.seeks[0]).toBeCloseTo(130.5, 0);
    expect(p.paused).toBe(false);
    expect(view.queryByText(HINT)).toBeNull();
    await pass(10);
    expect(place()).toBeGreaterThan(130);
  });

  it('Back returns with no jump and plays on, and only the next Back closes', async () => {
    const {view, p, onClose} = await setup();
    await hold('left', 1.5);
    back();
    expect(p.seeks).toEqual([]);
    expect(p.paused).toBe(false);
    expect(p.currentTime).toBeCloseTo(60.5, 0);
    expect(view.queryByText(HINT)).toBeNull();
    // The controls are still up: Back takes those away first.
    back();
    expect(onClose).not.toHaveBeenCalled();
    back();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Back leaves a film that was paused paused', async () => {
    const {p} = await setup();
    await tap('select');
    await hold('right', 1);
    back();
    expect(p.paused).toBe(true);
    expect(p.seeks).toEqual([]);
  });

  it('Up does nothing', async () => {
    const {view} = await setup();
    await hold('right', 1);
    await tap('up');
    expect(view.queryByText('Subtitle size')).toBeNull();
    expect(view.getByText(HINT)).toBeTruthy();
  });

  it('the Play key carries on from where the film was', async () => {
    const {view, p} = await setup();
    await hold('right', 1);
    act(() => p.play());
    expect(view.queryByText(HINT)).toBeNull();
    expect(p.seeks).toEqual([]);
    expect(p.paused).toBe(false);
  });

  it('leaving the app stops it with no release, and saves the original place', async () => {
    const {view, p} = await setup();
    down('right');
    await pass(1.5);
    act(() => appState('background'));
    await pass(5);
    expect(view.queryByText(HINT)).toBeNull();
    expect(p.paused).toBe(true);
    expect(p.seeks).toEqual([]);
    expect(place()).toBeCloseTo(60.5, 0);
    view.unmount();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('running to the end neither ends the film nor starts up next', async () => {
    const {p, onNext} = await setup();
    await hold('right', 40);
    expect(onNext).not.toHaveBeenCalled();
    await tap('select');
    expect(p.seeks).toEqual([7197]);
  });

  it('a clip of 3 s or less never goes past its end', async () => {
    const {view, p} = await open();
    p.duration = 2.5;
    await pass(1);
    await hold('right', 5);
    expect(view.getByText('-0:02')).toBeTruthy();
    await tap('select');
    expect(p.seeks).toEqual([0]);
  });

  it('does nothing while the duration is unknown', async () => {
    const {view, p} = await open();
    p.duration = NaN;
    await pass(5);
    await hold('right', 5);
    expect(view.queryByText(HINT)).toBeNull();
    expect(p.paused).toBe(false);
    expect(p.seeks).toEqual([]);
  });
});

describe('Home on the up next card', () => {
  const next = {entry: {...entry, path: 'Films/Two.mp4', name: 'Two.mp4'}, title: {name: 'Two'}, startAtMs: null};

  it('stops the countdown, and the finished film stays', async () => {
    const {view, p, onClose} = await open(0, entry, jest.fn(() => next));
    await pass(60);
    act(() => p.finish());
    expect(view.getByText(/^Up next in/)).toBeTruthy();
    act(() => appState('background'));
    await pass(30);
    expect(MockPlayer.last).toBe(p);
    act(() => appState('active'));
    await pass(30);
    expect(view.queryByText(/^Up next in/)).toBeNull();
    expect(MockPlayer.last).toBe(p);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('a film that opens while the app is away starts paused', async () => {
    (AppState as any).currentState = 'background';
    const {p} = await open();
    await pass(20);
    expect(p.paused).toBe(true);
    act(() => appState('active'));
    await tap('select');
    expect(p.paused).toBe(false);
  });
});

describe('the screensaver', () => {
  const Idle = () => React.createElement(Text, null, useIdle(10000) ? 'idle' : 'in use');
  beforeEach(() => touchIdle());

  it('stays away while a film loads, plays and is paused', async () => {
    const view = render(React.createElement(Idle));
    await open();
    await pass(60);
    expect(MockPlayer.last.paused).toBe(false);
    expect(view.getByText('in use')).toBeTruthy();
    await tap('select');
    await pass(300);
    expect(MockPlayer.last.paused).toBe(true);
    expect(view.getByText('in use')).toBeTruthy();
  });
});

describe('Select on the up next card', () => {
  const next = {entry: {...entry, path: 'Films/Two.mp4', name: 'Two.mp4'}, title: {name: 'Two'}, startAtMs: null};
  const RESUME = 'Resume from 30:00';
  const ended = async () => {
    mockStore['drive-resume:h1|mia|Films/Two.mp4'] = '1800000:7200000:1';
    const o = await open(0, MP4, jest.fn(() => next));
    await pass(60);
    return o;
  };

  it('opens the next film when the key comes up, so its question gets a press of its own', async () => {
    const {view, p} = await ended();
    act(() => p.finish());
    down('select');
    await pass(0.1);
    expect(view.queryByText(RESUME)).toBeNull();
    up('select');
    await pass(0);
    expect(view.getByText(RESUME)).toBeTruthy();
  });

  it('held through the countdown still waits for the key to come up', async () => {
    const {view, p} = await ended();
    act(() => p.finish());
    down('select');
    await pass(12);
    expect(view.queryByText(RESUME)).toBeNull();
    up('select');
    await pass(0);
    expect(view.getByText(RESUME)).toBeTruthy();
  });

  it('does nothing when the key went down before the film ended', async () => {
    const {view, p} = await ended();
    down('select');
    act(() => p.finish());
    down('select');
    up('select');
    await pass(1);
    expect(view.getByText(/^Up next in/)).toBeTruthy();
  });
});

const back = () => act(() => void backs[backs.length - 1]());
const press = (view: any, label: string) => act(async () => void fireEvent.press(view.getByLabelText(label)));
const track = (no: number, lang: string, name = ''): any => ({no, kind: 'audio', lang, name});
const feedOf = (over: any = {}) => {
  let sound = over.audios?.[0] ?? null;
  return {
    audios: [],
    texts: [],
    seeks: [] as number[],
    closed: false,
    attach(p: any, startMs: number, failed: any) {
      this.failed = failed;
      if (startMs) p.currentTime = startMs / 1000;
    },
    failed: (_e: unknown) => {},
    seek(ms: number) {
      this.seeks.push(ms);
      MockPlayer.last.currentTime = ms / 1000;
    },
    audio: () => sound,
    setAudio: (t: any) => (sound = t),
    cues: () => [],
    readyMs: () => 90000,
    starved: () => false,
    close() {
      this.closed = true;
    },
    ...over,
  };
};

describe('a film read in pieces', () => {
  it('jumps through the reader, taps adding up, and saves the new place', async () => {
    const f = (mockFeed = feedOf());
    const {view, p} = await open();
    expect(p.src).toBe('');
    await pass(60);
    await tap('right');
    await tap('right');
    expect(f.seeks).toHaveLength(2);
    expect(f.seeks[1]).toBeGreaterThan(79000);
    expect(view.getByText('+20 s')).toBeTruthy();
    await pass(8);
    act(() => p.pause());
    expect(place()).toBeCloseTo(p.currentTime, 0);
  });

  it('jumps made while paused are kept on leaving', async () => {
    mockFeed = feedOf();
    const {p} = await open();
    await pass(60);
    act(() => p.pause());
    await tap('right');
    await tap('right');
    await pass(2);
    back();
    back();
    expect(place()).toBeGreaterThan(79);
  });

  it('a Left held long enough to repeat closes the panel and leaves the film alone', async () => {
    const f = (mockFeed = feedOf());
    const {p} = await open();
    await pass(60);
    await tap('up');
    down('left');
    await pass(0.4);
    down('left');
    await pass(0.1);
    down('left');
    await pass(1);
    up('left');
    expect(f.seeks).toEqual([]);
    expect(p.paused).toBe(false);
  });

  it('taps faster than the player lands still add up', async () => {
    const f = (mockFeed = feedOf({seek(ms: number) { this.seeks.push(ms); }}));
    await open();
    await pass(60);
    await tap('right');
    await tap('right');
    await tap('right');
    expect(f.seeks[2] - f.seeks[0]).toBe(20000);
  });

  it('is let go when the player closes', async () => {
    const f = (mockFeed = feedOf());
    const {view} = await open();
    await pass(10);
    view.unmount();
    expect(f.closed).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('a slow network is no film that cannot play, a hub that is gone says so and keeps the place', async () => {
    let slow = false;
    const f = (mockFeed = feedOf({starved: () => slow}));
    const {view, p} = await open();
    await pass(60);
    slow = true;
    p.duration = p.currentTime;
    await tap('left');
    p.duration = 7200;
    MockPlayer.stallAfter = 0;
    await tap('left');
    await pass(25);
    expect(view.queryByText(CANT)).toBeNull();
    act(() => f.failed(new HubError('unreachable', 'x')));
    expect(view.getByText('The hub stopped answering')).toBeTruthy();
    expect(place()).toBeGreaterThan(40);
  });

  it('an error before it has played gives the file to the plain player', async () => {
    mockFeed = feedOf();
    await open();
    act(() => MockPlayer.last.emit('error'));
    await pass(1);
    expect(MockPlayer.last.src).toContain('Film.mkv');
    expect(MockPlayer.last.paused).toBe(false);
  });

  it('offers its sounds by language and the subtitles inside', async () => {
    const line = {start: 0, end: 7200, text: 'Hello'};
    const audios = [track(2, 'eng', 'DTS @ 1.5 mbps'), track(3, 'eng', 'Commentary')];
    const f = (mockFeed = feedOf({audios, texts: [track(4, 'eng')], cues: () => [line]}));
    const {view} = await open();
    await pass(5);
    await tap('up');
    await press(view, 'English, commentary');
    expect(f.audio()).toBe(audios[1]);
    expect(view.queryByText('Hello')).toBeNull();
    await act(async () => void fireEvent.press(view.getAllByLabelText('English').pop()!));
    await pass(1);
    expect(view.getByText('Hello')).toBeTruthy();
    expect(mockStore['drive-subs']).toBe('en');
    await press(view, 'Large');
    expect(mockStore['drive-cue-size']).toBe('large');
    down('left');
    expect(view.queryByText('Subtitle size')).toBeNull();
  });
});

describe('the buttons', () => {
  const eps = [1, 2, 3, 4, 5].map(n => ({season: 1, number: n, title: `Part ${n}`, entry: {...entry, path: `Lost/${n}.mp4`, name: `${n}.mp4`}}));
  const lost: any = {id: 'l', folder: 'Lost', title: 'Lost', episodes: eps};
  const nextOf = () =>
    jest.fn((e: any) => {
      const n = eps[eps.findIndex(x => x.entry.path === e.path) + 1];
      return n ? {entry: n.entry, title: episodeTitle(lost, n), startAtMs: null} : null;
    });
  const show = async (n = 0) => {
    const onNext = nextOf();
    const o = await open(0, eps[n].entry, onNext, {series: lost, title: episodeTitle(lost, eps[n])});
    await pass(10);
    return o;
  };

  it('come with Down, go with Up or Back, and the film plays on', async () => {
    const {view, p, onClose} = await show();
    expect(view.queryByLabelText('Speed')).toBeNull();
    await tap('down');
    expect(view.getByLabelText('Episodes')).toBeTruthy();
    // Without the house there are no lights to offer.
    expect(view.queryByLabelText('Lights')).toBeNull();
    await tap('up');
    expect(view.queryByLabelText('Speed')).toBeNull();
    await tap('down');
    back();
    expect(view.queryByLabelText('Speed')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(p.paused).toBe(false);
    expect(p.seeks).toEqual([]);
  });

  it('go by themselves after a while', async () => {
    const {view} = await show();
    await tap('down');
    await pass(9);
    expect(view.getByLabelText('Speed')).toBeTruthy();
    await pass(2);
    expect(view.queryByLabelText('Speed')).toBeNull();
  });

  it('speed holds for the next episode too', async () => {
    const {view, p} = await show();
    await tap('down');
    await press(view, 'Speed');
    await press(view, '1.5x');
    expect(p.playbackRate).toBe(1.5);
    back();
    await press(view, 'Next');
    await pass(1);
    expect(MockPlayer.last).not.toBe(p);
    expect(MockPlayer.last.playbackRate).toBe(1.5);
  });

  it('another episode can be chosen, with how far each one got', async () => {
    mockStore['drive-resume:h1|mia|Lost/1.mp4'] = '7100000:7200000:1';
    mockStore['drive-resume:h1|mia|Lost/3.mp4'] = '1800000:7200000:1';
    const {view} = await show(1);
    await tap('down');
    await press(view, 'Episodes');
    await pass(0);
    expect(view.getByText('Watched')).toBeTruthy();
    expect(view.getByText('90 min left')).toBeTruthy();
    expect(view.getByText('Playing now')).toBeTruthy();
    await press(view, '4. Part 4');
    await pass(1);
    expect(MockPlayer.last.src).toContain('Lost%2F4.mp4');
  });

  it('Start over goes to the start and plays', async () => {
    const {view, p} = await show();
    await tap('down');
    await press(view, 'Start over');
    expect(p.seeks).toEqual([0]);
    expect(p.paused).toBe(false);
  });

  it('paused for a while shows what is on and what comes next', async () => {
    const {view} = await show();
    await tap('select');
    await pass(2);
    expect(view.queryByText("You're watching")).toBeNull();
    await pass(2);
    expect(view.getByText("You're watching")).toBeTruthy();
    expect(view.getByText(/min left · Next: Part 2/)).toBeTruthy();
    await tap('select');
    expect(view.queryByText("You're watching")).toBeNull();
  });

  it('paused for a while also tells what the episode is about, and so does the list for the one in focus', async () => {
    eps.forEach((e: any) => (e.description = `About part ${e.number}.`));
    try {
      const {view} = await show(1);
      await tap('select');
      await pass(4);
      expect(view.getByText('About part 2.')).toBeTruthy();
      await tap('select');
      expect(view.queryByText('About part 2.')).toBeNull();
      await tap('down');
      await press(view, 'Episodes');
      await pass(0);
      expect(view.getByText('About part 2.')).toBeTruthy();
      fireEvent(view.getByLabelText('4. Part 4'), 'focus', {});
      expect(view.getByText('About part 4.')).toBeTruthy();
      expect(view.queryByText('About part 2.')).toBeNull();
    } finally {
      eps.forEach((e: any) => delete e.description);
    }
  });

  const finish = async () => {
    act(() => MockPlayer.last.finish());
    await pass(12);
  };
  it('asks after three episodes with no key, and any key starts the count again', async () => {
    const {view, onClose} = await show();
    await finish();
    await finish();
    await tap('right');
    await pass(3);
    await finish();
    await finish();
    expect(view.queryByText('Still watching Lost?')).toBeNull();
    const last = MockPlayer.last;
    act(() => last.finish());
    await pass(60);
    expect(MockPlayer.last).toBe(last);
    // The last episode has none after it, so nothing is asked there.
    expect(view.queryByText('Still watching Lost?')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
  describe('the next episode before the end', () => {
    const CARD = /^Next episode in/;
    afterEach(() => eps.forEach((e: any) => delete e.nextAt));
    const at = async (sec: number) => {
      act(() => void (MockPlayer.last.currentTime = sec));
      await pass(1);
    };
    const no = async () => {
      await tap('back');
      back();
    };
    it('comes at its time, counts this one as watched and turns to it', async () => {
      (eps[0] as any).nextAt = 7000;
      const {view} = await show();
      await pass(3);
      await at(6990);
      expect(view.queryByText(CARD)).toBeNull();
      await pass(10);
      expect(view.getByText(CARD)).toBeTruthy();
      await pass(12);
      expect(MockPlayer.last.src).toContain('Lost%2F2.mp4');
      expect(mockStore['drive-resume:h1|mia|Lost/1.mp4']).toMatch(/^7200000:7200000:/);
    });
    it('comes 5 seconds before the end without one, and turns as it ends', async () => {
      const {view} = await show();
      await pass(3);
      await at(7190);
      expect(view.queryByText(CARD)).toBeNull();
      await pass(5);
      expect(view.getByText(/^Next episode in [45]$/)).toBeTruthy();
      await pass(5);
      expect(MockPlayer.last.src).toContain('Lost%2F2.mp4');
    });
    it('after a no at the credits it comes back only at the end, and a jump back starts over', async () => {
      (eps[0] as any).nextAt = 7000;
      const {view} = await show();
      await pass(3);
      await at(7001);
      expect(view.getByText(CARD)).toBeTruthy();
      await no();
      await pass(20);
      expect(view.queryByText(CARD)).toBeNull();
      const p = MockPlayer.last;
      act(() => p.finish());
      expect(view.getByText('Next episode in 10')).toBeTruthy();
      await no();
      await at(6000);
      expect(view.queryByText(CARD)).toBeNull();
      act(() => p.play());
      p.ended = false;
      await at(7001);
      expect(view.getByText(CARD)).toBeTruthy();
    });
    it('waits while the episode is paused', async () => {
      (eps[0] as any).nextAt = 7000;
      const {view} = await show();
      await pass(3);
      await at(7001);
      const p = MockPlayer.last;
      act(() => p.pause());
      await pass(30);
      expect(MockPlayer.last).toBe(p);
      expect(view.getByText(CARD)).toBeTruthy();
    });
  });
  it('waits for the answer, then goes on', async () => {
    const {view} = await show();
    await finish();
    await finish();
    const third = MockPlayer.last;
    await finish();
    await pass(60);
    expect(view.getByText('Still watching Lost?')).toBeTruthy();
    expect(MockPlayer.last).toBe(third);
    await press(view, 'Keep watching');
    await pass(1);
    expect(MockPlayer.last.src).toContain('Lost%2F4.mp4');
  });
});

describe('the lights', () => {
  const fn = (code: string, name: string, more: any = {}) => ({code, name, type: 'Boolean', ...more});
  const rooms: any[] = [
    {id: 'liv', name: 'Living Room', devices: [{id: 'a', name: 'P', functions: [fn('1', 'Lamp'), fn('2', 'Modem', {protected: true}), fn('3', 'Mains', {superProtected: true}), fn('child_lock', 'Lock'), fn('f', 'Fan', {type: 'Enum', range: ['0', '25', '50', '75', '100']})]}]},
    {id: 'bed', name: 'Bedroom', devices: [{id: 'b', name: 'P', functions: [fn('1', 'Night light'), fn('2', 'Other')]}]},
    {id: 'off', name: 'Study', locked: true, unlocked: false, devices: [{id: 'c', name: 'P', functions: [fn('1', 'Desk')]}]},
  ];
  const house: any = () => ({
    rooms,
    favourites: [{deviceId: 'a', code: '1'}, {deviceId: 'b', code: '1'}, {deviceId: 'c', code: '1'}],
    routines: [{id: 'r', name: 'Movie time'}],
    runningRoutines: {},
    routineResults: {},
    statusByDevice: {a: {reachable: true, values: {1: true, f: '50'}}, b: {reachable: true, values: {}}},
    send: jest.fn(async () => true),
    runRoutine: jest.fn(),
  });

  it('are this room, favourites elsewhere and routines, never the protected or locked ones', () => {
    const names = (l: any[]) => l.map(c => c.fn.name);
    const l = lightsFor(house(), 'liv');
    expect(names(l.here)).toEqual(['Lamp', 'Fan']);
    expect(names(l.favourites)).toEqual(['Night light']);
    expect(names(lightsFor(house(), '').favourites)).toEqual(['Lamp', 'Night light']);
    expect(pickableRooms(house().rooms).map(r => r.id)).not.toContain('off');
  });

  it('offers a plug as its switch alone', () => {
    const plug = {id: 'p', name: 'Plug', plug: true, functions: [{code: 's', name: 'Heater', type: 'Boolean'}, {code: 't', name: 'Timer', type: 'Integer'}]};
    const h = {...house(), rooms: [{id: 'den', name: 'Den', devices: [plug]}]};
    expect(lightsFor(h, 'den').here.map(c => c.fn.code)).toEqual(['s']);
  });

  it('Select on a dimmer just stepped sends only its own value', async () => {
    const dim = {code: 'd', name: 'Dimmer', type: 'Integer', min: 0, max: 1000, step: 100};
    mockStore['tv-room:h1'] = 'den';
    const h = {...house(), rooms: [{id: 'den', name: 'Den', devices: [{id: 'x', name: 'P', functions: [dim]}]}], favourites: [], statusByDevice: {x: {reachable: true, values: {d: 500}}}};
    const view = render(
      React.createElement(
        HouseContext.Provider,
        {value: h},
        React.createElement(VideoPlayer, {entry: MP4, row: [MP4], lanBase: 'http://lan', token: 't', hubId: 'h1', username: 'mia', startAtMs: 0, title: {name: 'Film'}, onClose: jest.fn()}),
      ),
    );
    await pass(10);
    await tap('down');
    await press(view, 'Lights');
    await pass(1);
    act(() => void fireEvent(view.getByLabelText(/^Dimmer/), 'focus', {currentTarget: 1}));
    await tap('right');
    await act(async () => void fireEvent.press(view.getByLabelText(/^Dimmer/)));
    await pass(2);
    expect(h.send.mock.calls).toEqual([['x', 'd', 0]]);
  });

  it('asks for the room once, then switches without leaving the film', async () => {
    const h = house();
    const view = render(
      React.createElement(
        HouseContext.Provider,
        {value: h},
        React.createElement(VideoPlayer, {entry: MP4, row: [MP4], lanBase: 'http://lan', token: 't', hubId: 'h1', username: 'mia', startAtMs: 0, title: {name: 'Film'}, onClose: jest.fn()}),
      ),
    );
    await pass(10);
    await tap('down');
    await press(view, 'Lights');
    await press(view, "Choose this TV's room, Its lights and fans will be here");
    await press(view, 'Living Room');
    expect(mockStore['tv-room:h1']).toBe('liv');
    await press(view, 'Lamp, on');
    expect(h.send).toHaveBeenCalledWith('a', '1', false);
    await press(view, 'Movie time');
    expect(h.runRoutine).toHaveBeenCalledWith('r');
    const fan = view.getByLabelText(/^Fan/);
    act(() => void fireEvent(fan, 'focus', {currentTarget: 1}));
    await tap('left');
    await tap('left');
    await pass(1);
    expect(h.send).toHaveBeenLastCalledWith('a', 'f', '0');
    expect(view.getByText('Living Room')).toBeTruthy();
    // Closing the panel straight after a press still sends it.
    const sent = h.send.mock.calls.length;
    await tap('right');
    expect(h.send).toHaveBeenCalledTimes(sent);
    act(() => void fireEvent(fan, 'blur'));
    await tap('left');
    expect(view.queryByText('Living Room')).toBeNull();
    expect(h.send).toHaveBeenCalledTimes(sent + 1);
    expect(MockPlayer.last.paused).toBe(false);
  });
});

describe('About', () => {
  const answer = (about: any) =>
    ((globalThis as any).fetch = jest.fn(async (url: string) => {
      const body = url.includes('/api/drive/about') ? {about} : {entries: []};
      return {status: 200, json: async () => body, text: async () => JSON.stringify(body)};
    }));
  const see = async () => {
    const o = await open(null, MP4);
    await pass(10);
    await tap('down');
    await press(o.view, 'About');
    await pass(1);
    return o.view;
  };

  it('says who made it and who is in it, asked for only when opened', async () => {
    const f = answer({title: 'Film', year: 1999, directors: ['Ann Lee'], description: 'Long.', cast: [{name: 'Cy', character: 'Neo', photo: 'p.jpg'}, {name: 'Di'}], trivia: ['Fact']});
    const o = await open(null, MP4);
    await pass(10);
    expect(f.mock.calls.some(([u]: any) => u.includes('/api/drive/about'))).toBe(false);
    o.view.unmount();
    const view = await see();
    expect(view.getByLabelText('1999  ·  Directed by Ann Lee. Long.')).toBeTruthy();
    // One part at a time.
    expect(view.queryByLabelText('Cy, Neo')).toBeNull();
    await press(view, 'Cast, closed');
    expect(view.getByLabelText('Cy, Neo')).toBeTruthy();
    expect(view.getByLabelText('Di')).toBeTruthy();
    expect(view.queryByText('Long.')).toBeNull();
    await press(view, 'Trivia, closed');
    expect(view.getByText('Fact')).toBeTruthy();
    expect(view.queryByLabelText('Di')).toBeNull();
    await press(view, 'Trivia, open');
    expect(view.queryByText('Fact')).toBeNull();
    await press(view, 'Trivia, closed');
    await tap('left');
    expect(view.queryByText('Fact')).toBeNull();
  });

  it('opens on the first part there is', async () => {
    answer({title: 'Film', year: null, directors: [], description: '', cast: [], trivia: ['Fact']});
    const view = await see();
    expect(view.getByText('Fact')).toBeTruthy();
    expect(view.queryByText('Story')).toBeNull();
  });

  it('says so when nothing is known', async () => {
    answer(null);
    expect((await see()).getByText('Nothing more is known about this one yet.')).toBeTruthy();
  });
});

test('a film left off later on another device offers that place, and one started over there offers none', async () => {
  const hub = (at: string) =>
    ((globalThis as any).fetch = jest.fn(async (url: string) => {
      const body = url.endsWith('/api/drive/places') ? {films: {[MP4.path]: at}, series: {}} : {entries: []};
      return {status: 200, json: async () => body, text: async () => JSON.stringify(body)};
    }));
  mockStore['drive-resume:h1|mia|Films/Film.mp4'] = '600000:7200000:1';
  hub('1800000:7200000:2');
  const one = await open(null, MP4);
  expect(one.view.getByText('Resume from 30:00')).toBeTruthy();
  one.view.unmount();
  hub('0:7200000:3');
  const two = await open(null, MP4);
  expect(two.view.queryByText(/^Resume from/)).toBeNull();
});

describe('what the hub wants agreed first', () => {
  const ask = (id: string, more: any = {}) => ({
    id, title: `Title ${id}`, accept: `Yes ${id}`, deny: `No ${id}`,
    blocks: [{type: 'image', src: '/confirmations/18.png', width: 96, align: 'center', alt: '18+'}, {type: 'text', size: 'normal', align: 'left', runs: [{text: `About ${id} `}, {text: 'gore', bold: true}]}], ...more,
  });
  const answer = (status: number, body: any) => ({status, json: async () => body, text: async () => JSON.stringify(body)});
  let sent: any[];
  const hub = (asks: any, post = 200) => {
    sent = [];
    (globalThis as any).fetch = jest.fn(async (url: string, o: any) => {
      if (!url.includes('/api/drive/confirm')) return answer(200, {entries: []});
      if (o.method === 'POST') return sent.push(JSON.parse(o.body)), answer(post, {});
      return typeof asks === 'number' ? answer(asks, {}) : answer(200, {confirmations: asks});
    });
  };
  const press = async (view: any, label: string) => {
    fireEvent.press(view.getByLabelText(label));
    await pass(0);
  };

  it('is asked one after another, and only then does the film open', async () => {
    hub([ask('a'), ask('b')]);
    const {view, p} = await open();
    expect(p).toBeUndefined();
    expect(view.getByText('gore')).toBeTruthy();
    await press(view, 'Yes a');
    expect(view.getByText('Title b')).toBeTruthy();
    expect(MockPlayer.last).toBeUndefined();
    await press(view, 'Yes b');
    expect(MockPlayer.last).toBeTruthy();
    expect(sent).toEqual([{path: entry.path, id: 'a'}, {path: entry.path, id: 'b'}]);
  });

  it.each(['the button', 'Back'])('a no by %s leaves without playing or keeping an answer', async how => {
    hub([ask('a')]);
    const {view, onClose} = await open();
    if (how === 'Back') act(() => void backs[backs.length - 1]());
    else await press(view, 'No a');
    expect(onClose).toHaveBeenCalledWith(entry);
    expect(MockPlayer.last).toBeUndefined();
    expect(sent).toEqual([]);
  });

  it('a yes the hub did not keep does not start the film', async () => {
    hub([ask('a')], 500);
    const {view} = await open();
    await press(view, 'Yes a');
    expect(view.getByText("That couldn't be saved. Try again.")).toBeTruthy();
    expect(MockPlayer.last).toBeUndefined();
  });

  it('a hub that fails to answer opens nothing, and trying again does', async () => {
    hub(500);
    const {view} = await open();
    expect(view.getByText("This couldn't be opened")).toBeTruthy();
    expect(MockPlayer.last).toBeUndefined();
    hub([]);
    await press(view, 'Try again');
    expect(MockPlayer.last).toBeTruthy();
  });

  it('a hub from before this asks nothing', async () => {
    hub(404);
    await open();
    expect(MockPlayer.last).toBeTruthy();
  });

  it('is asked about the film that plays next by itself', async () => {
    const two: any = {...entry, path: 'Films/Two.mp4', name: 'Two.mp4'};
    const {view, p} = await open(0, MP4, jest.fn(() => ({entry: two, title: {name: 'Two'}, startAtMs: null})));
    await pass(60);
    hub([ask('a')]);
    act(() => p.finish());
    await pass(11);
    await pass(0);
    expect(view.getByText('Title a')).toBeTruthy();
    expect(MockPlayer.last).toBe(p);
  });
});

describe('like and dislike on the pause screen', () => {
  const rest = async (ratings: any = {}, rateId: any = (e: any) => e.path) => {
    const onRate = jest.fn();
    const o = await open(0, MP4, undefined, {ratings, onRate, rateId});
    await pass(10);
    await tap('select');
    await pass(4);
    return {...o, onRate};
  };
  it('Up goes to them, and they stay while they are used', async () => {
    const {view, onRate} = await rest();
    await tap('up');
    await pass(5);
    expect(view.getByText("You're watching")).toBeTruthy();
    fireEvent.press(view.getByLabelText('Dislike'));
    fireEvent.press(view.getByLabelText('Like'));
    expect(onRate.mock.calls).toEqual([[MP4.path, -1], [MP4.path, 1]]);
    await tap('down');
    expect(view.queryByText("You're watching")).toBeNull();
    expect(view.getByLabelText('Speed')).toBeTruthy();
  });
  it('the one already chosen is taken back', async () => {
    const {view, onRate} = await rest({[MP4.path]: 1});
    await tap('up');
    fireEvent.press(view.getByLabelText('Liked'));
    expect(onRate).toHaveBeenCalledWith(MP4.path, 0);
  });
  it('are not there for a video of one\'s own', async () => {
    const {view} = await rest({}, () => null);
    expect(view.queryByText('Like')).toBeNull();
  });
});
