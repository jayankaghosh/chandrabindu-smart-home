import {createMuxer, format, initSegment, join} from '../src/drive/mkv/fmp4';
import {createReader, cueBefore, Frame, openFilm, Read} from '../src/drive/mkv/mkv';
import {audio, block, boxes, bytesOf, el, film, group, inside, samples, uint, video, words} from './mkvFixture';

const from = (b: Uint8Array): Read => async (at, n) => b.slice(at, at + n);
const open = (b: Uint8Array) => openFilm(from(b), b.length);
const framesOf = async (cluster: number[], tracks = [video(), audio()]) => {
  const out: Frame[] = [];
  createReader(await open(film({secs: 2, tracks}).bytes), () => true, f => out.push(f)).push(Uint8Array.from(cluster));
  return out;
};
const cluster = (ms: number, ...parts: number[][]) => el(0x1f43b675, el(0xe7, uint(ms)), ...parts);

describe('what is in the film', () => {
  it('reads the length, tracks and keyframes in a few small reads', async () => {
    const {bytes, clusters} = film({secs: 30, tracks: [video(), audio(2, 'Main'), audio(4, 'Commentary')]});
    const read = jest.fn(from(bytes));
    const f = await openFilm(read, bytes.length);
    expect(f.durationMs).toBe(30000);
    expect(f.tracks.map(t => [t.no, t.kind, t.name])).toEqual([[1, 'video', ''], [2, 'audio', 'Main'], [4, 'audio', 'Commentary']]);
    expect(f.cues.map(c => c.ms)).toEqual(clusters);
    expect(read.mock.calls.length).toBeLessThanOrEqual(3);
  });
  it('finds the keyframe before a time', async () => {
    const f = await open(film({secs: 10}).bytes);
    expect(cueBefore(f, 0).ms).toBe(0);
    expect(cueBefore(f, 2001).ms).toBe(1001);
    expect(cueBefore(f, 2002).ms).toBe(2002);
    expect(cueBefore(f, 1e9).ms).toBe(f.cues[f.cues.length - 1].ms);
  });
  it('turns down what it cannot read', async () => {
    await expect(open(new Uint8Array(100))).rejects.toThrow();
    await expect(open(film({secs: 2, tracks: [audio()]}).bytes)).rejects.toThrow('no picture');
    const {bytes} = film({secs: 2});
    await expect(open(bytes.slice(0, bytes.length - 40))).rejects.toThrow();
  });
  it('leaves out a track whose frames are packed or encrypted, and puts back shared first bytes', async () => {
    const packed = (algo: number, ...more: number[][]) => el(0x6d80, el(0x6240, el(0x5034, el(0x4254, [algo]), ...more)));
    expect((await open(film({secs: 2, tracks: [video(), audio(2, '', packed(0))]}).bytes)).tracks).toHaveLength(1);
    const [f] = await framesOf(cluster(0, block(2, 0, [3, 4])), [video(), audio(2, '', packed(3, el(0x4255, [1, 2])))]);
    expect([...f.data]).toEqual([1, 2, 3, 4]);
  });
});

describe('frames', () => {
  it('come out the same however the bytes are cut up', async () => {
    const {bytes, frames} = film({secs: 5});
    const f = await open(bytes);
    const all = (step: number) => {
      const out: string[] = [];
      const r = createReader(f, () => true, x => out.push(`${x.track.no} ${x.ms} ${x.key} ${x.data.join()}`));
      for (let i = f.cues[0].at; i < bytes.length; i += step) r.push(bytes.slice(i, i + step));
      return out;
    };
    const whole = all(1e9);
    expect(whole.filter(x => x[0] === '1')).toHaveLength(frames.length);
    for (const step of [1, 7, 1000]) expect(all(step)).toEqual(whole);
  });
  it('unpacks several frames in one block, all three ways', async () => {
    const want = [[1, 1], [2, 2, 2], [3]];
    const xiph = block(2, 0, [2, 2, 3, ...want.flat()], 0x82);
    const ebml = block(2, 0, [2, 0x82, 0xc0, ...want.flat()], 0x86); // the second size is the first plus one
    for (const b of [xiph, ebml]) {
      const got = await framesOf(cluster(100, b));
      expect(got.map(f => [...f.data])).toEqual(want);
      expect(got.map(f => Math.round(f.ms))).toEqual([100, 121, 143]);
    }
    expect((await framesOf(cluster(0, block(2, 0, [1, 5, 5, 6, 6], 0x84)))).map(f => [...f.data])).toEqual([[5, 5], [6, 6]]);
    await expect(framesOf(cluster(0, block(2, 0, [2, 200, 200, 1], 0x82)))).rejects.toThrow('lace');
  });
  it('knows a keyframe in a group, how long a line lasts, and times before the cluster', async () => {
    const got = await framesOf([...cluster(1000, group(3, 5, [65], 1500), block(2, -20, [1]))], [video(), audio(), words(3)]);
    expect(got.map(f => [f.ms, f.key, f.lastsMs])).toEqual([[1005, true, 1500], [980, true, 0]]);
  });
});

describe('pieces for the player', () => {
  const run = async (bytes: Uint8Array, no: number, startMs = 0) => {
    const f = await open(bytes);
    const t = f.tracks.find(x => x.no === no)!;
    const parts = [initSegment(t, f.durationMs)];
    const until: number[] = [];
    const m = createMuxer(t, p => {
      parts.push(p.data);
      until.push(p.untilMs);
    });
    createReader(f, x => x === t, m.add).push(bytes.slice(cueBefore(f, startMs).at));
    m.flush();
    return {got: samples(join(parts), {ts: 0}), until};
  };
  it('keep every picture, in order, with no gap between them', async () => {
    const {bytes, frames} = film({secs: 20});
    const {got, until} = await run(bytes, 1);
    expect(got.map(s => s.id)).toEqual(frames.map(f => f.id));
    expect(got.map(s => s.key)).toEqual(frames.map(f => f.key));
    got.forEach((s, i) => expect(Math.abs(s.ms - frames[i].ms)).toBeLessThan(0.01));
    got.forEach((s, i) => {
      expect(s.dts).toBeLessThanOrEqual(s.ms);
      if (i) expect(s.dts).toBeGreaterThan(got[i - 1].dts);
    });
    expect(until.length).toBeGreaterThan(20);
  });
  it('start at the keyframe when the film is joined midway', async () => {
    const {bytes, frames} = film({secs: 20});
    const {got} = await run(bytes, 1, 10500);
    expect(got[0].key).toBe(true);
    expect(got[0].id).toBe(frames[240].id);
    expect(got[0].ms).toBeCloseTo(10010, 0);
  });
  it('drop pictures that show before the first keyframe and need frames never read', async () => {
    const f = await open(film({secs: 2}).bytes);
    const parts: Uint8Array[] = [initSegment(f.tracks[0], 2000)];
    const m = createMuxer(f.tracks[0], p => parts.push(p.data));
    const add = (ms: number, key: boolean, id: number) => m.add({ms, key, data: Uint8Array.from(bytesOf(id))});
    add(900, false, 1);
    add(1000, true, 2);
    add(958, false, 3);
    add(1042, false, 4);
    m.flush();
    expect(samples(join(parts), {ts: 0}).map(s => s.id)).toEqual([2, 4]);
  });
  it('never hold a single frame, which makes the TV drop the piece before it', async () => {
    const f = await open(film({secs: 2}).bytes);
    const [v, a] = f.tracks;
    const sizes = (t: typeof v, times: {ms: number; key: boolean}[], pauseAt = -1) => {
      const out: number[] = [];
      const m = createMuxer(t, p => out.push(samples(join([initSegment(t, 9000), p.data]), {ts: 0}).length));
      times.forEach((x, i) => {
        m.add({...x, data: Uint8Array.from(bytesOf(i))});
        if (i === pauseAt) m.flush(true);
      });
      m.flush();
      return out;
    };
    const step = 1001 / 24;
    for (let n = 2; n < 40; n++) {
      for (const keyAt of [0, 1, 14, 15, n - 1]) {
        const got = sizes(v, Array.from({length: n}, (_, i) => ({ms: i * step, key: i === 0 || i === keyAt})));
        expect(got.reduce((x, y) => x + y, 0)).toBe(n);
        expect(Math.min(...got)).toBeGreaterThan(1);
      }
      // Sound is cut wherever a read ends.
      const got = sizes(a, Array.from({length: n}, (_, i) => ({ms: (i * 1024) / 48, key: true})), n - 2);
      expect(got.reduce((x, y) => x + y, 0)).toBe(n);
      expect(Math.min(...got)).toBeGreaterThan(1);
    }
  });
  it('give sound one steady clock, and follow a real jump in it', async () => {
    const {got} = await run(film({secs: 20}).bytes, 2);
    got.forEach((s, i) => i && expect(s.ms).toBeCloseTo(got[i - 1].ends, 4));
    const f = await open(film({secs: 2}).bytes);
    const parts: Uint8Array[] = [initSegment(f.tracks[1], 2000)];
    const m = createMuxer(f.tracks[1], p => parts.push(p.data));
    for (const ms of [0, 21, 500]) m.add({ms, key: true, data: Uint8Array.from(bytesOf(1))});
    m.flush();
    expect(samples(join(parts), {ts: 0}).map(s => Math.round(s.ms))).toEqual([0, 21, 500]);
  });
  it('name the formats', async () => {
    const of = async (v: number[]) => format((await open(film({secs: 1, tracks: [v]}).bytes)).tracks[0]).mime;
    expect(await of(video())).toBe('video/mp4; codecs="avc1.64001F"');
    const hvcc = [1, 0x22, 0x20, 0, 0, 0, 0x90, 0, 0, 0, 0, 0, 153, ...new Array(10).fill(0)];
    expect(await of(video([], 41708333, 'V_MPEGH/ISO/HEVC', hvcc))).toBe('video/mp4; codecs="hvc1.2.4.H153.90"');
    expect(await of(video([], 41708333, 'V_AV1', [0x81, 0x08, 0x4c, 0]))).toBe('video/mp4; codecs="av01.0.08M.10"');
    const f = await open(film({secs: 1, tracks: [video(), audio()]}).bytes);
    expect(format(f.tracks[1]).mime).toBe('audio/mp4; codecs="mp4a.40.2"');
    const ac3 = await open(film({secs: 1, tracks: [video(), audio(2, '', [], 'A_AC3')]}).bytes);
    expect(() => format(ac3.tracks[1])).toThrow('A_AC3');
  });
  it('are handed over in buffers of exactly their size', async () => {
    const f = await open(film({secs: 1}).bytes);
    const b = initSegment(f.tracks[0], 1000);
    expect(b.buffer.byteLength).toBe(b.length);
    expect(boxes(b).map(x => x.type)).toEqual(['ftyp', 'moov']);
    expect(inside(b, 'moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd')).toBeTruthy();
  });
});
