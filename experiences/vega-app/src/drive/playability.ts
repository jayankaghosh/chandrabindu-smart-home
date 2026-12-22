// What this TV can't play. The player sends no error for these (4K HEVC and AC3 just stall at ~0.56 s),
// so the name warns before opening and a watchdog catches a stall after.

const AUDIO: [RegExp, string][] = [
  [/e-?ac-?3|ddp|dd\+/, 'Dolby Digital Plus sound'],
  [/\bac-?3\b|dd5|dd2|\bdd\b/, 'Dolby Digital (AC3) sound'],
  [/truehd|atmos/, 'TrueHD sound'],
  [/dts/, 'DTS sound'],
];

/** Why a file probably won't play, from the usual release-name tokens: 4K first, then one audio reason. */
export function formatRisk(name: string): string[] {
  const n = name.toLowerCase();
  const out = /(^|[^a-z0-9])(2160p|4k|uhd)([^a-z0-9]|$)/.test(n) ? ['4K video'] : [];
  const audio = AUDIO.find(([re]) => re.test(n));
  return audio ? [...out, audio[1]] : out;
}

/**
 * Fires once when nothing has moved for `timeoutMs`, until playback has got `minAdvanceSec` past `start`'s position.
 * Start it from where the film is, not from where a jump should land: a jump can be refused.
 */
export function createStallWatchdog(timeoutMs = 10000, minAdvanceSec = 1) {
  let armed = false, startPos = 0, last = 0, movedAt = 0;
  return {
    start(posSec: number, nowMs: number) {
      armed = true;
      startPos = last = posSec;
      movedAt = nowMs;
    },
    stop() {
      armed = false;
    },
    tick(posSec: number, nowMs: number): boolean {
      if (!armed) return false;
      if (posSec > last) movedAt = nowMs;
      last = posSec;
      if (posSec >= startPos + minAdvanceSec) armed = false;
      else if (nowMs - movedAt >= timeoutMs) {
        armed = false;
        return true;
      }
      return false;
    },
  };
}

/**
 * Whether the position read from the player is worth saving. In MKV files the player refuses jumps without saying so,
 * so a place counts only after a second of film has played on from it. After a refused resume the film runs from the
 * start: the saved place (`resumeSec`) then stays until the film passes it, or a jump that did work replaces it.
 * Being near the target proves nothing (it may be close by): the film must also have left where it was before the jump.
 */
export function createPlaceGuard(resumeSec: number) {
  let keep = resumeSec, want: number | null = null, from: number | null = null, ok = false;
  let last = 0, lastAt: number | null = null, before = 0, beforeAt: number | null = null, left = false;
  /** Whether `sec` can't be reached by playing on from `prev`. */
  const leapt = (prev: number, prevAt: number | null, sec: number, nowMs: number) =>
    sec < prev - 1 || sec > prev + (nowMs - (prevAt ?? nowMs)) / 1000 + 1;
  return {
    /** A jump was asked for: nothing counts until the film plays on, wherever that is. */
    jump(targetSec: number) {
      want = targetSec;
      before = last;
      beforeAt = lastAt;
      from = null;
      ok = false;
    },
    /** True when the position leapt since the last tick, so a jump landed. */
    tick(posSec: number, nowMs: number): boolean {
      if (!Number.isFinite(posSec)) return false;
      // The first reading may already be past a resume.
      const landed = leapt(last, lastAt, posSec, nowMs);
      last = posSec;
      lastAt = nowMs;
      if (landed || from === null) {
        from = posSec;
        left = leapt(before, beforeAt, posSec, nowMs);
        ok = false;
      } else if (posSec >= from + 1) {
        if (want !== null && left && Math.abs(from - want) < 3) keep = 0;
        if (posSec >= keep) ok = true;
        if (left) want = null;
      }
      return landed;
    },
    /** The last jump didn't happen: the film plays on (or still stands at its end) where it was. Ask before `tick`. */
    refused: (atEnd: boolean) =>
      want !== null && from !== null && !left && Math.abs(from - want) >= 3 && (atEnd || last >= from + 1),
    /** The film ended: its last place counts if that is where it is. */
    ended(posSec: number, durSec: number) {
      if (durSec > 0 && posSec >= durSec - 1) ok = true;
    },
    trusted: () => ok,
  };
}
