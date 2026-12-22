import {act, renderHook, waitFor} from '@testing-library/react-native';
import {AppState} from 'react-native';
import {onOtherHub, onUnauthorized, trustHub} from '../src/api/hub';
import {allOffSummary, routineSummary, useHouse} from '../src/home/useHouse';

const session = {address: 'http://h', lanBase: null, token: 'tok', hubId: 'h1', username: 'a', role: 'admin' as const};
const ROOMS = {
  houseName: 'Sandbox',
  locked: false,
  me: {role: 'admin'},
  rooms: [{id: 'r1', name: 'Hall', devices: [{id: 'd1', name: 'Lamp', functions: []}, {id: 'd2', name: 'Fan', functions: []}, {id: 'm1', name: 'Mains', mains: true, functions: []}]}],
};

class FakeXhr {
  static all: FakeXhr[] = [];
  readyState = 0;
  status = 0;
  responseText = '';
  aborted = false;
  onreadystatechange: any;
  onprogress: any;
  onerror: any;
  onabort: any;
  ontimeout: any;
  constructor() {
    FakeXhr.all.push(this);
  }
  open() {}
  setRequestHeader() {}
  send() {}
  abort() {
    this.aborted = true;
  }
  head(status: number) {
    this.status = status;
    this.readyState = 2;
    this.onreadystatechange?.();
  }
  text(t: string) {
    this.responseText += t;
    this.onprogress?.();
  }
}
const open = () => FakeXhr.all.filter(x => !x.aborted);

let reads: string[] = [];
/** Every request in order, those that carry the token marked. */
let asked: string[] = [];
let rooms: object = ROOMS;
let hub: object | 'down' = {};
beforeEach(() => {
  FakeXhr.all = [];
  reads = [];
  asked = [];
  rooms = ROOMS;
  hub = {name: 'Chandrabindu Smart Home', hubId: 'h1'};
  trustHub();
  (globalThis as any).XMLHttpRequest = FakeXhr;
  (globalThis as any).fetch = jest.fn(async (url: string, init?: any) => {
    const p = url.replace('http://h', '');
    asked.push(p + (init?.headers.Authorization ? ' +token' : ''));
    if (hub === 'down') throw new TypeError('offline');
    const body = p === '/api/metadata' ? hub : p === '/api/rooms' ? rooms : p.startsWith('/api/devices/') ? (reads.push(p), {status: [{code: 'sw', value: true}]}) : {};
    return {status: 200, json: async () => body, text: async () => JSON.stringify(body)};
  });
});
afterEach(() => {
  onUnauthorized(null);
  onOtherHub(null);
});

test('the stream fills and patches the house, and unmount closes it', async () => {
  const {result, unmount} = renderHook(() => useHouse(session));
  await waitFor(() => expect(open()).toHaveLength(1));
  expect(result.current.houseName).toBe('Sandbox');
  expect(result.current.rooms[0].devices.map(d => d.id)).toEqual(['d1', 'd2']);
  const x = open()[0];
  act(() => {
    x.head(200);
    x.text('event: snapshot\ndata: {"devices":[{"id":"d1","connected":true,"status":{"sw":false}},{"id":"d2","connected":false,"status":{}}]}\n\n');
  });
  expect(result.current.live).toBe(true);
  expect(result.current.statusByDevice.d1).toEqual({reachable: true, values: {sw: false}});
  expect(result.current.statusByDevice.d2.reachable).toBe(false);
  act(() => x.text('event: change\ndata: {"deviceId":"d2","code":"sw","value":true}\n\nevent: lock\ndata: {"reason":"loop"}\n\n'));
  expect(result.current.statusByDevice.d2).toEqual({reachable: true, values: {sw: true}});
  expect(result.current.appLocked).toBe(true);
  expect(result.current.lockReason).toBe('loop');
  unmount();
  expect(x.aborted).toBe(true);
  expect(open()).toHaveLength(0);
});

test('a 401 on the stream goes through the shared unauthorized path', async () => {
  const seen = jest.fn();
  onUnauthorized(seen);
  renderHook(() => useHouse(session));
  await waitFor(() => expect(open()).toHaveLength(1));
  act(() => open()[0].head(401));
  expect(seen).toHaveBeenCalledWith('tok');
});

test('a 204 falls back to polling every device', async () => {
  jest.useFakeTimers();
  try {
    const {result} = renderHook(() => useHouse(session));
    await waitFor(() => expect(open()).toHaveLength(1));
    act(() => open()[0].head(204));
    expect(result.current.live).toBe(false);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(3100);
    });
    expect(reads.sort()).toEqual(['/api/devices/d1/status', '/api/devices/d2/status']);
    expect(result.current.statusByDevice.d1).toEqual({reachable: true, values: {sw: true}});
    await act(async () => {
      await jest.advanceTimersByTimeAsync(20100);
    });
    expect(reads).toHaveLength(4);
    expect(open()).toHaveLength(0);
  } finally {
    jest.useRealTimers();
  }
});

test('a broken stream is reopened after a pause, one at a time', async () => {
  jest.useFakeTimers();
  try {
    const {result} = renderHook(() => useHouse(session));
    await waitFor(() => expect(open()).toHaveLength(1));
    act(() => {
      open()[0].head(200);
      open()[0].onerror();
    });
    expect(result.current.live).toBe(false);
    expect(open()).toHaveLength(0);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(5100);
    });
    expect(open()).toHaveLength(1);
  } finally {
    jest.useRealTimers();
  }
});

test('a failed first load is retried after a pause', async () => {
  jest.useFakeTimers();
  try {
    const ok = (globalThis as any).fetch;
    let failing = true;
    (globalThis as any).fetch = jest.fn((url: string, ...a: any[]) => (failing ? Promise.reject(new TypeError('offline')) : ok(url, ...a)));
    const {result} = renderHook(() => useHouse(session));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(100);
    });
    expect(open()).toHaveLength(0);
    failing = false;
    await act(async () => {
      await jest.advanceTimersByTimeAsync(5100);
    });
    expect(result.current.houseName).toBe('Sandbox');
    expect(open()).toHaveLength(1);
  } finally {
    jest.useRealTimers();
  }
});

test('routineSummary reads like the Android routine result', () => {
  expect(routineSummary({ok: 3})).toBe('3 done');
  expect(routineSummary({ok: 3, failed: 1, ignoredLocked: 2})).toBe('3 done · 1 failed · 2 locked');
  expect(routineSummary({})).toBe('0 done');
});

test('allOffSummary counts the switches, and the failures when there are any', () => {
  expect(allOffSummary({ok: 1})).toBe('Turned off 1 switch');
  expect(allOffSummary({ok: 4, failed: 0})).toBe('Turned off 4 switches');
  expect(allOffSummary({ok: 4, failed: 2})).toBe('All off: 4 switched, 2 failed');
});

test('send, a fresh read and a schedule say whether they worked', async () => {
  const {result} = renderHook(() => useHouse(session));
  await waitFor(() => expect(open()).toHaveLength(1));
  const ok = (globalThis as any).fetch;
  await act(async () => {
    open()[0].head(200);
    open()[0].text('event: snapshot\ndata: {"devices":[{"id":"d1","connected":false,"status":{"sw":true}}]}\n\n');
  });
  (globalThis as any).fetch = jest.fn(async () => ({status: 503, json: async () => ({error: 'No answer'}), text: async () => ''}));
  await act(async () => {
    expect(await result.current.send('d1', 'sw', false)).toBe(false);
    expect(await result.current.refreshDevice('d1', true)).toBe(false);
    expect(await result.current.schedule('d1', 'sw', false, 15)).toBe(false);
  });
  expect(result.current.statusByDevice.d1).toEqual({reachable: false, values: {sw: true}});
  (globalThis as any).fetch = ok;
  await act(async () => {
    expect(await result.current.refreshDevice('d1', true)).toBe(true);
    expect(await result.current.send('d1', 'sw', false)).toBe(true);
    expect(await result.current.schedule('d1', 'sw', false, 15)).toBe(true);
  });
  expect(reads[0]).toBe('/api/devices/d1/status?fresh=1');
});

test('while the house is locked or not set up it is read again until that ends', async () => {
  jest.useFakeTimers();
  try {
    const plain = (globalThis as any).fetch;
    let configured = false;
    (globalThis as any).fetch = jest.fn((url: string) =>
      url.endsWith('/api/rooms') ? Promise.resolve({status: 200, text: async () => JSON.stringify({...ROOMS, superProtected: {configured}})}) : plain(url),
    );
    const {result} = renderHook(() => useHouse(session));
    await waitFor(() => expect(result.current.setupIncomplete).toBe(true));
    configured = true;
    await act(async () => {
      await jest.advanceTimersByTimeAsync(15100);
    });
    expect(result.current.setupIncomplete).toBe(false);
  } finally {
    jest.useRealTimers();
  }
});

test('a re-read asked before Unlock and answered after it does not bring the lock back', async () => {
  jest.useFakeTimers();
  try {
    const plain = (globalThis as any).fetch;
    const locked = {status: 200, text: async () => JSON.stringify({...ROOMS, locked: true})};
    let late = (_: unknown) => {};
    let mode: 'locked' | 'slow' | 'open' = 'locked';
    (globalThis as any).fetch = jest.fn((url: string) => {
      if (!url.endsWith('/api/rooms') || mode === 'open') return plain(url);
      return mode === 'locked' ? Promise.resolve(locked) : new Promise(r => (late = r));
    });
    const {result} = renderHook(() => useHouse(session));
    await waitFor(() => expect(result.current.appLocked).toBe(true));
    mode = 'slow';
    await act(async () => {
      await jest.advanceTimersByTimeAsync(15100);
    });
    mode = 'open';
    await act(() => result.current.unlockApp());
    await act(async () => late(locked));
    expect(result.current.appLocked).toBe(false);
  } finally {
    jest.useRealTimers();
  }
});

describe('with a fake clock', () => {
  const pass = (sec: number) => act(() => jest.advanceTimersByTimeAsync(sec * 1000));
  const go = (s: string) =>
    act(() => {
      (AppState as any).currentState = s;
      appState(s);
    });
  const count = (what: string) => asked.filter(a => a === what).length;
  let appState: (s: any) => void = () => {};
  beforeEach(() => {
    jest.useFakeTimers();
    (AppState as any).currentState = 'active';
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_n, f: any) => ((appState = f), {remove: () => {}} as any));
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });
  const SNAPSHOT = 'event: snapshot\ndata: {"devices":[{"id":"d1","connected":true,"status":{"sw":true}}]}\n\n';

  test('after a 204 the stream is asked for once a minute, with polling in between', async () => {
    renderHook(() => useHouse(session));
    await pass(0);
    act(() => open()[0].head(204));
    asked = [];
    for (let min = 1; min <= 5; min++) {
      await pass(61);
      expect(FakeXhr.all).toHaveLength(1 + min);
      expect(open()).toHaveLength(1);
      act(() => open()[0].head(204));
    }
    expect(reads.length).toBeGreaterThanOrEqual(2 * 14);
    // The retry itself is all it costs.
    expect(count('/api/rooms +token')).toBe(0);
    expect(count('/api/metadata')).toBe(0);
  });

  test('a stream that is back after a 204 is live, and the house is read again: the lock may have been missed', async () => {
    const {result} = renderHook(() => useHouse(session));
    await pass(0);
    act(() => open()[0].head(204));
    rooms = {...ROOMS, locked: true};
    await pass(61);
    act(() => {
      open()[0].head(200);
      open()[0].text(SNAPSHOT);
    });
    await pass(0);
    expect(result.current.live).toBe(true);
    expect(result.current.appLocked).toBe(true);
    const polled = reads.length;
    await pass(60);
    expect(reads).toHaveLength(polled);
  });

  test('after a stream break nothing carries the token until the same hub has answered', async () => {
    const {result} = renderHook(() => useHouse(session));
    await pass(0);
    asked = [];
    act(() => {
      open()[0].head(200);
      open()[0].onerror();
    });
    await pass(5.1);
    expect(asked[0]).toBe('/api/metadata');
    expect(count('/api/metadata')).toBe(1);
    expect(open()).toHaveLength(1);
    act(() => void result.current.send('d1', 'sw', false));
    await pass(0);
    expect(asked.pop()).toBe('/api/devices/d1/commands +token');
  });

  test('another hub at the address gets no token, and is reported', async () => {
    const other = jest.fn();
    onOtherHub(other);
    const {result} = renderHook(() => useHouse(session));
    await pass(0);
    asked = [];
    hub = {name: 'Chandrabindu Smart Home', hubId: 'h2'};
    act(() => {
      open()[0].head(200);
      open()[0].onerror();
    });
    await pass(30);
    act(() => void result.current.send('d1', 'sw', false));
    await pass(1);
    expect(asked.filter(a => a.endsWith('+token'))).toEqual([]);
    expect(open()).toHaveLength(0);
    expect(other).toHaveBeenCalledWith('http://h', expect.objectContaining({hubId: 'h2'}));
  });

  test('a hub that cannot be reached keeps the session, and the stream comes back with it', async () => {
    const ended = jest.fn();
    onUnauthorized(ended);
    const {result} = renderHook(() => useHouse(session));
    await pass(0);
    asked = [];
    hub = 'down';
    act(() => {
      open()[0].head(200);
      open()[0].onerror();
    });
    await pass(90);
    expect(asked.filter(a => a.endsWith('+token'))).toEqual([]);
    expect(open()).toHaveLength(0);
    hub = {name: 'Chandrabindu Smart Home', hubId: 'h1'};
    await pass(31);
    expect(open()).toHaveLength(1);
    act(() => {
      open()[0].head(200);
      open()[0].text(SNAPSHOT);
    });
    await pass(0);
    expect(result.current.live).toBe(true);
    expect(ended).not.toHaveBeenCalled();
  });

  test('back after a long time away, the hub is asked who it is first', async () => {
    renderHook(() => useHouse(session));
    await pass(0);
    go('background');
    await pass(16);
    expect(open()).toHaveLength(0);
    asked = [];
    go('active');
    await pass(0);
    expect(asked[0]).toBe('/api/metadata');
    expect(count('/api/metadata')).toBe(1);
    expect(count('/api/rooms +token')).toBe(1);
    expect(open()).toHaveLength(1);
  });

  test('no answer given while away counts on return: late timers can run before the app hears it is back', async () => {
    renderHook(() => useHouse(session));
    await pass(0);
    await pass(5);
    act(() => {
      open()[0].head(200);
      open()[0].text(SNAPSHOT);
    });
    go('background');
    asked = [];
    await pass(11);
    expect(asked).toEqual(['/api/metadata', '/api/schedules +token']);
    go('active');
    asked = [];
    await pass(15);
    expect(asked).toEqual(['/api/metadata', '/api/schedules +token']);
    asked = [];
    await pass(15);
    expect(asked).toEqual(['/api/schedules +token']);
  });

  test('a routine that is still running is not run again, whichever view asks', async () => {
    const {result} = renderHook(() => useHouse(session));
    await pass(0);
    asked = [];
    let done = (_: unknown) => {};
    const plain = (globalThis as any).fetch;
    (globalThis as any).fetch = jest.fn((url: string, init: any) => (url.endsWith('/run') ? (asked.push('run'), new Promise(r => (done = r))) : plain(url, init)));
    act(() => {
      result.current.runRoutine('r');
      result.current.runRoutine('r');
    });
    await pass(1);
    expect(result.current.runningRoutines.r).toBe(true);
    act(() => void result.current.runRoutine('r'));
    await pass(1);
    expect(count('run')).toBe(1);
    await act(async () => done({status: 200, text: async () => '{"ok":2}'}));
    expect(result.current.runningRoutines.r).toBe(false);
    expect(result.current.routineResults.r).toBe('2 done');
    await pass(3.1);
    expect(result.current.routineResults.r).toBeUndefined();
    act(() => void result.current.runRoutine('r'));
    await pass(0);
    expect(count('run')).toBe(2);
  });
});
