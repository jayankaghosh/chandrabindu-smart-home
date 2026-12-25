// Which hub, who is signed in on this TV and which of them is watching, and the LAN address for Drive. Port of HomeRepository.kt's checkAndLoad, route and account parts.
import {useCallback, useEffect, useRef, useState} from 'react';
import {AppState} from 'react-native';
import {errorText, HubError, HubMeta, knock, normalizeAddress, onOtherHub, onUnauthorized, request, trustHub} from '../api/hub';
import {probeLan} from '../api/lan';
import {get, remove, sessionKey, set} from '../api/storage';
import {pairingError} from './pairing';

export type Phase = 'checking' | 'address' | 'unreachable' | 'notHub' | 'notOnboarded' | 'who' | 'signIn' | 'profile' | 'ready';
export type StoredSession = {token: string; username: string; role: 'admin' | 'user'};
/** Someone signed in on this TV. The hub keeps the name and picture; these are the last ones it said. */
export type Person = StoredSession & {name?: string; avatar?: string; /** When they were last picked. */ usedAt?: number};
export type AvatarChoice = {id: string; name: string};
export const NAME_MAX = 24;

export const DEFAULT_ADDRESS = 'http://192.168.68.68';
const RETRY_MS = 1500;
const AWAY_PROBE_MS = 20000;
const LOGOUT_MS = 4000;
/** Away this long, whoever comes back may be someone else. */
const ASK_AGAIN_MS = 30 * 60000;
const PROFILE_MS = 8000;
const ENDED = 'Your session ended. Please sign in again.';
const NO_HUB = "Can't reach your home hub.";

export const hostOf = (address: string) => address.replace(/^https?:\/\//, '');

/** A stored or freshly issued session, or null when it isn't one. */
export function parseSession(r: unknown, username = ''): StoredSession | null {
  const o = r as {token?: unknown; username?: unknown; role?: unknown} | null;
  if (!o || typeof o.token !== 'string' || !o.token) return null;
  return {token: o.token, username: typeof o.username === 'string' ? o.username : username, role: o.role === 'admin' ? 'admin' : 'user'};
}

/** Stored JSON, or `fallback` when it is missing or damaged. */
function readJson<T>(raw: string | null, fallback: T): T {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

/** Everyone in a stored list. Before a TV could hold several people it was one session on its own. */
export function parsePeople(raw: string | null): Person[] {
  const v = readJson<unknown>(raw, null);
  return (Array.isArray(v) ? v : [v]).flatMap(o => {
    const p = parseSession(o);
    if (!p) return [];
    const text = (x: unknown) => (typeof x === 'string' && x ? x : undefined);
    return [{...p, name: text(o.name), avatar: text(o.avatar), usedAt: typeof o.usedAt === 'number' ? o.usedAt : undefined}];
  });
}

export const nameOf = (p: Person) => p.name || p.username || 'You';
const samePerson = (a: Person, b: Person) => a.username.toLowerCase() === b.username.toLowerCase();

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export function useSession() {
  const [phase, setPhase] = useState<Phase>('checking');
  const [address, setAddress] = useState(DEFAULT_ADDRESS);
  const [servers, setServers] = useState<string[]>([]);
  const [hubId, setHubId] = useState<string>();
  const [people, setPeople] = useState<Person[]>([]);
  /** Who is watching. */
  const [session, setSession] = useState<Person>();
  const [avatars, setAvatars] = useState<AvatarChoice[]>([]);
  const [lanBase, setLanBase] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  // Read inside async callbacks, where state would be stale.
  const live = useRef({address, hubId, people, session});
  live.current = {address, hubId, people, session};
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const lanRun = useRef(0);
  /** The token being signed out, so a second press sends nothing. */
  const leaving = useRef<string | null>(null);

  const refreshLan = useCallback(() => {
    const run = ++lanRun.current;
    setLanBase(null);
    const {address: a, hubId: h} = live.current;
    if (!h) return;
    probeLan(a, h).then(b => run === lanRun.current && setLanBase(b));
  }, []);

  const forget = () => {
    lanRun.current++;
    setLanBase(null);
    setSession(undefined);
  };

  /** Changes a hub's stored people, one change at a time, and what's on screen when it is this hub. */
  const change = useCallback((h: string, f: (now: Person[]) => Person[]) => {
    const job = writes.current.then(async () => {
      const next = f(parsePeople(await get(sessionKey(h))));
      await (next.length ? set(sessionKey(h), JSON.stringify(next)) : remove(sessionKey(h)));
      if (live.current.hubId === h) setPeople(next);
    });
    writes.current = job.catch(() => {});
    return job;
  }, []);

  /** Our hub answered at `addr`: whoever was watching, the people signed in here (looked up by hub id, never by address), or sign-in. */
  const route = useCallback(
    async (addr: string, meta: HubMeta) => {
      setError(undefined);
      trustHub();
      // Without an id there is nothing to key a token by, so never send one.
      if (!meta.hubId) return setPhase('notHub');
      live.current = {...live.current, address: addr, hubId: meta.hubId};
      setAddress(addr);
      setHubId(meta.hubId);
      if (!meta.onboarded) {
        forget();
        return setPhase('notOnboarded');
      }
      await writes.current;
      const here = parsePeople(await get(sessionKey(meta.hubId)));
      setPeople(here);
      if (live.current.session && here.some(p => p.token === live.current.session?.token)) {
        setPhase('ready');
        return refreshLan();
      }
      live.current.session = undefined;
      forget();
      setPhase(here.length ? 'who' : 'signIn');
    },
    [refreshLan],
  );

  const check = useCallback(
    async (addr: string) => {
      let r = await knock(addr);
      if (r === 'unreachable') {
        // One slow first request is not a lost hub.
        await wait(RETRY_MS);
        r = await knock(addr);
      }
      if (typeof r !== 'string') return route(addr, r);
      setAddress(addr);
      setPhase(r);
    },
    [route],
  );

  useEffect(() => {
    (async () => {
      const list = readJson<unknown>(await get('servers'), []);
      setServers(Array.isArray(list) ? list.filter((a): a is string => typeof a === 'string') : []);
      const saved = await get('server');
      if (saved) check(saved);
      else setPhase('address');
    })();
  }, [check]);

  // Away: knock quietly every 20 s and come back by itself once the hub answers.
  useEffect(() => {
    if (phase !== 'unreachable' && phase !== 'notHub') return;
    const t = setInterval(() => {
      const addr = live.current.address;
      knock(addr).then(r => {
        if (typeof r !== 'string' && addr === live.current.address) route(addr, r);
      });
    }, AWAY_PROBE_MS);
    return () => clearInterval(t);
  }, [phase, route]);

  /** Takes this person off the TV. Everyone else stays signed in. */
  const leave = useCallback(
    (h: string, p: Person, message?: (othersLeft: boolean) => string) => {
      live.current.session = undefined;
      forget();
      const others = live.current.people.some(x => x.token !== p.token);
      setError(message?.(others));
      setPhase(now => (now === 'ready' || now === 'profile' || now === 'who' ? (others ? 'who' : 'signIn') : now));
      change(h, now => now.filter(x => x.token !== p.token)).catch(() => {});
    },
    [change],
  );

  const expire = useCallback(() => {
    const {hubId: h, session: p} = live.current;
    if (h && p) leave(h, p, others => (others ? `${nameOf(p)}'s session ended. Add them again with a new code.` : ENDED));
  }, [leave]);

  /** Back to "Who's watching?". Nobody is signed out. */
  const switchUser = useCallback(() => {
    live.current.session = undefined;
    forget();
    setError(undefined);
    setPhase(now => (now === 'ready' || now === 'profile' ? 'who' : now));
  }, []);

  useEffect(() => {
    let left: number | null = null;
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') return void (left ??= Date.now());
      if (left !== null && Date.now() - left >= ASK_AGAIN_MS && live.current.session) switchUser();
      left = null;
    });
    return () => sub.remove();
  }, [switchUser]);

  // A 401 on the current token, from any screen, ends the session. Late answers for an older token are ignored.
  useEffect(() => {
    onUnauthorized(token => token === live.current.session?.token && expire());
    return () => onUnauthorized(null);
  }, [expire]);

  // Mid-session our address turned out to be another hub's: that hub gets its own session or sign-in, never this token.
  useEffect(() => {
    onOtherHub((addr, meta) => live.current.session && addr === live.current.address && route(addr, meta));
    return () => onOtherHub(null);
  }, [route]);

  const update = (h: string, p: Person, more: Partial<Person>) => {
    if (live.current.session?.token === p.token) {
      live.current.session = {...live.current.session, ...more};
      setSession(live.current.session);
    }
    return change(h, now => now.map(x => (x.token === p.token ? {...x, ...more} : x)));
  };

  /** This person watches now. The name and picture are asked for after every sign-in, and for as long as either is missing. */
  const enter = async (h: string, p: Person, ask: boolean) => {
    live.current.session = p;
    setSession(p);
    setError(undefined);
    refreshLan();
    update(h, p, {usedAt: Date.now()}).catch(() => {});
    const known = !ask && !!p.name && !!p.avatar;
    if (known) setPhase('ready');
    const mine = await request<{name?: string | null; avatar?: string | null; avatars?: AvatarChoice[]}>(live.current.address, '/api/profile', {token: p.token, timeoutMs: PROFILE_MS}).catch(() => null);
    // Signed out, switched or on another hub by now.
    if (live.current.session?.token !== p.token || live.current.hubId !== h) return;
    const next = (to: Phase) => !known && setPhase(now => (now === 'who' || now === 'signIn' ? to : now));
    if (!mine || !Array.isArray(mine.avatars)) return next('ready');
    setAvatars(mine.avatars);
    update(h, p, {name: mine.name || undefined, avatar: mine.avatar || undefined}).catch(() => {});
    next(ask || !mine.name || !mine.avatar ? 'profile' : 'ready');
  };

  const pick = async (username: string) => {
    const {hubId: h, people: all} = live.current;
    const p = all.find(x => x.username === username);
    if (h && p) await enter(h, p, false);
  };

  /** Saves a new name, picture or both on the hub, for every TV. False (with `error` set) when it didn't. */
  const saveProfile = async (more: {name?: string; avatar?: string}): Promise<boolean> => {
    const {address: a, hubId: h, session: p} = live.current;
    if (!h || !p) return false;
    setError(undefined);
    try {
      await request(a, '/api/profile', {method: 'PUT', token: p.token, body: more});
    } catch (e) {
      if (!(e instanceof HubError && e.kind === 'unauthorized')) setError(errorText(e));
      return false;
    }
    update(h, p, more).catch(() => {});
    setPhase(now => (now === 'profile' ? 'ready' : now));
    return true;
  };

  const adopt = async (r: unknown) => {
    const h = live.current.hubId;
    const p: Person | null = parseSession(r);
    if (!p || !h) return setError('Something went wrong.');
    const old = live.current.people.find(x => samePerson(x, p));
    await change(h, now => (now.some(x => samePerson(x, p)) ? now.map(x => (samePerson(x, p) ? p : x)) : [...now, p]));
    // Their last sign-in here would stay in their list of linked devices for a year.
    if (old) request(live.current.address, '/api/auth/logout', {method: 'POST', token: old.token, timeoutMs: LOGOUT_MS}).catch(() => {});
    await enter(h, p, true);
  };

  const connect = useCallback(
    async (input: string) => {
      const addr = normalizeAddress(input);
      setError(undefined);
      const r = await knock(addr);
      if (r === 'unreachable') return setError(`Can't reach ${hostOf(addr)}. Check the address, and that this TV is on your home Wi-Fi.`);
      if (r === 'notHub') return setError(`Something answered at ${hostOf(addr)}, but it isn't your home hub.`);
      const list = [addr, ...servers.filter(a => a !== addr)];
      setServers(list);
      await Promise.all([set('server', addr), set('servers', JSON.stringify(list))]);
      await route(addr, r);
    },
    [servers, route],
  );

  // Sign-in calls go only to an address whose metadata just passed (phase signIn), and carry no token.
  const signInWithCode = async (code: string) => {
    setError(undefined);
    try {
      const r = await request(live.current.address, '/api/pairing/token', {method: 'POST', body: {code, client: 'vega-tv'}});
      await adopt(r);
    } catch (e) {
      setError(e instanceof HubError && e.kind !== 'unreachable' ? pairingError(e.status ?? 0, e.message) : NO_HUB);
    }
  };

  const addUser = () => {
    setError(undefined);
    setPhase('signIn');
  };
  const cancelSignIn = () => {
    setError(undefined);
    setPhase('who');
  };

  /** "Change hub": the address screen on purpose; connecting (or cancelling with the current address) leaves it. */
  const changeHub = () => {
    setError(undefined);
    setPhase('address');
  };

  const signOut = async () => {
    const {address: a, hubId: h, session: s} = live.current;
    if (!s || leaving.current === s.token) return;
    leaving.current = s.token;
    // First, while the token still counts: the hub's answer clears the rooms unlocked on this TV.
    await request(a, '/api/auth/logout', {method: 'POST', token: s.token, timeoutMs: LOGOUT_MS}).catch(() => {});
    leaving.current = null;
    // Another hub or another person may be watching by now: end only the session this began with.
    if (h && live.current.session?.token === s.token) leave(h, s);
    else if (h) await change(h, now => now.filter(x => x.token !== s.token));
  };

  return {
    phase,
    address,
    servers,
    hubId,
    session,
    lanBase,
    error,
    connect,
    signInWithCode,
    people,
    avatars,
    pick,
    addUser,
    cancelSignIn,
    switchUser,
    saveProfile,
    clearError: () => setError(undefined),
    changeHub,
    signOut,
    expire,
    refreshLan,
  };
}
