import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import {ActivityIndicator, AppState, BackHandler, Text} from 'react-native';

const mockStore: Record<string, string> = {};
jest.mock(
  '@amazon-devices/react-native-async-storage__async-storage',
  () => ({
    getItem: async (k: string) => mockStore[k] ?? null,
    setItem: async (k: string, v: string) => void (mockStore[k] = v),
    removeItem: async (k: string) => void delete mockStore[k],
  }),
  {virtual: true},
);
let mockKey: (e: {type: string; action: 0 | 1}) => void = () => {};
jest.mock('../src/tv/keys', () => ({
  ...jest.requireActual('../src/tv/keys'),
  useRemote: (h: any, active: boolean) => {
    mockKey = active ? h : () => {};
  },
}));

/** Plays in step with the fake clock. `refuse`: like MKV on the stick, `seeked` fires and nothing moves; 'original': the MP4 form can jump. */
class MockPlayer {
  static last: MockPlayer;
  static refuse: boolean | 'original' = false;
  static stallAfter: number | null = null;
  duration = 7200;
  paused = true;
  ended = false;
  autoplay = true;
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
    if (MockPlayer.refuse === 'original' ? this.src.endsWith('&as=mp4') : !MockPlayer.refuse) {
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
  AudioPlayer: function () {
    return new MockPlayer();
  },
  KeplerVideoSurfaceView: ({onSurfaceViewCreated}: any) => {
    const {useEffect} = require('react');
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useEffect(() => onSurfaceViewCreated('s'), []);
    return null;
  },
}));

import {onUnauthorized} from '../src/api/hub';
import {VideoPlayer} from '../src/drive/VideoPlayer';
import {AudioPlayer} from '../src/drive/AudioPlayer';
import {touchIdle, useIdle} from '../src/tv/keys';

const KEY = 'drive-resume:h1|mia|Films/Film.mkv';
const entry: any = {path: 'Films/Film.mkv', name: 'Film.mkv', parent: 'Films', kind: 'video', size: 1, mtime: 0};
const MP4: any = {...entry, path: 'Films/Film.mp4', name: 'Film.mp4'};
const CANT = "This video can't play on this TV";
const NO_JUMP = "Can't jump in this video";
const NOT_YET = "Can't jump yet. The hub is still preparing this film.";
const place = () => (mockStore[KEY] ? Number(mockStore[KEY].split(':')[0]) / 1000 : null);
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

async function open(startAtMs: number | null = 0, film = entry, onNext: jest.Mock = jest.fn(() => null)) {
  const onClose = jest.fn();
  const view = render(
    React.createElement(VideoPlayer, {entry: film, row: [film], lanBase: 'http://lan', token: 't', hubId: 'h1', username: 'mia', startAtMs, title: 'Film', onClose, onNext}),
  );
  await pass(0);
  return {view, onClose, onNext, p: MockPlayer.last};
}

beforeEach(() => {
  jest.useFakeTimers();
  for (const k of Object.keys(mockStore)) delete mockStore[k];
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
    expect(view.getByText(/^1:01 \/ /)).toBeTruthy();
    await pass(30);
    expect(view.queryByText(CANT)).toBeNull();
    down('down');
    expect(view.getByText(/^1:31 \/ /)).toBeTruthy();
    // And saving goes on from where the film really is.
    expect(place()).toBeGreaterThan(80);
    expect(place()).toBeLessThan(92);
  });

  it('at resume plays from the start and keeps the saved place', async () => {
    MockPlayer.refuse = true;
    mockStore[KEY] = '1800000:7200000:1';
    const {view, onClose} = await open(1800000);
    await pass(300);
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
  it('after replaying from the end', async () => {
    MockPlayer.stallAfter = null;
    const {view, p} = await open(0, MP4);
    await pass(60);
    act(() => p.finish());
    MockPlayer.stallAfter = 0.56;
    await tap('select');
    await pass(12);
    expect(view.getByText(CANT)).toBeTruthy();
  });
  it('after a jump', async () => {
    MockPlayer.stallAfter = null;
    const {view} = await open();
    await pass(60);
    MockPlayer.stallAfter = 0.56;
    await tap('right');
    await pass(12);
    expect(view.getByText(CANT)).toBeTruthy();
  });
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
    expect(view.getByText('▶▶ 2x')).toBeTruthy();
    expect(view.getByText(HINT)).toBeTruthy();
    await pass(1.5);
    expect(view.getByText('▶▶ 3x')).toBeTruthy();
    up('right');
    expect(view.queryByText('▶▶ 3x')).toBeNull();
    const shown = view.getByText(/ \/ 2:00:00$/).props.children;
    await pass(20);
    expect(view.getByText(/ \/ 2:00:00$/).props.children).toBe(shown);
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
    expect(view.queryByText('Subtitles')).toBeNull();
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
    expect(view.getByText('0:00 / 0:02')).toBeTruthy();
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

describe('an MKV in the form the TV can jump in', () => {
  type Ask = {url: string; init: any; reply: (status: number, body: unknown) => Promise<void>; fail: () => Promise<void>};
  let asks: Ask[];
  const ORIGINAL = 'http://lan/api/drive/file?path=Films%2FFilm.mkv';
  const film = (name: string): any => ({...entry, path: `Films/${name}`, name});
  const close = () => act(() => void backs[backs.length - 1]());

  beforeEach(() => {
    asks = [];
    const json = (status: number, body: unknown) => ({status, json: async () => body, text: async () => JSON.stringify(body)});
    (globalThis as any).fetch = jest.fn((url: string, init: any) => {
      if (!url.includes('/api/drive/playable')) return Promise.resolve(json(200, {entries: []}));
      return new Promise((res, rej) => {
        init.signal.addEventListener('abort', () => rej(new Error('aborted')));
        asks.push({
          url,
          init,
          reply: (status, body) => act(async () => (res(json(status, body)), await jest.advanceTimersByTimeAsync(0))),
          fail: () => act(async () => (rej(new Error('down')), await jest.advanceTimersByTimeAsync(0))),
        });
      });
    });
  });

  it('waits for the answer with the loading state, then plays the MP4 form', async () => {
    const {view} = await open();
    expect(asks).toHaveLength(1);
    expect(asks[0].url).toBe('http://lan/api/drive/playable?path=Films%2FFilm.mkv');
    expect(asks[0].init.headers.Authorization).toBe('Bearer t');
    await pass(2);
    expect(MockPlayer.last).toBeUndefined();
    expect(view.UNSAFE_queryByType(ActivityIndicator)).toBeTruthy();
    expect(view.queryByText(CANT)).toBeNull();
    await asks[0].reply(200, {as: 'mp4'});
    expect(MockPlayer.last.src).toBe(`${ORIGINAL}&as=mp4`);
    await pass(12);
    expect(view.queryByText(CANT)).toBeNull();
    expect(MockPlayer.last.currentTime).toBeCloseTo(12, 0);
  });

  it.each([
    ['null', 200, {as: null}],
    ['something unknown', 200, {as: 'webm'}],
    ['an empty body', 200, null],
    ['an older hub', 404, {error: 'Not found'}],
    ['a server error', 500, {}],
  ])('plays the original on %s', async (_n, status, body) => {
    await open();
    await asks[0].reply(status as number, body);
    expect(MockPlayer.last.src).toBe(ORIGINAL);
    expect(MockPlayer.last.paused).toBe(false);
  });

  it('plays the original when the hub cannot be reached', async () => {
    await open();
    await asks[0].fail();
    expect(MockPlayer.last.src).toBe(ORIGINAL);
  });

  it('gives up after 2.5 s and plays the original', async () => {
    await open();
    await pass(2.4);
    expect(MockPlayer.last).toBeUndefined();
    await pass(0.2);
    expect(MockPlayer.last.src).toBe(ORIGINAL);
    expect(asks[0].init.signal.aborted).toBe(true);
  });

  it('a 401 ends the session the shared way', async () => {
    const ended = jest.fn();
    onUnauthorized(ended);
    await open();
    await asks[0].reply(401, {});
    expect(ended).toHaveBeenCalledWith('t');
    onUnauthorized(null);
  });

  it('Back during the wait closes at once, drops the request and leaves the saved place', async () => {
    mockStore[KEY] = '1800000:7200000:1';
    const {view, onClose} = await open(1800000);
    await pass(2);
    close();
    expect(onClose).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(asks[0].init.signal.aborted).toBe(true);
    await pass(30);
    expect(MockPlayer.last).toBeUndefined();
    expect(mockStore[KEY]).toBe('1800000:7200000:1');
    expect(jest.getTimerCount()).toBe(0);
  });

  it('resumes, and saves the place under the file itself', async () => {
    mockStore[KEY] = '1800000:7200000:1';
    const {view} = await open(null);
    // Asked while the question is up, so choosing doesn't start the wait.
    expect(asks).toHaveLength(1);
    await asks[0].reply(200, {as: 'mp4'});
    fireEvent.press(view.getByLabelText('Resume from 30:00'));
    await pass(20);
    expect(asks).toHaveLength(1);
    expect(MockPlayer.last.src).toContain('&as=mp4');
    expect(MockPlayer.last.seeks).toEqual([1800]);
    expect(place()).toBeGreaterThan(1805);
    expect(Object.keys(mockStore)).toEqual([KEY]);
  });

  it('leaving the app during the wait starts nothing playing behind it', async () => {
    const {view} = await open();
    act(() => appState('background'));
    await asks[0].reply(200, {as: 'mp4'});
    await pass(20);
    expect(MockPlayer.last.paused).toBe(true);
    expect(view.queryByText(CANT)).toBeNull();
    act(() => appState('active'));
    await tap('select');
    expect(MockPlayer.last.paused).toBe(false);
  });

  it('other files open at once with no request', async () => {
    await open(0, film('Film.mp4'));
    expect(asks).toHaveLength(0);
    expect(MockPlayer.last.src).toBe('http://lan/api/drive/file?path=Films%2FFilm.mp4');
  });

  it('asks for the next film when its card appears, once', async () => {
    const next = {entry: film('Two.MKV'), title: 'Two', startAtMs: null};
    const {view, p} = await open(0, film('One.mp4'), jest.fn(() => next));
    await pass(60);
    act(() => p.finish());
    expect(asks.map(a => a.url)).toEqual(['http://lan/api/drive/playable?path=Films%2FTwo.MKV']);
    await asks[0].reply(200, {as: 'mp4'});
    await pass(10);
    expect(asks).toHaveLength(1);
    expect(MockPlayer.last).not.toBe(p);
    expect(MockPlayer.last.src).toBe('http://lan/api/drive/file?path=Films%2FTwo.MKV&as=mp4');
    expect(view.getByText('Two')).toBeTruthy();
  });

  it.each([
    ['fails', () => asks[0].fail()],
    ['is an error page', () => asks[0].reply(500, {})],
  ])('asks again when that film opens if the early answer %s', async (_n, lose) => {
    const next = {entry: film('Two.mkv'), title: 'Two', startAtMs: 0};
    const {p} = await open(0, film('One.mp4'), jest.fn(() => next));
    await pass(60);
    act(() => p.finish());
    await lose();
    expect(asks).toHaveLength(1);
    await pass(10);
    expect(asks).toHaveLength(2);
    expect(MockPlayer.last).toBe(p);
    await asks[1].reply(200, {as: 'mp4'});
    expect(MockPlayer.last.src).toContain('Two.mkv&as=mp4');
  });

  it('asks again on replay when the early answer timed out after the film opened', async () => {
    const next = {entry: film('Two.mkv'), title: 'Two', startAtMs: null};
    const onNext = jest.fn(e => (e.name === 'One.mp4' ? next : null));
    const {p} = await open(0, film('One.mp4'), onNext);
    await pass(60);
    act(() => p.finish());
    await tap('select');
    await pass(0);
    await pass(3);
    const original = MockPlayer.last;
    expect(original.src).toBe('http://lan/api/drive/file?path=Films%2FTwo.mkv');
    expect(asks).toHaveLength(1);
    await pass(60);
    act(() => original.finish());
    await tap('select');
    await tap('select');
    expect(asks).toHaveLength(2);
    await asks[1].reply(200, {as: 'mp4'});
    const again = MockPlayer.last;
    expect(again.src).toContain('Two.mkv&as=mp4');
    expect(again.paused).toBe(false);
    expect(again.seeks).toEqual([]);
    await pass(5);
    // This one can jump, so the next replay is a jump, with nothing to ask.
    act(() => again.finish());
    await tap('select');
    expect(again.seeks).toEqual([0]);
    expect(MockPlayer.last).toBe(again);
    expect(asks).toHaveLength(2);
  });

  it('replays an MKV it still has to play as it is with a new player, as it cannot jump back', async () => {
    const {p} = await open();
    await asks[0].reply(200, {as: null});
    const first = MockPlayer.last;
    expect(p).toBeUndefined();
    await pass(60);
    act(() => first.finish());
    await tap('select');
    await asks[1].reply(200, {as: null});
    expect(MockPlayer.last).not.toBe(first);
    expect(MockPlayer.last.src).toBe(ORIGINAL);
    await pass(40);
    expect(place()).toBeGreaterThan(30);
  });

  it('the original after a film that had been playing carries on from there, or stops: it never starts again', async () => {
    mockStore[KEY] = '1800000:7200000:1';
    MockPlayer.refuse = true;
    const first = await open(1800000);
    await asks[0].reply(200, {as: 'mp4'});
    await pass(600);
    MockPlayer.refuse = false;
    act(() => MockPlayer.last.emit('error'));
    await pass(0);
    expect(MockPlayer.last.src).toBe(ORIGINAL);
    expect(MockPlayer.last.seeks[0]).toBeCloseTo(600, 0);
    await pass(20);
    expect(first.view.queryByText("Couldn't play this file")).toBeNull();
    expect(place()).toBeGreaterThan(605);
    first.view.unmount();

    mockStore[KEY] = '1800000:7200000:1';
    MockPlayer.refuse = true;
    const {view} = await open(1800000);
    await asks[1].reply(200, {as: 'mp4'});
    await pass(600);
    act(() => MockPlayer.last.emit('error'));
    await pass(3);
    expect(view.getByText("Couldn't play this file")).toBeTruthy();
    expect(mockStore[KEY]).toBe('1800000:7200000:1');
  });

  it('does not ask again after a real no', async () => {
    const next = {entry: film('Two.mkv'), title: 'Two', startAtMs: 0};
    const {p} = await open(0, film('One.mp4'), jest.fn(() => next));
    await pass(60);
    act(() => p.finish());
    await asks[0].reply(200, {as: null});
    await pass(10);
    expect(asks).toHaveLength(1);
    expect(MockPlayer.last.src).toBe('http://lan/api/drive/file?path=Films%2FTwo.mkv');
  });

  it('tries the original once, from the same place, when the MP4 form is refused', async () => {
    mockStore[KEY] = '1800000:7200000:1';
    const {view} = await open(1800000);
    await asks[0].reply(200, {as: 'mp4'});
    const mp4 = MockPlayer.last;
    act(() => mp4.emit('error'));
    await pass(0);
    const original = MockPlayer.last;
    expect(original).not.toBe(mp4);
    expect(original.src).toBe(ORIGINAL);
    expect(original.seeks).toEqual([1800]);
    expect(original.paused).toBe(false);
    // The refused player has nothing more to say.
    act(() => mp4.emit('error'));
    act(() => mp4.emit('pause'));
    await pass(20);
    expect(MockPlayer.last).toBe(original);
    expect(view.queryByText("Couldn't play this file")).toBeNull();
    expect(asks).toHaveLength(1);
    expect(place()).toBeGreaterThan(1805);
  });

  it('shows the error when the original is refused too, and after the MP4 form has played', async () => {
    const {view} = await open();
    await asks[0].reply(200, {as: 'mp4'});
    act(() => MockPlayer.last.emit('error'));
    await pass(0);
    act(() => MockPlayer.last.emit('error'));
    expect(view.getByText("Couldn't play this file")).toBeTruthy();
    view.unmount();

    const again = await open();
    await asks[1].reply(200, {as: 'mp4'});
    const p = MockPlayer.last;
    await pass(60);
    act(() => p.emit('error'));
    await pass(0);
    expect(MockPlayer.last).toBe(p);
    expect(again.view.getByText("Couldn't play this file")).toBeTruthy();
  });

  it('closing while the refused player is let go opens nothing', async () => {
    const {view} = await open();
    await asks[0].reply(200, {as: 'mp4'});
    const mp4 = MockPlayer.last;
    act(() => mp4.emit('error'));
    close();
    view.unmount();
    await pass(5);
    expect(MockPlayer.last).toBe(mp4);
    expect(jest.getTimerCount()).toBe(0);
  });

  describe('that the hub had not prepared when it opened', () => {
    /** The original is playing, a minute in, after the first ask got no answer. */
    const unprepared = async (startAtMs = 0, onNext?: jest.Mock) => {
      MockPlayer.refuse = 'original';
      const o = await open(startAtMs, entry, onNext);
      await pass(2.5);
      const p = MockPlayer.last;
      expect(p.src).toBe(ORIGINAL);
      if (!startAtMs) await pass(60);
      return {...o, p};
    };
    const hold = async () => {
      down('right');
      await pass(2);
      up('right');
    };

    it.each(['tap', 'hold'])('a refused jump (%s) asks again while the film plays on, and a yes reopens it there', async how => {
      const {p} = await unprepared();
      if (how === 'tap') await tap('right');
      else {
        await hold();
        await tap('select');
      }
      await pass(2);
      expect(asks).toHaveLength(2);
      expect(MockPlayer.last).toBe(p);
      expect(p.paused).toBe(false);
      await asks[1].reply(200, {as: 'mp4'});
      await pass(1);
      expect(MockPlayer.last.src).toBe(`${ORIGINAL}&as=mp4`);
      expect(MockPlayer.last.seeks).toEqual(p.seeks);
      expect(MockPlayer.last.paused).toBe(false);
      expect(p.paused).toBe(true);
      await pass(20);
      expect(place()).toBeGreaterThan(p.seeks[0]);
      expect(asks).toHaveLength(2);
      // It can jump now, with nothing to ask.
      await tap('right');
      await pass(3);
      expect(asks).toHaveLength(2);
      expect(MockPlayer.last.seeks).toHaveLength(2);
    });

    it.each([
      ['a no', () => asks[1].reply(200, {as: null}), NO_JUMP],
      ['an older hub', () => asks[1].reply(404, {}), NO_JUMP],
      ['no answer', () => pass(2.5), NOT_YET],
      ['a failure', () => asks[1].fail(), NOT_YET],
    ])('a refused jump then %s: the film plays on with a note', async (_n, answer, note) => {
      const {view, p} = await unprepared();
      await tap('right');
      await pass(2);
      expect(view.queryByText(NO_JUMP)).toBeNull();
      await answer();
      expect(view.getByText(note)).toBeTruthy();
      await pass(5);
      expect(view.queryByText(note)).toBeNull();
      expect(MockPlayer.last).toBe(p);
      expect(p.paused).toBe(false);
      // The next jump asks afresh.
      await tap('right');
      await pass(2);
      expect(asks).toHaveLength(3);
    });

    it('a refused resume reopens at the saved place on a yes, and keeps it until then', async () => {
      mockStore[KEY] = '1800000:7200000:1';
      const {p} = await unprepared(1800000);
      await pass(2);
      expect(asks).toHaveLength(2);
      expect(p.currentTime).toBeLessThan(5);
      await asks[1].reply(200, {as: 'mp4'});
      await pass(1);
      expect(mockStore[KEY]).toBe('1800000:7200000:1');
      expect(MockPlayer.last.src).toContain('&as=mp4');
      expect(MockPlayer.last.seeks).toEqual([1800]);
      await pass(20);
      expect(place()).toBeGreaterThan(1805);
    });

    it.each([
      ['a no', () => asks[1].reply(200, {as: null}), NO_JUMP],
      ['no answer', () => pass(2.5), NOT_YET],
    ])('a refused resume then %s plays on from the start with a note, and keeps the saved place', async (_n, answer, note) => {
      mockStore[KEY] = '1800000:7200000:1';
      const {view, p} = await unprepared(1800000);
      await pass(2);
      await answer();
      expect(view.getByText(note)).toBeTruthy();
      await pass(300);
      expect(MockPlayer.last).toBe(p);
      expect(asks).toHaveLength(2);
      expect(mockStore[KEY]).toBe('1800000:7200000:1');
    });

    it.each([
      ['a tap goes to the saved place', () => tap('right'), (at: number) => at === 1800],
      ['a place chosen by scanning is where it goes', () => hold().then(() => tap('select')), (at: number) => at < 1000],
    ])('after a refused resume, %s once the hub is ready', async (_n, jump, right) => {
      mockStore[KEY] = '1800000:7200000:1';
      await unprepared(1800000);
      await pass(2);
      await asks[1].fail();
      await pass(20);
      await jump();
      await pass(2);
      await asks[2].reply(200, {as: 'mp4'});
      await pass(1);
      expect(MockPlayer.last.src).toContain('&as=mp4');
      expect(MockPlayer.last.seeks).toHaveLength(1);
      expect(right(MockPlayer.last.seeks[0])).toBe(true);
    });

    it('a jump back to the start whose MP4 form fails can still be followed by another jump', async () => {
      const {view} = await unprepared();
      down('left');
      await pass(30);
      up('left');
      await tap('select');
      await pass(2);
      await asks[1].reply(200, {as: 'mp4'});
      await pass(1);
      act(() => MockPlayer.last.emit('error'));
      await pass(5);
      expect(MockPlayer.last.src).toBe(ORIGINAL);
      await tap('right');
      await pass(3);
      expect(view.getByText(NO_JUMP)).toBeTruthy();
    });

    it('asks once at a time, and goes where the last jump was heading', async () => {
      const {p} = await unprepared();
      await tap('right');
      await pass(2);
      expect(asks).toHaveLength(2);
      // Refused as well while the first question is out.
      await tap('left');
      await pass(1.8);
      expect(asks[1].init.signal.aborted).toBe(false);
      expect(asks).toHaveLength(2);
      await asks[1].reply(200, {as: 'mp4'});
      await pass(1);
      expect(p.seeks).toHaveLength(2);
      expect(MockPlayer.last.seeks).toEqual([p.seeks[1]]);
    });

    it('a yes during a scan or a pause waits for the film to play', async () => {
      const {view, p} = await unprepared();
      await tap('right');
      await pass(2);
      await hold();
      await asks[1].reply(200, {as: 'mp4'});
      await pass(5);
      expect(MockPlayer.last).toBe(p);
      expect(view.getByText('Select to play from here, Back to return')).toBeTruthy();
      await tap('select');
      await pass(1);
      expect(MockPlayer.last).not.toBe(p);
      expect(MockPlayer.last.seeks).toEqual([p.seeks[1]]);
      expect(asks).toHaveLength(2);
    });

    it('closing during the ask does nothing more', async () => {
      const {view, p, onClose} = await unprepared();
      await tap('right');
      await pass(2);
      close();
      await asks[1].reply(200, {as: 'mp4'});
      await pass(5);
      expect(MockPlayer.last).toBe(p);
      expect(onClose).toHaveBeenCalledTimes(1);
      view.unmount();
      expect(asks[1].init.signal.aborted).toBe(true);
      expect(jest.getTimerCount()).toBe(0);
    });

    it('a film that ends during the ask goes on to the next one', async () => {
      const two = {entry: film('Two.mkv'), title: 'Two', startAtMs: 0};
      const {view, p} = await unprepared(0, jest.fn(() => two));
      await tap('right');
      await pass(2);
      act(() => p.finish());
      expect(asks[1].init.signal.aborted).toBe(true);
      await asks[2].reply(200, {as: 'mp4'});
      await pass(5);
      expect(MockPlayer.last).toBe(p);
      expect(view.getByText(/^Up next in/)).toBeTruthy();
      await pass(6);
      expect(MockPlayer.last.src).toContain('Two.mkv&as=mp4');
      expect(MockPlayer.last.seeks).toEqual([]);
    });

    it('an MP4 form that then fails is not asked for again', async () => {
      mockStore[KEY] = '1800000:7200000:1';
      const {view} = await unprepared(1800000);
      await pass(2);
      await asks[1].reply(200, {as: 'mp4'});
      await pass(1);
      act(() => MockPlayer.last.emit('error'));
      await pass(3);
      expect(MockPlayer.last.src).toBe(ORIGINAL);
      expect(view.getByText(NO_JUMP)).toBeTruthy();
      expect(asks).toHaveLength(2);
      expect(mockStore[KEY]).toBe('1800000:7200000:1');
    });
  });

  it('closing on the up next card drops the request for the next film', async () => {
    const next = {entry: film('Two.mkv'), title: 'Two', startAtMs: null};
    const {view, p} = await open(0, film('One.mp4'), jest.fn(() => next));
    await pass(60);
    act(() => p.finish());
    close();
    close();
    view.unmount();
    expect(asks[0].init.signal.aborted).toBe(true);
  });
});

describe('Home on the up next card', () => {
  const next = {entry: {...entry, path: 'Films/Two.mp4', name: 'Two.mp4'}, title: 'Two', startAtMs: null};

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
    let answer: (r: any) => void = () => {};
    (globalThis as any).fetch = jest.fn((url: string) =>
      url.includes('/playable') ? new Promise(r => (answer = r)) : Promise.resolve({status: 200, text: async () => '{"entries":[]}'}),
    );
    const {p: none} = await open();
    await pass(20);
    expect(none).toBeUndefined();
    expect(view.getByText('in use')).toBeTruthy();
    await act(async () => answer({status: 200, text: async () => '{"as":"mp4"}'}));
    await pass(60);
    expect(MockPlayer.last.paused).toBe(false);
    expect(view.getByText('in use')).toBeTruthy();
    await tap('select');
    await pass(300);
    expect(MockPlayer.last.paused).toBe(true);
    expect(view.getByText('in use')).toBeTruthy();
  });

  it('stays away while a song plays, not once it is paused', async () => {
    const view = render(React.createElement(Idle));
    const song = {...entry, path: 'Music/A.mp3', name: 'A.mp3', kind: 'audio'};
    render(React.createElement(AudioPlayer, {row: [song], entry: song, session: {lanBase: 'http://lan', token: 't'} as any, onClose: jest.fn()}));
    await pass(60);
    expect(view.getByText('in use')).toBeTruthy();
    act(() => MockPlayer.last.pause());
    await pass(11);
    expect(view.getByText('idle')).toBeTruthy();
  });
});

describe('Select on the up next card', () => {
  const next = {entry: {...entry, path: 'Films/Two.mp4', name: 'Two.mp4'}, title: 'Two', startAtMs: null};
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

describe('a song and Home', () => {
  const song = (n: string) => ({...entry, path: `Music/${n}.mp3`, name: `${n}.mp3`, kind: 'audio'});
  const FAILED = "Couldn't play this song";
  const play = async () => {
    const row = [song('A'), song('B')];
    const view = render(React.createElement(AudioPlayer, {row, entry: row[0], session: {lanBase: 'http://lan', token: 't'} as any, onClose: jest.fn()}));
    await pass(0);
    return {view, p: MockPlayer.last};
  };

  it('pauses, keeps the place and plays on with Select', async () => {
    const {p} = await play();
    await pass(60);
    act(() => appState('background'));
    expect(p.paused).toBe(true);
    await pass(300);
    act(() => appState('active'));
    await pass(5);
    expect(MockPlayer.last).toBe(p);
    expect(p.paused).toBe(true);
    expect(p.currentTime).toBeCloseTo(60, 0);
    await tap('select');
    expect(p.paused).toBe(false);
  });

  it('a song that ends just as Home is pressed does not start the next one', async () => {
    const {view, p} = await play();
    await pass(60);
    act(() => {
      appState('background');
      (AppState as any).currentState = 'background';
      p.finish();
    });
    await pass(5);
    expect(view.getByText('Song 2 of 2')).toBeTruthy();
    expect(MockPlayer.last.paused).toBe(true);
    await pass(20);
    expect(view.queryByText(FAILED)).toBeNull();
  });

  it('in the first second is no song that cannot play, and one that then stalls still is', async () => {
    const {view, p} = await play();
    await pass(0.5);
    act(() => appState('background'));
    await pass(30);
    expect(view.queryByText(FAILED)).toBeNull();
    act(() => appState('active'));
    p.duration = 0.5;
    await tap('select');
    await pass(12);
    expect(view.getByText(FAILED)).toBeTruthy();
  });
});
