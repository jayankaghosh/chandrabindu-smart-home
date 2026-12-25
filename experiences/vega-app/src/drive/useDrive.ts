// The whole house drive for the Drive screen, loaded once per Drive session from lanBase. Port of TvDrive.kt's loading.
import {useCallback, useEffect, useState} from 'react';
import {errorText, fileUrl, HubError, request, requestText} from '../api/hub';
import {AI_SEARCH, allParts, Found, isPersonal, Library, LIBRARY_FILE, LIBRARY_MAX_BYTES, NO_TASTE, parseLibrary, Taste, withFound} from './library';
import {DriveEntry, DriveKind, isSubtitleFile} from './titles';

/** What this TV can open. */
const KINDS = ['video', 'audio', 'image', 'text'] as const;
/** How many the hub gives at a time. */
const PART = 1000;
export const LAN_WAIT_MS = 4000;
export const LAN_ONLY = 'Only available on the home Wi-Fi';
/** What the hub asks its AI can take a while. */
const ASK_MS = 60000;

export type DriveError = {kind: 'lanOnly' | 'notConnected' | 'other'; message: string};
type Loaded = {library: Library; audio: DriveEntry[]; image: DriveEntry[]; text: DriveEntry[]};
export type Drive = Loaded & {status: 'waiting' | 'loading' | 'ready' | 'error'; error?: DriveError; retry(): void; /** Asks the hub's AI what fits; `library` then finds it too. */ askAi(q: string): Promise<Found>};

export function driveError(e: unknown): DriveError {
  if (e instanceof HubError && e.status === 403 && e.message === 'lanOnly') return {kind: 'lanOnly', message: LAN_ONLY};
  if (e instanceof HubError && e.status === 503) return {kind: 'notConnected', message: "The drive isn't connected"};
  return {kind: 'other', message: errorText(e)};
}

/** Waiting for the LAN address: lists already loaded stay, whatever lanBase does; without them, give up after LAN_WAIT_MS. */
export function lanGate(lanBase: string | null, loaded: boolean, waitedOut: boolean): 'go' | 'waiting' | 'lanOnly' {
  if (loaded || lanBase) return 'go';
  return waitedOut ? 'lanOnly' : 'waiting';
}

export type Opened = {entry: DriveEntry; row: DriveEntry[]; lanBase: string};

/** What a player opens with: the LAN address of this moment, kept for the whole playback. Null off the home Wi-Fi. */
export function openWith(entry: DriveEntry, row: DriveEntry[], lanBase: string | null): Opened | null {
  return lanBase ? {entry, row, lanBase} : null;
}

const list = (lanBase: string, token: string, kind: DriveKind) =>
  allParts(offset => request(lanBase, `/api/drive/search?scope=shared&own=1&q=&kind=${kind}&limit=${PART}&offset=${offset}`, {token}));

export async function loadDrive(lanBase: string, token: string): Promise<Loaded> {
  const [text, ...lists] = await Promise.all([
    // Without the library the films still show, by their file names.
    requestText(fileUrl(lanBase, LIBRARY_FILE), {token, range: `bytes=0-${LIBRARY_MAX_BYTES - 1}`}).catch(() => null),
    ...KINDS.map(k => list(lanBase, token, k)),
  ]);
  const [video, audio, image, texts] = lists;
  return {
    library: parseLibrary(text, video),
    audio,
    image: image.filter(isPersonal),
    text: texts.filter(e => isPersonal(e) && !isSubtitleFile(e.name)),
  };
}

const EMPTY: Loaded = {library: {videos: [], plain: [], others: [], series: []}, audio: [], image: [], text: []};

export function useDrive(lanBase: string | null, token: string, refreshLan: () => void): Drive {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<DriveError>();
  const [attempt, setAttempt] = useState(0);
  const [waitedOut, setWaitedOut] = useState(false);

  useEffect(() => {
    setWaitedOut(false);
    const t = setTimeout(() => setWaitedOut(true), LAN_WAIT_MS);
    return () => clearTimeout(t);
  }, [attempt]);

  // Loaded once: a Wi-Fi re-check that blanks the address for a moment doesn't reload the rows.
  useEffect(() => {
    if (!lanBase || data) return;
    let live = true;
    setError(undefined);
    loadDrive(lanBase, token).then(
      d => live && setData(d),
      e => live && setError(driveError(e)),
    );
    return () => {
      live = false;
    };
  }, [lanBase, token, attempt, data]);

  const retry = useCallback(() => {
    refreshLan();
    setAttempt(a => a + 1);
  }, [refreshLan]);

  const askAi = useCallback(
    async (q: string) => {
      if (!lanBase) throw new HubError('server', LAN_ONLY);
      const found = await request<Found>(lanBase, AI_SEARCH, {token, method: 'POST', body: {q}, timeoutMs: ASK_MS});
      setData(d => d && {...d, library: withFound(d.library, found)});
      return found;
    },
    [lanBase, token],
  );

  const gate = lanGate(lanBase, !!data, waitedOut);
  const base = {...(data ?? EMPTY), retry, askAi};
  if (data) return {...base, status: 'ready'};
  if (gate === 'waiting') return {...base, status: 'waiting'};
  if (gate === 'lanOnly') return {...base, status: 'error', error: {kind: 'lanOnly', message: LAN_ONLY}};
  return error ? {...base, status: 'error', error} : {...base, status: 'loading'};
}

const TASTE = '/api/drive/taste';

/** Likes, dislikes and what the hub suggests from them. An older hub, or one that can't be reached, suggests nothing. */
export function useTaste(lanBase: string | null, token: string) {
  const [taste, setTaste] = useState<Taste>(NO_TASTE);
  useEffect(() => {
    if (!lanBase) return;
    let live = true;
    const read = (wait: boolean): Promise<void> =>
      request<Taste & {due?: boolean}>(lanBase, wait ? `${TASTE}?wait=1` : TASTE, {token, timeoutMs: ASK_MS}).then(t => {
        if (!live) return;
        // Only the titles to look for are new in the second answer; a rating given meanwhile stays.
        setTaste(now => (wait ? {...now, wanted: t.wanted} : {...NO_TASTE, ...t}));
        if (t.due && !wait) return read(true);
      });
    read(false).catch(() => {});
    return () => {
      live = false;
    };
  }, [lanBase, token]);
  /** 1 likes it, -1 dislikes it, 0 takes that back. */
  const rate = useCallback(
    async (id: string, rating: number) => {
      if (!lanBase) throw new HubError('server', LAN_ONLY);
      setTaste(await request<Taste>(lanBase, TASTE, {token, method: 'PUT', body: {id, rating}}));
    },
    [lanBase, token],
  );
  return {taste, rate};
}
