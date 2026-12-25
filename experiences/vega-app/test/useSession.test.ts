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
import {AppState} from 'react-native';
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
const mia = {token: 't', username: 'mia', role: 'user', name: 'Mia', avatar: 'ninja'};
const leo = {token: 't2', username: 'leo', role: 'user', name: 'Leo', avatar: 'panda'};
const saved = (hub = 'h1') => JSON.parse(store[`session:hub:${hub}`] ?? '[]').map((p: any) => p.username);
/** Opens the app and picks someone from who's signed in on this TV. */
const opened = async (username = 'mia') => {
  const view = renderHook(() => useSession());
  await waitFor(() => expect(view.result.current.phase).toBe('who'));
  await act(() => view.result.current.pick(username));
  return view;
};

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

  // One person, saved before a TV could hold several: still signed in.
  store['session:hub:h1'] = JSON.stringify({token: 't', username: 'mia', role: 'admin'});
  const again = await opened();
  expect(again.result.current.phase).toBe('ready');
  expect(again.result.current.session).toMatchObject({token: 't', username: 'mia', role: 'admin'});
});

test('opening the app asks who is watching, and each person comes back with their own session', async () => {
  store.server = 'http://hub';
  store['session:hub:h1'] = JSON.stringify([mia, leo]);
  serve(meta());
  const {result} = renderHook(() => useSession());
  await waitFor(() => expect(result.current.phase).toBe('who'));
  expect(result.current.people.map(p => p.name)).toEqual(['Mia', 'Leo']);
  expect(result.current.session).toBeUndefined();
  await act(() => result.current.pick('leo'));
  expect(result.current.phase).toBe('ready');
  expect(result.current.session?.token).toBe('t2');
  act(() => result.current.switchUser());
  expect(result.current.phase).toBe('who');
  expect(result.current.session).toBeUndefined();
  await act(() => result.current.pick('mia'));
  expect(result.current.session?.token).toBe('t');
  expect(saved()).toEqual(['mia', 'leo']);
});

const AVATARS = [{id: 'ninja', name: 'Ninja'}, {id: 'panda', name: 'Panda'}];

test('adding someone asks for a name and a picture, and leaves the others signed in', async () => {
  store.server = 'http://hub';
  store['session:hub:h1'] = JSON.stringify([mia]);
  let profile: any = {name: null, avatar: null};
  serve((p, init) => {
    if (p === '/api/metadata') return [200, HUB];
    if (p === '/api/pairing/token') return [200, {token: 'new', username: 'leo', role: 'user'}];
    if (p === '/api/profile' && init.headers.Authorization === 'Bearer new') {
      if (init.method === 'PUT') profile = {...profile, ...JSON.parse(init.body)};
      return [200, {...profile, avatars: AVATARS}];
    }
    return [404, {}];
  });
  const {result} = await opened();
  act(() => result.current.switchUser());
  act(() => result.current.addUser());
  expect(result.current.phase).toBe('signIn');
  act(() => result.current.cancelSignIn());
  expect(result.current.phase).toBe('who');
  act(() => result.current.addUser());
  await act(() => result.current.signInWithCode('123456'));
  expect(result.current.phase).toBe('profile');
  expect(result.current.avatars).toEqual(AVATARS);
  await act(async () => void (await result.current.saveProfile({name: 'Leo', avatar: 'panda'})));
  expect(profile).toEqual({name: 'Leo', avatar: 'panda'});
  expect(result.current.phase).toBe('ready');
  expect(result.current.session).toMatchObject({name: 'Leo', avatar: 'panda'});
  expect(saved()).toEqual(['mia', 'leo']);
  // Left half-way, the questions come again; answered on another TV, they don't.
  store['session:hub:h1'] = JSON.stringify([{token: 'new', username: 'leo', role: 'user'}]);
  expect((await opened('leo')).result.current.phase).toBe('ready');
  profile = {name: null, avatar: null};
  store['session:hub:h1'] = JSON.stringify([{token: 'new', username: 'leo', role: 'user'}]);
  expect((await opened('leo')).result.current.phase).toBe('profile');
});

test('a new code for someone already here replaces their old sign-in, and the hub forgets it', async () => {
  store.server = 'http://hub';
  store['session:hub:h1'] = JSON.stringify([mia, leo]);
  serve(p => (p === '/api/metadata' ? [200, HUB] : p === '/api/pairing/token' ? [200, {token: 'new', username: 'Mia', role: 'user'}] : [404, {}]));
  const {result} = renderHook(() => useSession());
  await waitFor(() => expect(result.current.phase).toBe('who'));
  act(() => result.current.addUser());
  await act(() => result.current.signInWithCode('123456'));
  expect(JSON.parse(store['session:hub:h1']).map((p: any) => p.token)).toEqual(['new', 't2']);
  expect(calls.filter(c => c.url.endsWith('/api/auth/logout')).map(c => c.init.headers.Authorization)).toEqual(['Bearer t']);
});

test('one person signing out, or being signed out by the hub, leaves the others on this TV', async () => {
  for (const how of ['signOut', '401']) {
    store.server = 'http://hub';
    store['session:hub:h1'] = JSON.stringify([mia, leo]);
    serve(p => (p === '/api/metadata' ? [200, HUB] : p === '/api/rooms' ? [401, {}] : [404, {}]));
    const {result, unmount} = await opened();
    if (how === 'signOut') await act(() => result.current.signOut());
    else await act(() => request('http://hub', '/api/rooms', {token: 't'}).catch(() => {}));
    await waitFor(() => expect(saved()).toEqual(['leo']));
    expect(result.current.phase).toBe('who');
    expect(result.current.error).toBe(how === 'signOut' ? undefined : "Mia's session ended. Add them again with a new code.");
    await act(() => result.current.pick('leo'));
    expect(result.current.phase).toBe('ready');
    unmount();
  }
});

test('coming back after a long time away asks again; after a short one it does not', async () => {
  const heard: ((s: string) => void)[] = [];
  const real = AppState.addEventListener;
  (AppState as any).addEventListener = (_: string, f: any) => {
    heard.push(f);
    return {remove: () => {}};
  };
  const now = jest.spyOn(Date, 'now');
  try {
    store.server = 'http://hub';
    store['session:hub:h1'] = JSON.stringify([mia]);
    serve(meta());
    const {result} = await opened();
    const away = (min: number) => {
      const t = Date.now();
      act(() => heard.forEach(f => f('background')));
      now.mockReturnValue(t + min * 60000);
      act(() => heard.forEach(f => f('active')));
    };
    away(5);
    expect(result.current.phase).toBe('ready');
    away(31);
    expect(result.current.phase).toBe('who');
  } finally {
    now.mockRestore();
    (AppState as any).addEventListener = real;
  }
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
    if (p === '/api/pairing/token') return JSON.parse(init.body).client === 'vega-tv' ? [200, {token: 'pt', username: 'mia'}] : [400, {}];
    return [404, {}];
  });
  const {result} = renderHook(() => useSession());
  await waitFor(() => expect(result.current.phase).toBe('address'));
  await act(() => result.current.connect('Hub.Local/'));
  expect(result.current.phase).toBe('signIn');
  expect(store.server).toBe('http://hub.local');
  expect(JSON.parse(store.servers)).toEqual(['http://hub.local']);
  await act(() => result.current.signInWithCode('123456'));
  // An older hub has no names or pictures to ask for.
  expect(result.current.phase).toBe('ready');
  expect(JSON.parse(store['session:hub:h1'])).toMatchObject([{token: 'pt', username: 'mia', role: 'user'}]);
});

test('a 401 on the current token ends the session', async () => {
  store.server = 'http://hub';
  store['session:hub:h1'] = JSON.stringify({token: 't', username: 'mia', role: 'user'});
  serve(p => (p === '/api/metadata' ? [200, HUB] : p === '/api/profile' ? [404, {}] : [401, {error: 'unauthorized'}]));
  const {result} = await opened();
  expect(result.current.phase).toBe('ready');
  await act(() => request('http://lan', '/api/drive/search', {token: 'old'}).catch(() => {}));
  expect(result.current.phase).toBe('ready');
  await act(() => request('http://lan', '/api/drive/search', {token: 't'}).catch(() => {}));
  expect(result.current.phase).toBe('signIn');
  expect(result.current.error).toBe('Your session ended. Please sign in again.');
  await waitFor(() => expect(store['session:hub:h1']).toBeUndefined());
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
    const {result, unmount} = await opened();
    expect(result.current.phase).toBe('ready');
    await act(() => result.current.signOut());
    const out = calls.filter(c => c.url.endsWith('/api/auth/logout'));
    expect(out.map(c => [c.init.method, c.init.headers.Authorization])).toEqual([['POST', 'Bearer t']]);
    expect(held).toBeTruthy();
    expect(result.current.phase).toBe('signIn');
    expect(result.current.error).toBeUndefined();
    await waitFor(() => expect(store['session:hub:h1']).toBeUndefined());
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
  const {result} = await opened();
  expect(result.current.phase).toBe('ready');
  let out: Promise<void>;
  await act(async () => void (out = result.current.signOut()));
  act(() => result.current.changeHub());
  await act(() => result.current.connect('other'));
  await act(async () => {
    answer();
    await out;
  });
  expect(result.current.phase).toBe('who');
  expect(result.current.people.map(p => p.username)).toEqual(['leo']);
  expect(store['session:hub:h2']).toBeTruthy();
  // The first hub was still signed out of.
  await waitFor(() => expect(store['session:hub:h1']).toBeUndefined());
});

test('the address screen opened during a sign-out stays', async () => {
  store.server = 'http://hub';
  store['session:hub:h1'] = JSON.stringify({token: 't', username: 'mia', role: 'user'});
  serve(meta());
  const {result} = await opened();
  expect(result.current.phase).toBe('ready');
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
  const {result} = await opened();
  expect(result.current.phase).toBe('ready');
  await act(async () => void (await Promise.all([result.current.signOut(), result.current.signOut()])));
  expect(calls.filter(c => c.url.endsWith('/api/auth/logout'))).toHaveLength(1);
  expect(result.current.phase).toBe('signIn');
});

test("another hub found at the address mid-session gets its own sign-in, and the first hub's session is kept", async () => {
  store.server = 'http://hub';
  store['session:hub:h1'] = JSON.stringify({token: 't', username: 'mia', role: 'user'});
  serve(meta());
  const {result} = await opened();
  expect(result.current.phase).toBe('ready');
  serve(meta({...HUB, hubId: 'h2'}));
  calls = [];
  doubtHub('http://hub', 'h1');
  await act(() => request('http://hub', '/api/rooms', {token: 't'}).catch(() => {}));
  await waitFor(() => expect(result.current.phase).toBe('signIn'));
  expect(result.current.hubId).toBe('h2');
  expect(calls.some(c => c.init.headers.Authorization)).toBe(false);
  expect(store['session:hub:h1']).toBeTruthy();
});
