const store: Record<string, string> = {};
jest.mock(
  '@amazon-devices/react-native-async-storage__async-storage',
  () => ({
    getItem: async (k: string) => store[k] ?? null,
    setItem: async (k: string, v: string) => void (store[k] = v),
    removeItem: async (k: string) => void delete store[k],
  }),
  {virtual: true},
);
import {act, renderHook, waitFor} from '@testing-library/react-native';
import {doubtHub, request} from '../src/api/hub';
import {useSession} from '../src/session/useSession';

const HUB = {name: 'Chandrabindu Smart Home', hubId: 'h1', onboarded: true};
type Route = (path: string, init: any) => [number, unknown];
let calls: {url: string; init: any}[] = [];
const serve = (route: Route) =>
  ((globalThis as any).fetch = jest.fn(async (url: string, init: any) => {
    calls.push({url, init});
    const [status, json] = route(url.replace(/^http:\/\/[^/]+/, ''), init);
    return {status, json: async () => json, text: async () => JSON.stringify(json)};
  }));
const meta = (m: object = HUB): Route => p => (p === '/api/metadata' ? [200, m] : [404, {}]);

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  calls = [];
});

test('first launch asks for the address', async () => {
  serve(meta());
  const {result} = renderHook(() => useSession());
  await waitFor(() => expect(result.current.phase).toBe('address'));
  expect(result.current.address).toBe('http://192.168.68.68');
});

test('a session is found by hub id, never by address', async () => {
  store.server = 'http://hub';
  store['session:hub:other'] = JSON.stringify({token: 'x', username: 'u', role: 'user'});
  serve(meta());
  const {result} = renderHook(() => useSession());
  await waitFor(() => expect(result.current.phase).toBe('signIn'));
  expect(calls.some(c => c.init.headers.Authorization)).toBe(false);

  store['session:hub:h1'] = JSON.stringify({token: 't', username: 'mia', role: 'admin'});
  const again = renderHook(() => useSession());
  await waitFor(() => expect(again.result.current.phase).toBe('ready'));
  expect(again.result.current.session).toEqual({token: 't', username: 'mia', role: 'admin'});
});

test('something else at the address is notHub; an unfinished hub is notOnboarded', async () => {
  store.server = 'http://hub';
  serve(meta({name: 'Router'}));
  const a = renderHook(() => useSession());
  await waitFor(() => expect(a.result.current.phase).toBe('notHub'));
  serve(meta({...HUB, onboarded: false}));
  const b = renderHook(() => useSession());
  await waitFor(() => expect(b.result.current.phase).toBe('notOnboarded'));
});

test('connect remembers the address and pairing saves the session under the hub id', async () => {
  serve((p, init) => {
    if (p === '/api/metadata') return [200, HUB];
    if (p === '/api/pairing/token') return JSON.parse(init.body).client === 'vega-tv' ? [200, {token: 'pt'}] : [400, {}];
    return [404, {}];
  });
  const {result} = renderHook(() => useSession());
  await waitFor(() => expect(result.current.phase).toBe('address'));
  await act(() => result.current.connect('Hub.Local/'));
  expect(result.current.phase).toBe('signIn');
  expect(store.server).toBe('http://hub.local');
  expect(JSON.parse(store.servers)).toEqual(['http://hub.local']);
  await act(() => result.current.signInWithCode('123456'));
  expect(result.current.phase).toBe('ready');
  expect(JSON.parse(store['session:hub:h1'])).toEqual({token: 'pt', username: '', role: 'user'});
});

test('an expired 2FA step goes back to sign-in with its own message', async () => {
  store.server = 'http://hub';
  serve(p => {
    if (p === '/api/metadata') return [200, HUB];
    if (p === '/api/auth/login') return [200, {twoFactor: 'verify', challenge: 'c1'}];
    if (p === '/api/auth/2fa') return [401, {error: 'That took too long. Sign in again.', expired: true}];
    return [404, {}];
  });
  const {result} = renderHook(() => useSession());
  await waitFor(() => expect(result.current.phase).toBe('signIn'));
  await act(() => result.current.signIn('mia', 'pw'));
  expect(result.current.phase).toBe('twoFactor');
  await act(() => result.current.verify('000000'));
  expect(result.current.phase).toBe('signIn');
  expect(result.current.error).toBe('That took too long. Sign in again.');
});

test('a 401 on the current token ends the session', async () => {
  store.server = 'http://hub';
  store['session:hub:h1'] = JSON.stringify({token: 't', username: 'mia', role: 'user'});
  serve(p => (p === '/api/metadata' ? [200, HUB] : [401, {error: 'unauthorized'}]));
  const {result} = renderHook(() => useSession());
  await waitFor(() => expect(result.current.phase).toBe('ready'));
  await act(() => request('http://lan', '/api/drive/search', {token: 'old'}).catch(() => {}));
  expect(result.current.phase).toBe('ready');
  await act(() => request('http://lan', '/api/drive/search', {token: 't'}).catch(() => {}));
  expect(result.current.phase).toBe('signIn');
  expect(result.current.error).toBe('Your session ended. Please sign in again.');
  expect(store['session:hub:h1']).toBeUndefined();
});

test('sign-out tells the hub before the token goes, and still signs out when the hub does not answer', async () => {
  for (const status of [200, 500]) {
    store.server = 'http://hub';
    store['session:hub:h1'] = JSON.stringify({token: 't', username: 'mia', role: 'user'});
    calls = [];
    let held: string | undefined;
    serve(p => {
      if (p === '/api/metadata') return [200, HUB];
      if (p === '/api/auth/logout') held = store['session:hub:h1'];
      return [status, {}];
    });
    const {result, unmount} = renderHook(() => useSession());
    await waitFor(() => expect(result.current.phase).toBe('ready'));
    await act(() => result.current.signOut());
    const out = calls.filter(c => c.url.endsWith('/api/auth/logout'));
    expect(out.map(c => [c.init.method, c.init.headers.Authorization])).toEqual([['POST', 'Bearer t']]);
    expect(held).toBeTruthy();
    expect(result.current.phase).toBe('signIn');
    expect(result.current.error).toBeUndefined();
    expect(store['session:hub:h1']).toBeUndefined();
    unmount();
  }
});

test('changing hub while the hub is being told about the sign-out is not undone', async () => {
  store.server = 'http://hub';
  store['session:hub:h1'] = JSON.stringify({token: 't', username: 'mia', role: 'user'});
  store['session:hub:h2'] = JSON.stringify({token: 't2', username: 'leo', role: 'user'});
  let answer = () => {};
  (globalThis as any).fetch = jest.fn(async (url: string) => {
    if (url.endsWith('/api/auth/logout')) await new Promise<void>(r => (answer = r));
    const json = {...HUB, hubId: url.startsWith('http://other') ? 'h2' : 'h1'};
    return {status: 200, json: async () => json, text: async () => JSON.stringify(json)};
  });
  const {result} = renderHook(() => useSession());
  await waitFor(() => expect(result.current.phase).toBe('ready'));
  let out: Promise<void>;
  await act(async () => void (out = result.current.signOut()));
  act(() => result.current.changeHub());
  await act(() => result.current.connect('other'));
  await act(async () => {
    answer();
    await out;
  });
  expect(result.current.phase).toBe('ready');
  expect(result.current.session?.token).toBe('t2');
  expect(store['session:hub:h2']).toBeTruthy();
  // The first hub was still signed out of.
  expect(store['session:hub:h1']).toBeUndefined();
});

test('the address screen opened during a sign-out stays', async () => {
  store.server = 'http://hub';
  store['session:hub:h1'] = JSON.stringify({token: 't', username: 'mia', role: 'user'});
  serve(meta());
  const {result} = renderHook(() => useSession());
  await waitFor(() => expect(result.current.phase).toBe('ready'));
  await act(async () => {
    const out = result.current.signOut();
    result.current.changeHub();
    await out;
  });
  expect(result.current.phase).toBe('address');
  expect(result.current.session).toBeUndefined();
});

test('two sign-outs send one POST', async () => {
  store.server = 'http://hub';
  store['session:hub:h1'] = JSON.stringify({token: 't', username: 'mia', role: 'user'});
  serve(meta());
  const {result} = renderHook(() => useSession());
  await waitFor(() => expect(result.current.phase).toBe('ready'));
  await act(async () => void (await Promise.all([result.current.signOut(), result.current.signOut()])));
  expect(calls.filter(c => c.url.endsWith('/api/auth/logout'))).toHaveLength(1);
  expect(result.current.phase).toBe('signIn');
});

test("another hub found at the address mid-session gets its own sign-in, and the first hub's session is kept", async () => {
  store.server = 'http://hub';
  store['session:hub:h1'] = JSON.stringify({token: 't', username: 'mia', role: 'user'});
  serve(meta());
  const {result} = renderHook(() => useSession());
  await waitFor(() => expect(result.current.phase).toBe('ready'));
  serve(meta({...HUB, hubId: 'h2'}));
  calls = [];
  doubtHub('http://hub', 'h1');
  await act(() => request('http://hub', '/api/rooms', {token: 't'}).catch(() => {}));
  await waitFor(() => expect(result.current.phase).toBe('signIn'));
  expect(result.current.hubId).toBe('h2');
  expect(calls.some(c => c.init.headers.Authorization)).toBe(false);
  expect(store['session:hub:h1']).toBeTruthy();
});
