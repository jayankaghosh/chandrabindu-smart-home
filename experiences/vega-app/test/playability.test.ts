import {createPlaceGuard, createStallWatchdog, formatRisk} from '../src/drive/playability';

describe('formatRisk', () => {
  it('names what this TV often cannot play', () => {
    expect(formatRisk('Kingdom.of.Heaven.2005.2160p.HEVC.mkv')).toEqual(['4K video']);
    expect(formatRisk('Triangle.of.Sadness.2022.1080p.AC3.mkv')).toEqual(['Dolby Digital (AC3) sound']);
    expect(formatRisk('Film.2160p.DDP5.1.mkv')).toEqual(['4K video', 'Dolby Digital Plus sound']);
    expect(formatRisk('Black.Swan.2010.1080p.x264.AAC.mp4')).toEqual([]);
    expect(formatRisk('Odd.mkv')).toEqual([]);
  });
});

/** Feeds a position every 500 ms from `t0`; true if the watchdog ever fired. */
const run = (w: ReturnType<typeof createStallWatchdog>, t0: number, positions: number[]) =>
  positions.map((p, i) => w.tick(p, t0 + (i + 1) * 500)).some(Boolean);
const still = (pos: number, seconds: number) => Array(seconds * 2).fill(pos);

describe('createStallWatchdog', () => {
  it('fires once when playback stops within the first second', () => {
    const w = createStallWatchdog();
    w.start(0, 0);
    expect(run(w, 0, still(0.56, 10))).toBe(false);
    expect(w.tick(0.56, 10500)).toBe(true);
    expect(w.tick(0.56, 11000)).toBe(false);
  });

  it('stays quiet once playback moves on', () => {
    const w = createStallWatchdog();
    w.start(0, 0);
    expect(w.tick(1.2, 3000)).toBe(false);
    expect(w.tick(1.2, 20000)).toBe(false);
  });

  it('counts from the last movement, so a slow start that still moves is not a stall', () => {
    const w = createStallWatchdog();
    w.start(1800, 0);
    expect(run(w, 0, [...still(1800, 9), 1800.3, ...still(1800.3, 9), 1800.6])).toBe(false);
  });

  it('fires when nothing moves at all', () => {
    const w = createStallWatchdog();
    w.start(1800, 0);
    expect(run(w, 0, still(1800, 10))).toBe(true);
  });

  it('does nothing when stopped', () => {
    const w = createStallWatchdog();
    w.start(0, 0);
    w.stop();
    expect(w.tick(0, 60000)).toBe(false);
  });
});

describe('createPlaceGuard', () => {
  /** Feeds positions every 500 ms; the positions at which a landing was reported. */
  const feed = (g: ReturnType<typeof createPlaceGuard>, positions: number[], t0 = 0) =>
    positions.filter((p, i) => g.tick(p, t0 + (i + 1) * 500));
  const play = (from: number, seconds: number) => Array.from({length: seconds * 2 + 1}, (_, i) => from + i / 2);

  it('trusts a place once playback has moved a second on', () => {
    const g = createPlaceGuard(0);
    feed(g, [0, 0.5]);
    expect(g.trusted()).toBe(false);
    feed(g, [1], 1000);
    expect(g.trusted()).toBe(true);
  });

  it('reports the landing of a resume, and trusts it after a second there', () => {
    const g = createPlaceGuard(1800);
    expect(feed(g, [0, 0, 1800, 1800.5])).toEqual([1800]);
    expect(g.trusted()).toBe(false);
    feed(g, [1801], 2000);
    expect(g.trusted()).toBe(true);
  });

  it('keeps the saved place after a refused resume until the film passes it', () => {
    const g = createPlaceGuard(1800);
    feed(g, play(0, 1799));
    expect(g.trusted()).toBe(false);
    feed(g, play(1799.5, 1), 1799500);
    expect(g.trusted()).toBe(true);
  });

  it('a refused jump is no landing, and the place counts again after a second of film', () => {
    const g = createPlaceGuard(0);
    feed(g, play(0, 60));
    g.jump(3600);
    expect(g.trusted()).toBe(false);
    expect(feed(g, play(60.5, 1), 60500)).toEqual([]);
    expect(g.trusted()).toBe(true);
  });

  it('a refused jump after a refused resume still keeps the saved place', () => {
    const g = createPlaceGuard(1800);
    feed(g, play(0, 20));
    g.jump(30);
    feed(g, play(20.5, 100), 20500);
    expect(g.trusted()).toBe(false);
  });

  it('a refused jump close by after a refused resume keeps the saved place, even if the target is read back once', () => {
    for (const echo of [[], [0]]) {
      const g = createPlaceGuard(1800);
      feed(g, play(0, 2));
      g.jump(0);
      feed(g, [...echo, ...play(2.5 + echo.length / 2, 100)], 2500);
      expect(g.trusted()).toBe(false);
    }
  });

  it('tells a refused jump from one that worked', () => {
    const ask = (after: number[], atEnd = false) => {
      const g = createPlaceGuard(0);
      feed(g, play(0, 60));
      g.jump(70);
      expect(g.refused(atEnd)).toBe(false);
      feed(g, after, 60500);
      return g.refused(atEnd);
    };
    expect(ask(play(60.5, 1))).toBe(true);
    expect(ask([70, ...play(61, 1)])).toBe(true);
    expect(ask([60, 60, 60])).toBe(false);
    expect(ask([60, 60], true)).toBe(true);
    expect(ask(play(70, 5))).toBe(false);
    expect(ask([60, 60, ...play(70, 5)])).toBe(false);
  });

  it('a jump that worked is over: a later hop in the position is not a refusal of it', () => {
    const g = createPlaceGuard(0);
    feed(g, play(0, 60));
    g.jump(30);
    feed(g, play(30, 5), 60500);
    feed(g, play(60, 2), 66000);
    expect(g.refused(false)).toBe(false);
  });

  it('a jump back that worked replaces the resumed place, even right after resuming', () => {
    const g = createPlaceGuard(1800);
    feed(g, [0, 1800]);
    g.jump(1200);
    expect(feed(g, play(1200, 1), 1000)).toEqual([1200]);
    expect(g.trusted()).toBe(true);
  });

  it('a target that is read back once and then dropped is never trusted', () => {
    const g = createPlaceGuard(0);
    feed(g, play(0, 60));
    g.jump(3600);
    expect(feed(g, [3600, 61], 60500)).toEqual([3600, 61]);
    expect(g.trusted()).toBe(false);
  });

  it('a film that stops at the end is trusted there only when it really is the end', () => {
    const g = createPlaceGuard(0);
    feed(g, play(0, 60));
    g.jump(7200);
    g.ended(60, 7200);
    expect(g.trusted()).toBe(false);
    g.ended(7200, 7200);
    expect(g.trusted()).toBe(true);
  });
});
