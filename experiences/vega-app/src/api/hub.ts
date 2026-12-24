import {AppState} from 'react-native';

export class HubError extends Error {
  kind: 'unauthorized' | 'server' | 'unreachable';
  status?: number;
  constructor(kind: HubError['kind'], message: string, status?: number) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

export type ReqOpts = {
  method?: string;
  body?: unknown;
  token?: string;
  timeoutMs?: number;
  headers?: Record<string, string>;
  /** Aborting it drops the request (which then fails as unreachable). */
  signal?: AbortSignal;
};

/** `Hub.Local:80/` -> `http://hub.local`: one spelling per address, so history and sessions don't split. */
export function normalizeAddress(input: string): string {
  let s = input.trim();
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
  s = s.replace(/\/+$/, '');
  const m = /^(https?):\/\/([^/?#]*)(.*)$/i.exec(s);
  if (!m) return s;
  const scheme = m[1].toLowerCase();
  let host = m[2].toLowerCase();
  const def = scheme === 'https' ? '443' : '80';
  if (host.endsWith(`:${def}`)) host = host.slice(0, -(def.length + 1));
  return `${scheme}://${host}${m[3].replace(/\/+$/, '')}`;
}

let unauthorized: ((token: string) => void) | null = null;
/** Called with the token of any request the hub refused with a 401, so a revoked session ends wherever it is noticed. */
export const onUnauthorized = (f: ((token: string) => void) | null) => {
  unauthorized = f;
};

/** For a refusal seen outside `request` (the event stream): the same shared path ends the session. */
export const reportUnauthorized = (token: string) => unauthorized?.(token);

/** An address whose hub must say who it is before it is sent the token again, and that question while it is out. */
let doubt: {base: string; hubId: string; check?: Promise<boolean>} | null = null;
/** After a break or a long time away another hub may have the address. */
export const doubtHub = (base: string, hubId: string) => {
  doubt = {base, hubId};
};
/** The hub there has just said who it is. */
export const trustHub = () => {
  doubt = null;
};

let otherHub: ((base: string, meta: HubMeta) => void) | null = null;
/** Called when a doubted address turns out to be another hub's. */
export const onOtherHub = (f: typeof otherHub) => {
  otherHub = f;
};

/** Whether `url` may get the token: at once, unless its address is doubted. That one is asked first, token-free, and stays doubted without an answer. */
export function mayGetToken(url: string): true | Promise<boolean> {
  const d = doubt;
  if (!d || !`${url}/`.startsWith(`${d.base}/`)) return true;
  return (d.check ??= knock(d.base).then(r => {
    d.check = undefined;
    const same = typeof r !== 'string' && r.hubId === d.hubId;
    if (doubt !== d) return same;
    if (!same && typeof r !== 'string') otherHub?.(d.base, r);
    // While the app is away an answer is good for once: it may be away for hours.
    if (same && AppState.currentState === 'active') doubt = null;
    return same;
  }));
}

async function bodyError(res: Response): Promise<string | null> {
  try {
    const j = await res.json();
    if (j && typeof j.error === 'string' && j.error) return j.error;
  } catch {}
  return null;
}

async function send(url: string, opts: ReqOpts & {range?: string} = {}): Promise<Response> {
  const ours = !opts.token || mayGetToken(url);
  if (ours !== true && !(await ours)) throw new HubError('unreachable', 'unreachable');
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = {Accept: 'application/json', ...opts.headers};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.range) headers.Range = opts.range;
  let body: string | undefined;
  if (opts.body !== undefined) body = JSON.stringify(opts.body);
  else if (method !== 'GET') body = '{}';
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 25000);
  opts.signal?.addEventListener('abort', () => ctl.abort());
  let res: Response;
  try {
    res = await fetch(url, {method, headers, body, signal: ctl.signal});
  } catch {
    clearTimeout(timer);
    throw new HubError('unreachable', 'unreachable');
  }
  clearTimeout(timer);
  if (res.status === 401) {
    if (opts.token) unauthorized?.(opts.token);
    // The body says why (an expired 2FA step reads differently from a wrong password).
    throw new HubError('unauthorized', (await bodyError(res)) ?? 'unauthorized', 401);
  }
  if (res.status < 200 || res.status >= 300) throw new HubError('server', (await bodyError(res)) ?? 'Something went wrong.', res.status);
  return res;
}

export async function request<T>(base: string, path: string, opts?: ReqOpts): Promise<T> {
  const res = await send(`${base}${path}`, opts);
  const text = await res.text();
  return (text ? JSON.parse(text) : {}) as T;
}

/** Raw body text of a full URL (e.g. one from fileUrl), with an optional Range header. Parsers strip a BOM. */
export async function requestText(url: string, opts?: ReqOpts & {range?: string}): Promise<string> {
  return (await send(url, opts)).text();
}

/**
 * Bytes `at` to `at + n` of a full URL, and the whole file's size. XHR, because `fetch` here can only turn a body into
 * bytes by way of a file.
 */
export async function requestBytes(url: string, token: string, at: number, n: number, signal?: AbortSignal): Promise<{bytes: Uint8Array; size: number}> {
  const ours = mayGetToken(url);
  if (ours !== true && !(await ours)) throw new HubError('unreachable', 'unreachable');
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    const lost = () => reject(new HubError('unreachable', 'unreachable'));
    if (signal?.aborted) return lost();
    signal?.addEventListener('abort', () => x.abort());
    x.open('GET', url);
    x.responseType = 'arraybuffer';
    x.timeout = 20000;
    x.setRequestHeader('Authorization', `Bearer ${token}`);
    x.setRequestHeader('Range', `bytes=${at}-${at + n - 1}`);
    x.onerror = x.ontimeout = x.onabort = lost;
    x.onload = () => {
      if (x.status === 401) {
        unauthorized?.(token);
        return reject(new HubError('unauthorized', 'unauthorized', 401));
      }
      const size = Number(/\/(\d+)$/.exec(x.getResponseHeader('Content-Range') ?? '')?.[1]);
      if (x.status !== 206 || !(size > 0)) return reject(new HubError('server', 'Something went wrong.', x.status));
      resolve({bytes: new Uint8Array(x.response as ArrayBuffer), size});
    };
    x.send();
  });
}

export type HubMeta = {name: string; hubId?: string; onboarded: boolean; lanUrl?: string};

/** Who answers at `base`, token-free: our hub's metadata, something else, or nothing. */
export async function knock(base: string, timeoutMs = 4000): Promise<HubMeta | 'notHub' | 'unreachable'> {
  let m: Partial<HubMeta>;
  try {
    m = await request<Partial<HubMeta>>(base, '/api/metadata', {timeoutMs, headers: {'Cache-Control': 'no-cache'}});
  } catch (e) {
    // An error page or a non-JSON reply still means something answered.
    return e instanceof HubError && e.kind === 'unreachable' ? 'unreachable' : 'notHub';
  }
  if (m.name !== 'Chandrabindu Smart Home') return 'notHub';
  return {name: m.name, hubId: m.hubId, onboarded: m.onboarded ?? true, lanUrl: m.lanUrl};
}

export async function probe(base: string, timeoutMs = 4000): Promise<HubMeta | null> {
  const r = await knock(base, timeoutMs);
  return typeof r === 'string' ? null : r;
}

/** `mp4`: an MKV as an MP4, only once `playableAsMp4` has said yes. */
export const fileUrl = (lanBase: string, path: string, mp4 = false) =>
  `${lanBase}/api/drive/file?path=${encodeURIComponent(path)}${mp4 ? '&as=mp4' : ''}`;

/**
 * Whether the hub has this MKV ready as an MP4. The first time takes minutes, so only a ready one is worth
 * waiting for: the hub goes on preparing it after the request is dropped. An older hub answers 404.
 */
export const playableAsMp4 = (lanBase: string, path: string, token: string, signal: AbortSignal): Promise<boolean> =>
  request<{as?: string | null} | null>(lanBase, `/api/drive/playable?path=${encodeURIComponent(path)}`, {token, signal, timeoutMs: 2500})
    .then(r => r?.as === 'mp4');

export const thumbUrl = (lanBase: string, path: string, backdrop = false) =>
  `${lanBase}/api/drive/thumb?path=${encodeURIComponent(path)}${backdrop ? '&size=backdrop' : ''}`;

export function errorText(e: unknown): string {
  if (e instanceof HubError) {
    if (e.kind === 'unreachable') return "That didn't reach the hub. Try again.";
    if (e.kind === 'server') return e.message || 'Something went wrong.';
  }
  return 'Something went wrong.';
}
