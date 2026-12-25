// The house as the hub sees it, kept live. Port of HomeRepository.kt's loading, live events, polling and actions.
import {useCallback, useEffect, useRef, useState} from 'react';
import {AppState} from 'react-native';
import {doubtHub, HubError, errorText, mayGetToken, reportUnauthorized, request} from '../api/hub';
import {openEvents} from '../api/sse';
import {Session} from '../api/types';
import type {Room} from '../shared';
import {useToast} from '../ui/Toast';
import {setTimeFormat} from './timeFormat';
import {houseBlocked, lanDevice, roomLocked} from './controls';

export type DeviceStatus = {reachable?: boolean | null; values: Record<string, unknown>};
export type Favourite = {deviceId: string; code: string};
export type Routine = {id: string; name: string; actions: number};
export type Schedule = {id: string; deviceId: string; code: string; value: unknown; runAt: number; createdBy: string};

const POLL_MS = 20000;
const FIRST_POLL_MS = 3000;
const SCHEDULE_MS = 15000;
const BLOCKED_MS = 15000;
const BACKGROUND_GRACE_MS = 15000;
const RETRY_STEPS = [5000, 10000, 20000, 30000];
const NO_STREAM_RETRY_MS = 60000;
const REREAD_MS = 700;
const RESULT_MS = 3000;

const asArray = (v: unknown): any[] => (Array.isArray(v) ? v : []);

/** `{status:[{code,value}]}` (a read) or `{code:value}` (a snapshot) -> code -> value. */
export function statusValues(o: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (Array.isArray(o)) {
    for (const e of o) if (e && typeof e.code === 'string') out[e.code] = e.value;
  } else if (o && typeof o === 'object') Object.assign(out, o);
  return out;
}

export function routineSummary(r: {ok?: number; failed?: number; ignoredLocked?: number}): string {
  const bits = [`${r.ok ?? 0} done`];
  if (r.failed) bits.push(`${r.failed} failed`);
  if (r.ignoredLocked) bits.push(`${r.ignoredLocked} locked`);
  return bits.join(' · ');
}

export function allOffSummary(r: {ok?: number; failed?: number}): string {
  const ok = r.ok ?? 0;
  return r.failed ? `All off: ${ok} switched, ${r.failed} failed` : `Turned off ${ok} switch${ok === 1 ? '' : 'es'}`;
}

export function useHouse(session: Session) {
  const {address, token, hubId} = session;
  const toast = useToast();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [houseName, setHouseName] = useState('Home');
  const [statusByDevice, setStatus] = useState<Record<string, DeviceStatus>>({});
  const [live, setLive] = useState(false);
  const [appLocked, setAppLocked] = useState(false);
  const [lockReason, setLockReason] = useState<string>();
  const [setupIncomplete, setSetupIncomplete] = useState(false);
  const [isAdmin, setIsAdmin] = useState(session.role === 'admin');
  const [favourites, setFavourites] = useState<Favourite[]>([]);
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [visible, setVisible] = useState(true);
  const [loaded, setLoaded] = useState(false);
  // Kept here, not in a view, so leaving the view while a routine runs doesn't offer it again.
  const [runningRoutines, setRunning] = useState<Record<string, boolean>>({});
  /** Each routine's result, for 3 s after it ends. */
  const [routineResults, setResults] = useState<Record<string, string>>({});

  // Read inside timers and async callbacks, where state would be stale. `epoch` drops answers for an older session.
  const epoch = useRef(0);
  const roomsRef = useRef<Room[]>([]);
  const liveRef = useRef(false);
  const favRef = useRef<Favourite[]>([]);
  const statusRef = useRef<Record<string, DeviceStatus>>({});
  const runningRef = useRef(new Set<string>());
  // Counts lock changes seen outside reload: a slower /api/rooms asked before one must not undo it.
  const lockRun = useRef(0);
  roomsRef.current = rooms;
  liveRef.current = live;
  favRef.current = favourites;
  statusRef.current = statusByDevice;

  const call = useCallback(
    <T,>(path: string, method?: string, body?: unknown, timeoutMs?: number) => request<T>(address, path, {method, body, token, timeoutMs}),
    [address, token],
  );

  const patchStatus = useCallback((id: string, f: (s: DeviceStatus) => DeviceStatus) => {
    setStatus(all => ({...all, [id]: f(all[id] ?? {values: {}})}));
  }, []);

  const loadSchedules = useCallback(async () => {
    const run = epoch.current;
    try {
      const r = await call<{schedules?: Schedule[]}>('/api/schedules');
      if (run === epoch.current) setSchedules(asArray(r.schedules).filter(s => s && s.id).sort((a, b) => a.runAt - b.runAt));
    } catch {
      // A failed read keeps the last list.
    }
  }, [call]);

  /** True when the house loaded (or the answer is stale); false means try again. */
  const reload = useCallback(async (): Promise<boolean> => {
    const run = epoch.current;
    const lockAsked = lockRun.current;
    try {
      const [r, f, rt] = await Promise.all([
        call<any>('/api/rooms'),
        call<any>('/api/favourites').catch(() => null),
        call<any>('/api/routines').catch(() => null),
      ]);
      if (run !== epoch.current) return true;
      // The mains plug is the power-cut sensor, never a control in a room (Power.withoutMains on Android).
      setRooms(asArray(r.rooms).map((room: Room) => ({...room, devices: asArray(room.devices).filter(d => !d.mains)})));
      setTimeFormat(r.timeFormat);
      if (typeof r.houseName === 'string' && r.houseName.trim()) setHouseName(r.houseName);
      if (lockAsked === lockRun.current) {
        setAppLocked(!!r.locked);
        setLockReason(typeof r.lockInfo?.reason === 'string' && r.lockInfo.reason ? r.lockInfo.reason : undefined);
      }
      setSetupIncomplete(r.superProtected?.configured === false);
      if (r.me?.role) setIsAdmin(r.me.role === 'admin');
      if (f) setFavourites(asArray(f.favourites).filter(x => x && x.deviceId && x.code));
      if (rt) setRoutines(asArray(rt.routines).filter(x => x && x.id).map(x => ({id: x.id, name: x.name ?? x.id, actions: asArray(x.actions).length})));
      setLoaded(true);
      loadSchedules();
      return true;
    } catch {
      // 401 already ended the session in hub.ts; anything else keeps the last picture until the next reload.
      return false;
    }
  }, [call, loadSchedules]);

  /** Direct reads, a few at a time: without the gateway each one is a LAN round trip on the hub. True when all answered. */
  const readStatuses = useCallback(
    async (ids: string[], fresh = false): Promise<boolean> => {
      const run = epoch.current;
      let all = true;
      for (let i = 0; i < ids.length; i += 4) {
        const chunk = ids.slice(i, i + 4);
        const results = await Promise.all(
          chunk.map(id =>
            call<{status?: unknown}>(`/api/devices/${id}/status${fresh ? '?fresh=1' : ''}`, undefined, undefined, 20000).then(
              r => ({id, values: statusValues(r.status)}),
              (e: unknown) => ({id, error: e}),
            ),
          ),
        );
        if (run !== epoch.current) return false;
        if (results.some(r => 'error' in r)) all = false;
        setStatus(prev => {
          const next = {...prev};
          for (const r of results) {
            if ('values' in r) next[r.id] = {reachable: true, values: r.values};
            else if (!(r.error instanceof HubError && r.error.status === 423)) next[r.id] = {...(next[r.id] ?? {values: {}}), reachable: false};
          }
          return next;
        });
      }
      return all;
    },
    [call],
  );

  const refreshDevice = useCallback((id: string, fresh = false) => readStatuses([id], fresh), [readStatuses]);

  // First load, and again for a new session.
  useEffect(() => {
    epoch.current++;
    setLive(false);
    setLoaded(false);
    setStatus({});
    let retry: ReturnType<typeof setTimeout> | null = null;
    let tries = 0;
    const first = async () => {
      if (!(await reload()) && !gone) retry = setTimeout(first, RETRY_STEPS[Math.min(tries++, RETRY_STEPS.length - 1)]);
    };
    let gone = false;
    first();
    const gen = epoch;
    return () => {
      gone = true;
      if (retry) clearTimeout(retry);
      gen.current++;
    };
  }, [reload]);

  // Background: stop 15 s after leaving, pick up again (with a fresh load) on return.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let hidden = false;
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        if (timer) clearTimeout(timer);
        timer = null;
        if (hidden) {
          hidden = false;
          setVisible(true);
          reload();
        }
      } else if (!timer && !hidden) {
        // At once: the TV may stop our timers while we are away, and run them all before it says we are back.
        doubtHub(address, hubId);
        timer = setTimeout(() => {
          timer = null;
          hidden = true;
          setVisible(false);
        }, BACKGROUND_GRACE_MS);
      }
    });
    return () => {
      sub.remove();
      if (timer) clearTimeout(timer);
    };
  }, [reload, address, hubId]);

  // The live stream: one at a time, closed on unmount or in the background, reopened with backoff after a break.
  useEffect(() => {
    if (!visible || !loaded) return;
    let close: (() => void) | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let tries = 0;
    let done = false;
    let broken = false;
    /** The stream is gone: ask for it again later. */
    const lost = (retryMs: number) => {
      close = null;
      broken = true;
      setLive(false);
      retry = setTimeout(start, retryMs);
    };
    const backoff = () => lost(RETRY_STEPS[Math.min(tries++, RETRY_STEPS.length - 1)]);
    const start = async () => {
      const ours = mayGetToken(address);
      const lostHub = ours !== true && !(await ours);
      if (done) return;
      if (lostHub) return backoff();
      close = openEvents(address, token, {
        onEvent: (name, data) => {
          let o: any;
          try {
            o = JSON.parse(data);
          } catch {
            o = {};
          }
          if (name === 'snapshot') {
            tries = 0;
            setStatus(all => {
              const next = {...all};
              for (const d of asArray(o.devices)) {
                if (!d || typeof d.id !== 'string') continue;
                next[d.id] = {reachable: !!d.connected, values: d.status ? statusValues(d.status) : next[d.id]?.values ?? {}};
              }
              return next;
            });
            setLive(true);
            // A lock, a new room or a routine may have come while there was no stream.
            if (broken) reload();
            broken = false;
          } else if (name === 'change' && o.deviceId && o.code) {
            patchStatus(o.deviceId, s => ({reachable: true, values: {...s.values, [o.code]: o.value}}));
          } else if (name === 'state' && o.deviceId) {
            patchStatus(o.deviceId, s => ({...s, reachable: !!o.connected}));
          } else if (name === 'lock') {
            lockRun.current++;
            setAppLocked(true);
            setLockReason(typeof o.reason === 'string' && o.reason ? o.reason : undefined);
          } else if (name === 'unlock') {
            lockRun.current++;
            setAppLocked(false);
            setLockReason(undefined);
          }
        },
        // No gateway, or one that is only restarting: polling fills in.
        onNoStream: () => lost(NO_STREAM_RETRY_MS),
        onUnauthorized: () => {
          close = null;
          reportUnauthorized(token);
        },
        onClosed: () => {
          doubtHub(address, hubId);
          backoff();
        },
      });
    };
    start();
    return () => {
      done = true;
      if (retry) clearTimeout(retry);
      close?.();
      setLive(false);
    };
  }, [address, token, hubId, visible, loaded, patchStatus, reload]);

  // No live stream: read every device ourselves, every 20 s (the first read after a short wait for the stream).
  useEffect(() => {
    if (!visible || !loaded || live) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async (delay: number) => {
      timer = setTimeout(async () => {
        if (liveRef.current) return;
        const ids = roomsRef.current.filter(r => !roomLocked(r)).flatMap(r => r.devices.filter(lanDevice).map(d => d.id));
        await readStatuses(ids);
        if (!stop) tick(POLL_MS);
      }, delay);
    };
    tick(FIRST_POLL_MS);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [visible, loaded, live, readStatuses]);

  // Pending schedules change under us (they run), so look again every 15 s.
  useEffect(() => {
    if (!visible || !loaded) return;
    const t = setInterval(loadSchedules, SCHEDULE_MS);
    return () => clearInterval(t);
  }, [visible, loaded, loadSchedules]);

  // Neither the end of the setup gate nor an unlock missed by a broken stream is announced, so ask until it clears.
  const blocked = houseBlocked({appLocked, setupIncomplete});
  useEffect(() => {
    if (!visible || !blocked) return;
    const t = setInterval(reload, BLOCKED_MS);
    return () => clearInterval(t);
  }, [visible, blocked, reload]);

  const fail = useCallback((e: unknown) => toast(errorText(e)), [toast]);

  /** True once the hub accepted it; a refusal puts the old value back. */
  const send = useCallback(
    async (deviceId: string, code: string, value: unknown): Promise<boolean> => {
      const previous = statusRef.current[deviceId]?.values[code];
      const had = statusRef.current[deviceId]?.values && code in statusRef.current[deviceId].values;
      patchStatus(deviceId, s => ({...s, values: {...s.values, [code]: value}}));
      try {
        await call(`/api/devices/${deviceId}/commands`, 'POST', {commands: [{code, value}]});
      } catch (e) {
        patchStatus(deviceId, s => {
          const values = {...s.values};
          if (had) values[code] = previous;
          else delete values[code];
          return {...s, values};
        });
        fail(e);
        return false;
      }
      if (!liveRef.current) {
        await new Promise<void>(r => setTimeout(() => r(), REREAD_MS));
        await refreshDevice(deviceId);
      }
      return true;
    },
    [call, patchStatus, fail, refreshDevice],
  );

  const toggleFavourite = useCallback(
    async (deviceId: string, code: string) => {
      const before = favRef.current;
      const make = !before.some(f => f.deviceId === deviceId && f.code === code);
      setFavourites(make ? [...before, {deviceId, code}] : before.filter(f => !(f.deviceId === deviceId && f.code === code)));
      try {
        await call('/api/favourites', 'POST', {deviceId, code, favourite: make});
      } catch (e) {
        setFavourites(before);
        fail(e);
      }
    },
    [call, fail],
  );

  /** Runs it once at a time. Its result reads "3 done · 1 failed · 2 locked", or "Failed". */
  const runRoutine = useCallback(
    async (id: string) => {
      if (runningRef.current.has(id)) return;
      runningRef.current.add(id);
      setRunning(r => ({...r, [id]: true}));
      let text = 'Failed';
      try {
        const r = await call<any>(`/api/routines/${id}/run`, 'POST', undefined, 180000);
        if (!liveRef.current) readStatuses(roomsRef.current.flatMap(x => (roomLocked(x) ? [] : x.devices.filter(lanDevice).map(d => d.id))));
        text = routineSummary(r);
      } catch (e) {
        fail(e);
      }
      runningRef.current.delete(id);
      setRunning(r => ({...r, [id]: false}));
      setResults(r => ({...r, [id]: text}));
      setTimeout(
        () =>
          setResults(r => {
            if (r[id] !== text) return r;
            const next = {...r};
            delete next[id];
            return next;
          }),
        RESULT_MS,
      );
    },
    [call, fail, readStatuses],
  );

  /** The hub's message when the room stays locked, or null once it is open. */
  const unlockRoom = useCallback(
    async (id: string, password: string): Promise<string | null> => {
      try {
        await call(`/api/rooms/${id}/unlock`, 'POST', {password});
      } catch (e) {
        return e instanceof HubError && e.kind === 'server' ? e.message : "Couldn't unlock the room.";
      }
      await reload();
      // A live snapshot taken while the room was locked has none of its values.
      const room = roomsRef.current.find(r => r.id === id);
      if (room) readStatuses(room.devices.filter(lanDevice).map(d => d.id));
      return null;
    },
    [call, reload, readStatuses],
  );

  const allOff = useCallback(async () => {
    try {
      const r = await call<any>('/api/master', 'POST', {on: false}, 180000);
      toast(allOffSummary(r));
      if (!liveRef.current) readStatuses(roomsRef.current.flatMap(x => (roomLocked(x) ? [] : x.devices.filter(lanDevice).map(d => d.id))));
    } catch (e) {
      fail(e);
    }
  }, [call, toast, fail, readStatuses]);

  const unlockApp = useCallback(async () => {
    try {
      await call('/api/lock', 'PUT', {locked: false});
      lockRun.current++;
      setAppLocked(false);
      setLockReason(undefined);
      reload();
    } catch (e) {
      fail(e);
    }
  }, [call, fail, reload]);

  const schedule = useCallback(
    async (deviceId: string, code: string, value: unknown, delayMin: number): Promise<boolean> => {
      let ok = true;
      try {
        await call('/api/schedules', 'POST', {deviceId, code, value, delayMin});
      } catch (e) {
        ok = false;
        fail(e);
      }
      await loadSchedules();
      return ok;
    },
    [call, fail, loadSchedules],
  );

  const cancelSchedule = useCallback(
    async (id: string) => {
      try {
        await call(`/api/schedules/${id}`, 'DELETE');
      } catch (e) {
        fail(e);
      }
      // Also after a refusal: the schedule may have just run.
      await loadSchedules();
    },
    [call, fail, loadSchedules],
  );

  return {
    rooms,
    houseName,
    statusByDevice,
    live,
    appLocked,
    lockReason,
    setupIncomplete,
    isAdmin,
    favourites,
    routines,
    runningRoutines,
    routineResults,
    schedules,
    reload,
    send,
    refreshDevice,
    toggleFavourite,
    runRoutine,
    unlockRoom,
    allOff,
    unlockApp,
    schedule,
    cancelSchedule,
  };
}
