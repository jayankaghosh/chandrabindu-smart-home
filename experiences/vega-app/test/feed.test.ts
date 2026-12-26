import {lineOf, openFeed} from '../src/drive/mkv/feed';
import {ascii, audio, film, Sample, samples, video, words} from './mkvFixture';

type Range = [number, number];

/** What the TV's player does with the pieces: takes them one at a time and knows which stretch it has. */
class FakeBuffer {
  updating = false;
  frames = new Map<number, Sample>();
  clock = {ts: 0};
  on: Record<string, () => void> = {};
  removed: Range[] = [];
  full = false;
  addEventListener(n: string, f: () => void) {
    this.on[n] = f;
  }
  private busy() {
    if (this.updating) throw new Error('InvalidState');
    this.updating = true;
    Promise.resolve().then(() => {
      this.updating = false;
      this.on.updateend?.();
    });
  }
  appendBuffer(b: Uint8Array) {
    if (this.full) throw Object.assign(new Error('full'), {name: 'QuotaExceededError'});
    this.busy();
    for (const s of samples(b, this.clock)) this.frames.set(Math.round(s.ms * 10), s);
  }
  remove(a: number, b: number) {
    this.busy();
    this.removed.push([a, b]);
    for (const [k, s] of this.frames) if (s.ms >= a * 1000 && s.ms < b * 1000) this.frames.delete(k);
  }
  abort() {
    this.updating = false;
  }
  get ranges(): Range[] {
    const out: Range[] = [];
    for (const s of [...this.frames.values()].sort((a, b) => a.ms - b.ms)) {
      const last = out[out.length - 1];
      if (last && s.ms / 1000 - last[1] < 0.06) last[1] = s.ms / 1000 + 0.03;
      else out.push([s.ms / 1000, s.ms / 1000 + 0.03]);
    }
    return out;
  }
  get buffered() {
    const r = this.ranges;
    return {length: r.length, start: (i: number) => r[i][0], end: (i: number) => r[i][1]};
  }
}
let source: FakeSource;
class FakeSource {
  static no: RegExp = /never/;
  static isTypeSupported = (m: string) => !FakeSource.no.test(m);
  readyState = 'closed';
  duration = NaN;
  buffers: FakeBuffer[] = [];
  open: () => void = () => {};
  constructor() {
    source = this;
  }
  addEventListener(_: string, f: () => void) {
    this.open = f;
  }
  addSourceBuffer() {
    const b = new FakeBuffer();
    this.buffers.push(b);
    return b;
  }
  endOfStream = jest.fn(() => {
    this.readyState = 'ended';
  });
}
const player = () => ({
  currentTime: 0,
  set srcObject(s: FakeSource) {
    s.readyState = 'open';
    s.open();
  },
});

/** Lets reads and appends settle; `ms` of the feed's own clock passes. */
const settle = async (ms = 2000) => {
  for (let i = 0; i < ms; i += 200) {
    jest.advanceTimersByTime(200);
    for (let k = 0; k < 30; k++) await Promise.resolve();
  }
};
const start = async (opts: Parameters<typeof film>[0] = {}, at = 0) => {
  const f = film({secs: 120, ...opts});
  const get = jest.fn(async (a: number, n: number, _signal?: AbortSignal) => ({bytes: f.bytes.slice(a, a + n), size: f.bytes.length}));
  const feed = await openFeed(get, FakeSource as any);
  const p = player();
  const failed = jest.fn();
  feed.attach(p as any, at, failed);
  await settle();
  return {...f, get, feed, p, failed};
};
const covers = (b: FakeBuffer, sec: number) => b.ranges.some(([a, z]) => a <= sec && z >= sec + 0.5);

beforeEach(() => {
  jest.useFakeTimers();
  FakeSource.no = /never/;
});
afterEach(() => jest.useRealTimers());

it('fills the player from the start, and says how long the film is', async () => {
  const {feed, failed} = await start();
  expect(source.duration).toBe(120);
  for (const b of source.buffers) expect(covers(b, 5)).toBe(true);
  expect(feed.readyMs()).toBeGreaterThan(25000);
  expect(failed).not.toHaveBeenCalled();
});

it('jumps ahead of everything read so far, and back, to exactly there', async () => {
  const {feed, p, failed} = await start();
  // The fixture is tiny, so clear what one read brought in to make the jump a real one.
  for (const sec of [100, 7.5]) {
    source.buffers.forEach(b => b.frames.clear());
    feed.seek(sec * 1000);
    expect(p.currentTime).toBe(sec);
    await settle();
    for (const b of source.buffers) expect(covers(b, sec)).toBe(true);
  }
  expect(failed).not.toHaveBeenCalled();
});

it('jumps within what it has without reading or emptying anything', async () => {
  const {feed, p, get} = await start();
  const reads = get.mock.calls.length;
  feed.seek(12000);
  expect(p.currentTime).toBe(12);
  expect(get.mock.calls.length).toBe(reads);
  expect(source.buffers.every(b => !b.removed.length)).toBe(true);
});

it('reads again for a place just before what it has, which the player would wait at for ever', async () => {
  const {feed} = await start({secs: 600});
  source.buffers.forEach(b => [...b.frames].forEach(([k, s]) => s.ms < 10000 && b.frames.delete(k)));
  feed.seek(9800);
  await settle();
  for (const b of source.buffers) expect(b.ranges.some(([from, to]) => from <= 9.8 && to > 10)).toBe(true);
});

it('starts where it was left', async () => {
  const {p} = await start({}, 60000);
  expect(p.currentTime).toBe(60);
  for (const b of source.buffers) expect(covers(b, 60)).toBe(true);
});

it('changes the sound where the film is, and leaves the picture going from there', async () => {
  const {feed, p} = await start({tracks: [video(), audio(2, 'Main'), audio(4, 'Commentary')], sounds: [2, 4]});
  p.currentTime = 20;
  feed.setAudio(feed.audios[1]);
  await settle();
  expect(p.currentTime).toBe(20);
  expect(feed.audio()?.name).toBe('Commentary');
  const heard = [...source.buffers[1].frames.values()].filter(s => s.ms > 20000);
  expect(heard.length).toBeGreaterThan(10);
  expect(heard.every(s => s.id >= 4e6)).toBe(true);
});

it('lets go of what was watched long ago', async () => {
  const {p} = await start({secs: 600}); // long enough not to be in with one read
  p.currentTime = 25;
  await settle();
  expect(source.buffers[0].removed).toEqual([]);
  p.currentTime = 50;
  await settle();
  expect(source.buffers[0].removed).toEqual([[0, 30]]);
  expect(covers(source.buffers[0], 50)).toBe(true);
});

it('ends the film once, when all of it is in', async () => {
  const {p} = await start({secs: 20});
  await settle();
  expect(source.endOfStream).toHaveBeenCalledTimes(1);
  p.currentTime = 19;
  await settle();
  expect(source.endOfStream).toHaveBeenCalledTimes(1);
});

it('waits out a full player and a short break in the network', async () => {
  const f = film({secs: 20});
  let down = false;
  const get = async (a: number, n: number) => {
    if (down) throw Object.assign(new Error('gone'), {kind: 'unreachable'});
    return {bytes: f.bytes.slice(a, a + n), size: f.bytes.length};
  };
  const feed = await openFeed(get, FakeSource as any);
  const failed = jest.fn();
  down = true;
  feed.attach(player() as any, 0, failed);
  source.buffers.forEach(b => (b.full = true));
  await settle(5000);
  down = false;
  await settle(5000);
  expect(source.buffers[0].frames.size).toBe(0);
  source.buffers.forEach(b => (b.full = false));
  await settle(3000);
  expect(covers(source.buffers[0], 5)).toBe(true);
  expect(failed).not.toHaveBeenCalled();
});

it('gives up on a long break, once, and straight away on a refusal', async () => {
  for (const [kind, ms] of [['unreachable', 40000], ['unauthorized', 400]] as const) {
    const f = film({secs: 20});
    let down = false;
    const feed = await openFeed(async (a, n) => {
      if (down) throw Object.assign(new Error(kind), {kind});
      return {bytes: f.bytes.slice(a, a + n), size: f.bytes.length};
    }, FakeSource as any);
    down = true;
    const failed = jest.fn();
    feed.attach(player() as any, 0, failed);
    await settle(ms);
    expect(failed).toHaveBeenCalledTimes(1);
  }
});

it('stops reading when closed', async () => {
  const {feed, get, p, failed} = await start();
  feed.close();
  const reads = get.mock.calls.length;
  p.currentTime = 100;
  await settle();
  expect(get.mock.calls.length).toBe(reads);
  expect(failed).not.toHaveBeenCalled();
});

it('leaves a film to the plain player when this TV lacks its picture or all its sound', async () => {
  const f = film({secs: 2});
  const get = async (a: number, n: number) => ({bytes: f.bytes.slice(a, a + n), size: f.bytes.length});
  FakeSource.no = /avc1/;
  await expect(openFeed(get, FakeSource as any)).rejects.toThrow('picture');
  FakeSource.no = /mp4a/;
  await expect(openFeed(get, FakeSource as any)).rejects.toThrow('sound');
});

it('collects the lines inside the film as they go by', async () => {
  const ass = (s: string) => ascii(`1,0,Default,,0,0,0,,${s}`);
  const {feed} = await start({secs: 20, tracks: [video(), audio(), words(3)], lines: [{at: 5000, data: ass('{\\i1}Hello,{\\i0} there\\Nyou'), lasts: 2000}, {at: 2000, data: ass('First'), lasts: 1000}]});
  expect(feed.cues(feed.texts[0])).toEqual([
    {start: 2, end: 3, text: 'First'},
    {start: 5, end: 7, text: 'Hello, there\nyou'},
  ]);
});

it('takes plain lines as they are, without their markup', () => {
  const f = {track: {codec: 'S_TEXT/UTF8'}, data: Uint8Array.from([...ascii('<i>Caf'), 0xc3, 0xa9, ...ascii('</i>, one\r\ntwo')])} as any;
  expect(lineOf(f)).toBe('Café, one\ntwo');
});
