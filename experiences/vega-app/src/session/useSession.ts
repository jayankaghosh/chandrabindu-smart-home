// Which hub, who is signed in, and the LAN address for Drive. Port of HomeRepository.kt's checkAndLoad, route and account parts.
import {useCallback, useEffect, useRef, useState} from 'react';
import {HubError, HubMeta, knock, normalizeAddress, onOtherHub, onUnauthorized, request, trustHub} from '../api/hub';
import {probeLan} from '../api/lan';
import {get, remove, sessionKey, set} from '../api/storage';
import {loginError, pairingError, twoFactorError, twoFactorKind} from './pairing';

export type Phase = 'checking' | 'address' | 'unreachable' | 'notHub' | 'notOnboarded' | 'signIn' | 'twoFactor' | 'twoFactorSetup' | 'ready';
export type StoredSession = {token: string; username: string; role: 'admin' | 'user'};

export const DEFAULT_ADDRESS = 'http://192.168.68.68';
const RETRY_MS = 1500;
const AWAY_PROBE_MS = 20000;
const LOGOUT_MS = 4000;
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

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export function useSession() {
  const [phase, setPhase] = useState<Phase>('checking');
  const [address, setAddress] = useState(DEFAULT_ADDRESS);
  const [servers, setServers] = useState<string[]>([]);
  const [hubId, setHubId] = useState<string>();
  const [session, setSession] = useState<StoredSession>();
  const [lanBase, setLanBase] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  // Read inside async callbacks, where state would be stale.
  const live = useRef({address, hubId, session});
  live.current = {address, hubId, session};
  const challenge = useRef<{challenge: string; username: string} | null>(null);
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

  /** Our hub answered at `addr`: its own session (looked up by hub id, never by address), or the next step. */
  const route = useCallback(
    async (addr: string, meta: HubMeta) => {
      challenge.current = null;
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
      const stored = parseSession(readJson(await get(sessionKey(meta.hubId)), null));
      if (!stored) {
        forget();
        return setPhase('signIn');
      }
      live.current.session = stored;
      setSession(stored);
      setPhase('ready');
      refreshLan();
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

  const expire = useCallback(() => {
    const h = live.current.hubId;
    if (h) remove(sessionKey(h));
    live.current.session = undefined;
    forget();
    setError(ENDED);
    setPhase('signIn');
  }, []);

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

  const adopt = async (r: unknown, username: string) => {
    const h = live.current.hubId;
    const s = parseSession(r, username);
    if (!s || !h) return setError('Something went wrong.');
    await set(sessionKey(h), JSON.stringify(s));
    challenge.current = null;
    live.current.session = s;
    setSession(s);
    setError(undefined);
    setPhase('ready');
    refreshLan();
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
      await adopt(r, '');
    } catch (e) {
      setError(e instanceof HubError && e.kind !== 'unreachable' ? pairingError(e.status ?? 0, e.message) : NO_HUB);
    }
  };

  const signIn = async (username: string, password: string) => {
    setError(undefined);
    try {
      const r = await request<{challenge?: string}>(live.current.address, '/api/auth/login', {method: 'POST', body: {username, password}});
      const step = twoFactorKind(r);
      if (step === 'verify') {
        challenge.current = {challenge: r.challenge as string, username};
        return setPhase('twoFactor');
      }
      if (step === 'setup') return setPhase('twoFactorSetup');
      await adopt(r, username);
    } catch (e) {
      setError(e instanceof HubError ? loginError(e) : NO_HUB);
    }
  };

  const verify = async (code: string) => {
    const c = challenge.current;
    if (!c) return setPhase('signIn');
    setError(undefined);
    try {
      const r = await request(live.current.address, '/api/auth/2fa', {method: 'POST', body: {challenge: c.challenge, code}});
      await adopt(r, c.username);
    } catch (e) {
      const {expired, message} = twoFactorError(e);
      setError(message);
      if (expired) {
        challenge.current = null;
        setPhase('signIn');
      }
    }
  };

  /** "Change hub": the address screen on purpose; connecting (or cancelling with the current address) leaves it. */
  const changeHub = () => {
    setError(undefined);
    setPhase('address');
  };

  const cancelTwoFactor = () => {
    challenge.current = null;
    setError(undefined);
    setPhase('signIn');
  };

  const signOut = async () => {
    const {address: a, hubId: h, session: s} = live.current;
    if (!s || leaving.current === s.token) return;
    leaving.current = s.token;
    // First, while the token still counts: the hub's answer clears the rooms unlocked on this TV.
    await request(a, '/api/auth/logout', {method: 'POST', token: s.token, timeoutMs: LOGOUT_MS}).catch(() => {});
    leaving.current = null;
    // Another hub or another person may be signed in by now: end only the session this began with.
    if (live.current.session?.token === s.token) {
      live.current.session = undefined;
      forget();
      setError(undefined);
      setPhase(p => (p === 'ready' ? 'signIn' : p));
    }
    if (h && parseSession(readJson(await get(sessionKey(h)), null))?.token === s.token) await remove(sessionKey(h));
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
    signIn,
    verify,
    cancelTwoFactor,
    changeHub,
    signOut,
    expire,
    refreshLan,
  };
}
