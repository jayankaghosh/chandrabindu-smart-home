// Hold Left/Right to scan: the film pauses and a marker runs along the bar, faster the longer the key is held.
// Nothing jumps until the marker is accepted. Works whether a held key repeats "down" or sends it once: only the
// first down and the up count, and `tick` measures the hold in between.

export type Gear = 2 | 3 | 4;
export type Film = {posMs: number; durMs: number; playing: boolean};
export type ScanView = {fromMs: number; markerMs: number; /** null once released */ gear: Gear | null; dir: 1 | -1};

export const TAP_MS = 10000;
export const SCAN_TICK_MS = 50;
const HOLD_MS = 500;
// The marker stops short of the end, so accepting it never ends the film.
const END_GAP_MS = 3000;
// A late timer must not make the marker leap.
const MAX_TICK_MS = 200;

// The gear is the label. Its speed is the film's length / `cross` a second, but at least `min` seconds a second.
const GEARS: {gear: Gear; afterMs: number; cross: number; min: number}[] = [
  {gear: 4, afterMs: 5000, cross: 25, min: 16},
  {gear: 3, afterMs: 2000, cross: 50, min: 8},
  {gear: 2, afterMs: 0, cross: 120, min: 4},
];

export const scanGear = (scanningMs: number): Gear => GEARS.find(g => scanningMs >= g.afterMs)!.gear;

/** Film seconds the marker covers in a second. */
export function scanRate(gear: Gear, durMs: number): number {
  const g = GEARS.find(x => x.gear === gear)!;
  return Math.max(durMs / 1000 / g.cross, g.min);
}

export function createScan() {
  let scan: {fromMs: number; markerMs: number; durMs: number; wasPlaying: boolean; dir: 1 | -1} | null = null;
  // `since`: when the marker began to run. `spent`: the scan ended with the key still down.
  let held: {key: string; dir: 1 | -1; downAt: number; since: number | null; lastAt: number; spent: boolean} | null = null;

  const move = (deltaMs: number) => {
    if (!scan) return;
    scan.markerMs = Math.max(Math.min(scan.markerMs + deltaMs, scan.durMs - END_GAP_MS), 0);
  };

  return {
    down(key: string, dir: 1 | -1, nowMs: number) {
      if (held?.key === key) return;
      held = {key, dir, downAt: nowMs, since: null, lastAt: nowMs, spent: false};
    },
    /** 'tap' asks for a jump; while scanning a tap moves the marker instead. */
    up(key: string): 'tap' | 'none' {
      if (held?.key !== key) return 'none';
      const {dir, since, spent} = held;
      held = null;
      if (since !== null || spent) return 'none';
      if (!scan) return 'tap';
      scan.dir = dir;
      move(dir * TAP_MS);
      return 'none';
    },
    /** Call every SCAN_TICK_MS while a key is held. True when scan mode begins: pause the film then. */
    tick(nowMs: number, film: () => Film): boolean {
      if (!held || held.spent) return false;
      if (held.since === null) {
        if (nowMs - held.downAt < HOLD_MS) return false;
        held.since = held.lastAt = nowMs;
        if (scan) {
          scan.dir = held.dir;
          return false;
        }
        const {posMs, durMs, playing} = film();
        // No known end to stop at (still loading, say): this hold does nothing.
        if (durMs <= 0) {
          held.spent = true;
          return false;
        }
        scan = {fromMs: posMs, markerMs: posMs, durMs, wasPlaying: playing, dir: held.dir};
        return true;
      }
      const dt = Math.min(nowMs - held.lastAt, MAX_TICK_MS);
      held.lastAt = nowMs;
      if (scan) move(held.dir * dt * scanRate(scanGear(nowMs - held.since), scan.durMs));
      return false;
    },
    active: () => scan !== null,
    holding: () => held !== null,
    view(): ScanView | null {
      if (!scan) return null;
      const running = held && held.since !== null;
      return {fromMs: scan.fromMs, markerMs: Math.round(scan.markerMs), gear: running ? scanGear(held!.lastAt - held!.since!) : null, dir: scan.dir};
    },
    /** Leaves scan mode, accepted or not; null when it wasn't on. A key still down is ignored until released. */
    end(): {markerMs: number; wasPlaying: boolean} | null {
      if (!scan) return null;
      const out = {markerMs: Math.round(scan.markerMs), wasPlaying: scan.wasPlaying};
      scan = null;
      if (held) held.spent = true;
      return out;
    },
    /** Forgets everything, the held key included: its release may never come. */
    reset() {
      scan = held = null;
    },
  };
}
