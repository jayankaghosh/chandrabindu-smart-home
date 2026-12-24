// Remote keys: D-pad and media keys reach JS through useTVEventHandler, Back through BackHandler.
import {useCallback, useEffect, useRef, useState} from 'react';
import {AppState, BackHandler} from 'react-native';
import {useTVEventHandler} from '@amazon-devices/react-native-kepler';

export type RemoteEvent = {type: string; action: 0 | 1};

/** How many times in a row the same key has come down without coming up: 0 for a fresh press. */
export function createRepeatCounter() {
  let last: string | null = null, count = 0;
  return {
    down(type: string): number {
      count = type === last ? count + 1 : 0;
      last = type;
      return count;
    },
    up() {
      last = null;
    },
  };
}

/** Select held for `holdMs` opens the menu; a shorter press is a click. Tiles call tick from a short interval while held. */
export function createSelectHold(holdMs = 500) {
  let since: number | null = null, opened = false;
  return {
    down(nowMs: number): 'none' {
      if (since === null) { since = nowMs; opened = false; }
      return 'none';
    },
    up(_nowMs: number): 'click' | 'none' {
      const click = since !== null && !opened;
      since = null;
      return click ? 'click' : 'none';
    },
    tick(nowMs: number): 'menu' | 'none' {
      if (since === null || opened || nowMs - since < holdMs) return 'none';
      opened = true;
      return 'menu';
    },
  };
}

/** With no repeat and no release for this long, the release was lost: the remote works again. */
const LOST_MS = 3000;
/** The platform may tell of the same press (a click, Back) a little after the key came up. */
const TAIL_MS = 300;

/** Holds back the whole press that wakes the TV: down, repeats and up. The screensaver arms it while it covers the screen. */
export function createWakeGate() {
  let armed = false, held: string | null = null, until = 0;
  const wake = (type: string, now: number) => {
    armed = false;
    held = type;
    until = now + LOST_MS;
  };
  const blocks = (now: number) => armed || now < until;
  return {
    arm(on: boolean) {
      armed = on;
    },
    /** True when no screen may hear of this key event. */
    key(type: string, up: boolean, now: number): boolean {
      // A fresh press after the release is an ordinary one.
      if (!armed && held === null && !up) until = 0;
      if (!blocks(now)) {
        held = null;
        return false;
      }
      if (armed) wake(type, now);
      if (type === held) {
        until = now + (up ? TAIL_MS : LOST_MS);
        if (up) held = null;
      }
      return true;
    },
    /** As `key`, for Back, which also comes on its own way. */
    back(now: number): boolean {
      if (armed) wake('back', now);
      return blocks(now);
    },
    blocks,
    /** The key that woke the TV is still down. */
    pressed: (now: number) => held !== null && now < until,
  };
}
export const wakeGate = createWakeGate();

let lastUse = Date.now();
const idleWatchers = new Set<() => void>();
/** Someone is there, or something plays: the time to the screensaver starts again. */
export function touchIdle() {
  lastUse = Date.now();
  idleWatchers.forEach(f => f());
}

/** True after `idleMs` with no key and nothing playing. Doesn't run while the app is in the background. */
export function useIdle(idleMs: number): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let away = AppState.currentState !== 'active';
    let timer: ReturnType<typeof setTimeout> | null = null;
    const check = () => {
      const left = lastUse + idleMs - Date.now();
      timer = left > 0 ? setTimeout(check, left) : null;
      setIdle(left <= 0);
    };
    // The timer keeps running through key presses and looks at the last one when it's due.
    const used = () => {
      setIdle(false);
      if (!timer && !away) check();
    };
    const sub = AppState.addEventListener('change', s => {
      away = s !== 'active';
      if (timer) clearTimeout(timer);
      timer = null;
      touchIdle();
    });
    idleWatchers.add(used);
    if (!away) check();
    return () => {
      idleWatchers.delete(used);
      sub.remove();
      if (timer) clearTimeout(timer);
    };
  }, [idleMs]);
  return idle;
}

/** Keeps the screensaver away while `on`. */
export function useKeepAwake(on: boolean) {
  useEffect(() => {
    if (!on) return;
    touchIdle();
    const t = setInterval(touchIdle, 5000);
    return () => clearInterval(t);
  }, [on]);
}

const listeners = new Set<(e: RemoteEvent) => void>();
/** Used once, at the top of the app: the one place keys arrive, so the press that wakes the TV reaches no screen. */
export function useRemoteRoot() {
  useTVEventHandler((e: any) => {
    if (!e?.eventType) return;
    const action = e.eventKeyAction ?? e.eventAction;
    const swallowed = wakeGate.key(e.eventType, action === 1, Date.now());
    touchIdle();
    if (!swallowed && (action === 0 || action === 1)) [...listeners].forEach(f => f({type: e.eventType, action}));
  });
}

/** Every key event (action 0 = down, 1 = up) while `active`. */
export function useRemote(handler: (e: RemoteEvent) => void, active: boolean) {
  const ref = useRef(handler);
  ref.current = handler;
  const activeRef = useRef(active);
  activeRef.current = active;
  useEffect(() => {
    const f = (e: RemoteEvent) => activeRef.current && ref.current(e);
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
}

/** Back while `active`; return true to consume it. The newest listener runs first. */
export function useBack(handler: () => boolean, active: boolean) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => wakeGate.back(Date.now()) || ref.current());
    return () => sub.remove();
  }, [active]);
}

const HOLD_TICK_MS = 50;

/**
 * Select on a focused card: a press on its release, or a hold (the Menu key too) once it has been down for half a second.
 * Without `onHold` it does nothing, and the platform's own press is used.
 */
export function useSelectHold(focused: boolean, onPress?: () => void, onHold?: (opener: 'hold' | 'menu') => void) {
  const hold = useRef(createSelectHold()).current;
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }, []);
  const latest = useRef(onHold);
  latest.current = onHold;
  // A hold that opened a menu never sees its key-up here.
  useEffect(() => {
    if (focused) return;
    stop();
    hold.up(Date.now());
  }, [focused, hold, stop]);
  useEffect(() => stop, [stop]);
  useRemote(e => {
    if (e.type === 'menu' && e.action === 0) latest.current?.('menu');
    if (e.type !== 'select') return;
    if (e.action === 0) {
      hold.down(Date.now());
      timer.current ??= setInterval(() => {
        if (hold.tick(Date.now()) !== 'menu') return;
        stop();
        latest.current?.('hold');
      }, HOLD_TICK_MS);
    } else {
      stop();
      if (hold.up(Date.now()) === 'click') onPress?.();
    }
  }, focused && !!onHold);
}

const ARM_MS = 150;

/** Whether a menu's buttons may be pressed yet: one opened by holding Select must not take the release that follows as a press. */
export function useArmed(opener: 'hold' | 'menu'): {current: boolean} {
  const armed = useRef(opener === 'menu');
  useRemote(e => {
    if (e.type === 'select' && e.action === 1 && !armed.current) setTimeout(() => (armed.current = true), ARM_MS);
  }, true);
  return armed;
}
