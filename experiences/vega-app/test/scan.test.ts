import {createScan, scanGear, scanRate} from '../src/drive/scan';

const HOUR = 3600000;
const film = (posMs = 600000, durMs = 2 * HOUR, playing = true) => () => ({posMs, durMs, playing});
/** Ticks every 50 ms over (from, to]; how many times scan mode began. */
const run = (s: ReturnType<typeof createScan>, from: number, to: number, f = film()) => {
  let began = 0;
  for (let t = from + 50; t <= to; t += 50) if (s.tick(t, f)) began++;
  return began;
};

describe('gears', () => {
  it('starts at 2x and steps up the longer it is held', () => {
    expect([0, 1999, 2000, 4999, 5000, 60000].map(scanGear)).toEqual([2, 2, 3, 3, 4, 4]);
  });
  it('scales with the film, but never crawls on a short clip', () => {
    expect(scanRate(4, 2 * HOUR)).toBe(288);
    expect(scanRate(2, 2 * HOUR)).toBe(60);
    expect([2, 3, 4].map(g => scanRate(g as any, 60000))).toEqual([4, 8, 16]);
    expect(scanRate(2, 0)).toBe(4);
  });
  it('crosses a two-hour film in well under a minute', () => {
    const s = createScan();
    s.down('right', 1, 0);
    run(s, 0, 30000, film(0));
    expect(s.view()!.markerMs).toBe(2 * HOUR - 3000);
  });
});

describe('tap or hold', () => {
  it('a short press is a tap, on release', () => {
    const s = createScan();
    s.down('right', 1, 0);
    expect(run(s, 0, 450)).toBe(0);
    expect(s.up('right')).toBe('tap');
    expect(s.view()).toBeNull();
  });
  it('a hold begins once, whether the key repeats or not', () => {
    for (const repeats of [false, true]) {
      const s = createScan();
      s.down('right', 1, 0);
      let began = 0;
      for (let t = 50; t <= 2500; t += 50) {
        if (repeats) s.down('right', 1, t);
        if (s.tick(t, film())) began++;
      }
      expect(began).toBe(1);
      // 39 ticks at 60 s a second, then one at 144.
      expect(s.view()).toEqual({fromMs: 600000, markerMs: 724200, gear: 3, dir: 1});
      expect(s.up('right')).toBe('none');
    }
  });
  it('the other direction takes over a key whose release never came', () => {
    const s = createScan();
    s.down('right', 1, 0);
    s.down('left', -1, 100);
    expect(s.up('right')).toBe('none');
    expect(s.up('left')).toBe('tap');
  });
});

describe('in scan mode', () => {
  const scanning = (f = film()) => {
    const s = createScan();
    s.down('right', 1, 0);
    run(s, 0, 1500, f);
    s.up('right');
    return s;
  };
  it('release leaves the marker where it is', () => {
    const s = scanning();
    run(s, 1500, 5000);
    expect(s.view()).toEqual({fromMs: 600000, markerMs: 660000, gear: null, dir: 1});
    expect(s.holding()).toBe(false);
  });
  it('a tap moves the marker 10 s and never asks for a jump', () => {
    const s = scanning();
    s.down('left', -1, 2000);
    expect(s.up('left')).toBe('none');
    expect(s.view()!.markerMs).toBe(650000);
  });
  it('a second hold runs on from the marker, from 2x again, without beginning anew', () => {
    const s = scanning();
    s.down('left', -1, 2000);
    expect(run(s, 2000, 3500, film(1, 1))).toBe(0);
    expect(s.view()).toEqual({fromMs: 600000, markerMs: 600000, gear: 2, dir: -1});
  });
  it('stays between the start and just before the end', () => {
    const s = createScan();
    s.down('left', -1, 0);
    run(s, 0, 5000, film(5000, 60000));
    expect(s.view()!.markerMs).toBe(0);
    s.up('left');
    s.down('right', 1, 6000);
    run(s, 6000, 30000);
    expect(s.view()!.markerMs).toBe(57000);
  });
  it('a clip of 3 s or less keeps the marker at the start', () => {
    for (const dur of [2500, 3000]) {
      const s = createScan();
      s.down('right', 1, 0);
      run(s, 0, 5000, film(1000, dur));
      s.up('right');
      s.down('right', 1, 6000);
      s.up('right');
      expect(s.view()!.markerMs).toBe(0);
    }
  });
  it('a hold with an unknown duration neither scans nor jumps', () => {
    const s = createScan();
    s.down('right', 1, 0);
    expect(run(s, 0, 5000, film(1000, 0))).toBe(0);
    expect(s.active()).toBe(false);
    expect(s.up('right')).toBe('none');
  });
  it('a stalled app does not make the marker leap', () => {
    const s = createScan();
    s.down('right', 1, 0);
    run(s, 0, 500);
    s.tick(60000, film());
    expect(s.view()!.markerMs).toBeLessThan(680000);
  });
  it('ends once, saying where to go and whether the film was playing', () => {
    const s = scanning();
    expect(s.end()).toEqual({markerMs: 660000, wasPlaying: true});
    expect(s.end()).toBeNull();
    expect(scanning(film(600000, 2 * HOUR, false)).end()!.wasPlaying).toBe(false);
  });
  it('a key still down when it ends does nothing more until released', () => {
    const s = createScan();
    s.down('right', 1, 0);
    run(s, 0, 1000);
    s.end();
    s.down('right', 1, 1050);
    expect(run(s, 1050, 3000)).toBe(0);
    expect(s.up('right')).toBe('none');
    s.down('right', 1, 4000);
    expect(s.up('right')).toBe('tap');
  });
  it('reset forgets the key as well', () => {
    const s = createScan();
    s.down('right', 1, 0);
    run(s, 0, 1000);
    s.reset();
    expect([s.active(), s.holding(), s.up('right')]).toEqual([false, false, 'none']);
  });
});
