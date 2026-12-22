/**
 * Shows an MKV as an MP4 without touching it: a generated `ftyp` + `moov` + `mdat` header whose sample
 * offsets point at the frames inside the MKV bytes that follow it. H.264/HEVC and AAC frames are stored
 * the same way in both containers. Every size read from the file is checked before it is used.
 */
import type { FileHandle } from "node:fs/promises";

const MB = 1 << 20;
const WINDOW = 512 * 1024;
const MAX_HEAD = 20 * MB; // players refuse a moov over 25 MB
const MAX_SAMPLES = MAX_HEAD / 8; // each sample costs at least a size and an offset
const MAX_ELEMENTS = 20_000_000;
const MAX_META = 4 * MB;
const TICKS = 90_000; // timescale for uneven tracks

/** Not a film this can show. */
class Unsupported extends Error {}
const no = (why: string): never => { throw new Unsupported(why); };

type Element = { id: number; body: number; size: number; next: number };

/** Reads the element header at `b[i]`, which sits at file offset `at`. An unknown size gives `size` -1. */
function element(b: Buffer, i: number, at: number): Element {
  const n = Math.clz32(b[i] ?? 0) - 23;
  const m = Math.clz32(b[i + n] ?? 0) - 23;
  if (n > 4 || m > 8 || i + n + m > b.length) no("bad element");
  let size = b[i + n] & (0xff >> m);
  let ones = size === 0xff >> m;
  for (let k = 1; k < m; k++) {
    size = size * 256 + b[i + n + k];
    ones &&= b[i + n + k] === 0xff;
  }
  const body = at + n + m;
  if (ones) size = -1;
  else if (!Number.isSafeInteger(body + size)) no("bad size");
  return { id: b.readUIntBE(i, n), body, size, next: body + size };
}

function* children(b: Buffer): Generator<[number, Buffer]> {
  for (let i = 0; i < b.length; ) {
    const e = element(b, i, i);
    if (e.size < 0 || e.next > b.length) no("bad element");
    yield [e.id, b.subarray(e.body, e.next)];
    i = e.next;
  }
}
/** Children by id; the first of each. */
function fields(b: Buffer | undefined): Map<number, Buffer> {
  const out = new Map<number, Buffer>();
  if (b) for (const [id, d] of children(b)) if (!out.has(id)) out.set(id, d);
  return out;
}
function uint(b: Buffer | undefined, fallback = 0): number {
  if (!b) return fallback;
  if (b.length > 8) no("bad number");
  let v = 0;
  for (const x of b) v = v * 256 + x;
  return v;
}
const float = (b: Buffer | undefined, fallback = 0): number =>
  !b ? fallback : b.length === 8 ? b.readDoubleBE() : b.length === 4 ? b.readFloatBE() : no("bad number");

class Track {
  video: boolean;
  codec: string;
  priv: Buffer;
  /** The type-specific settings (Video or Audio). */
  sub: Map<number, Buffer>;
  rate: number;
  nominalNs: number;
  frameNs: number;
  n = 0;
  time = new Float64Array(4096); // in MKV ticks
  at = new Float64Array(4096);
  size = new Uint32Array(4096);
  key = new Uint8Array(4096);

  constructor(video: boolean, codec: string, k: Map<number, Buffer>) {
    this.video = video;
    this.codec = codec;
    this.priv = k.get(0x63a2) ?? Buffer.alloc(0);
    this.sub = fields(k.get(video ? 0xe0 : 0xe1));
    this.rate = float(this.sub.get(0xb5), 8000);
    this.nominalNs = uint(k.get(0x23e383));
    if (video ? this.priv.length < 7 : this.priv.length < 2 || this.priv.length > 64) no("no codec data");
    if (!video && !(this.rate >= 1 && this.rate <= 192_000)) no("bad sample rate");
    this.frameNs = this.nominalNs || (video ? 0 : 1024e9 / this.rate);
  }

  add(time: number, at: number, size: number, key: boolean) {
    if (size <= 0 || size > 0xffffffff) no("bad frame");
    if (this.n >= MAX_SAMPLES) no("too many frames");
    if (this.n === this.size.length) {
      const grow = <T extends Float64Array | Uint32Array | Uint8Array>(a: T): T => {
        const b = new (a.constructor as new (n: number) => T)(a.length * 2);
        b.set(a);
        return b;
      };
      this.time = grow(this.time);
      this.at = grow(this.at);
      this.size = grow(this.size);
      this.key = grow(this.key);
    }
    this.time[this.n] = time;
    this.at[this.n] = at;
    this.size[this.n] = size;
    this.key[this.n++] = key ? 1 : 0;
  }
}

/**
 * The first video track, and the audio a player starts with: the first one marked default, else the first.
 * The TV has no audio choice, so another language's AAC track is never put in its place.
 */
function pickTracks(b: Buffer): Map<number, Track> {
  const tracks: Map<number, Buffer>[] = [];
  for (const [id, d] of children(b)) if (id === 0xae && tracks.push(fields(d)) > 200) no("too many tracks");
  const audios = tracks.filter((k) => uint(k.get(0x83)) === 2);
  const audio = audios.find((k) => !k.has(0x88) || uint(k.get(0x88))) ?? audios[0];
  const video = tracks.find((k) => uint(k.get(0x83)) === 1) ?? no("no track to play");
  const out = new Map<number, Track>();
  for (const k of audio ? [video, audio] : [video]) {
    const codec = (k.get(0x86) ?? Buffer.alloc(0)).toString("latin1").replace(/\0+$/, "");
    if (k === audio ? codec !== "A_AAC" : codec !== "V_MPEGH/ISO/HEVC" && codec !== "V_MPEG4/ISO/AVC") no("codec");
    // Compressed or encrypted frames, or a Dolby Vision layer an MP4 would need described.
    if (k.has(0x6d80) || k.has(0x41e4)) no("encoded track");
    out.set(uint(k.get(0xd7)), new Track(k === video, codec, k));
  }
  return out;
}

/** Adds the frames of one block; `h` holds its first bytes, enough for the lace sizes. */
function addBlock(tracks: Map<number, Track>, h: Buffer, at: number, size: number, clusterTime: number, scale: number, key?: boolean) {
  const n = Math.clz32(h[0] ?? 0) - 23;
  if (n > 4 || h.length < n + 3) no("bad block");
  const t = tracks.get(h.readUIntBE(0, n) - 2 ** (7 * n));
  if (!t) return;
  const time = clusterTime + h.readInt16BE(n);
  const flags = h[n + 2];
  const k = key ?? !!(flags & 0x80);
  let p = n + 3;
  if (!(flags & 6)) return t.add(time, at + p, size - p, k);
  // Several frames in one block: all sizes but the last come first.
  if (!t.frameNs) no("laced without a frame time");
  const byte = () => (p < h.length ? h[p++] : no("bad lace"));
  const count = byte() + 1;
  const sizes: number[] = [];
  let sum = 0;
  if ((flags & 6) === 4) {
    const z = (size - p) / count;
    if (!Number.isInteger(z)) no("bad lace");
    for (let i = 0; i < count; i++) sizes.push(z);
  } else {
    for (let i = 1; i < count; i++) {
      let z = 0;
      if ((flags & 6) === 2) {
        let c: number;
        do { c = byte(); z += c; } while (c === 255);
      } else {
        const first = byte();
        const l = Math.clz32(first) - 23;
        if (l > 6) no("bad lace");
        z = first & (0xff >> l);
        for (let j = 1; j < l; j++) z = z * 256 + byte();
        if (i > 1) z += sizes[i - 2] - (2 ** (7 * l - 1) - 1);
      }
      if (z <= 0) no("bad lace");
      sizes.push(z);
      sum += z;
    }
    sizes.push(size - p - sum);
  }
  for (let i = 0; i < count; i++) {
    t.add(time + (i * t.frameNs) / scale, at + p, sizes[i], k);
    p += sizes[i];
  }
}

/** Reads every block's position and time. */
async function scan(fh: FileHandle, size: number): Promise<{ tracks: Track[]; scale: number }> {
  const win = Buffer.allocUnsafe(WINDOW);
  let winAt = 0, winLen = 0, seen = 0;
  // `n` bytes at a file offset (fewer at the end of the file). Null when the window must move: awaiting only then keeps this fast.
  const peek = (at: number, n: number) => {
    const end = Math.min(at + n, size);
    return at >= winAt && end <= winAt + winLen ? win.subarray(at - winAt, end - winAt) : null;
  };
  const load = async (at: number, n: number) => {
    winLen = 0;
    const { bytesRead } = await fh.read(win, 0, WINDOW, at);
    winAt = at;
    winLen = bytesRead;
    return peek(at, n) ?? no("cut short");
  };
  const at = async (pos: number, end: number): Promise<Element> => {
    if (++seen > MAX_ELEMENTS) no("too many elements");
    const e = element(peek(pos, 12) ?? (await load(pos, 12)), 0, pos);
    if (e.size >= 0 && e.next > end) no("cut short");
    return e;
  };
  const read = async (e: Element) => {
    if (e.size > MAX_META) no("too big");
    const b = Buffer.alloc(e.size);
    if ((await fh.read(b, 0, e.size, e.body)).bytesRead < e.size) no("cut short");
    return b;
  };
  const known = (e: Element) => (e.size < 0 ? no("unknown size") : e);

  const top = known(await at(0, size));
  if (top.id !== 0x1a45dfa3) no("not an MKV");
  const head = fields(await read(top));
  if (uint(head.get(0x42f2), 4) > 4 || uint(head.get(0x42f3), 8) > 8) no("wide sizes");
  const seg = await at(top.next, size);
  if (seg.id !== 0x18538067) no("no segment");
  const segEnd = seg.size < 0 ? size : seg.next;

  let scale = 1e6;
  let tracks: Map<number, Track> | null = null;
  const block = async (e: Element, time: number, key?: boolean) => {
    let h = peek(e.body, Math.min(e.size, 12)) ?? (await load(e.body, Math.min(e.size, 12)));
    const flags = h[Math.clz32(h[0] ?? 0) - 21] ?? 0;
    if (flags & 6) {
      const n = Math.min(e.size, WINDOW);
      h = peek(e.body, n) ?? (await load(e.body, n));
    }
    addBlock(tracks!, h, e.body, e.size, time, scale, key);
  };

  for (let pos = seg.body; pos < segEnd; ) {
    const e = known(await at(pos, segEnd));
    if (e.id === 0x1549a966 && !tracks) {
      scale = uint(fields(await read(e)).get(0x2ad7b1), 1e6);
      if (scale < 1 || scale > 1e9) no("bad time scale");
    } else if (e.id === 0x1654ae6b && !tracks) {
      tracks = pickTracks(await read(e));
    } else if (e.id === 0x1549a966) {
      no("info after tracks");
    } else if (e.id === 0x1f43b675) {
      if (!tracks) no("no tracks yet");
      let time = 0;
      for (let p = e.body; p < e.next; ) {
        const c = known(await at(p, e.next));
        if (c.id === 0xe7) time = uint(peek(c.body, Math.min(c.size, 9)) ?? (await load(c.body, Math.min(c.size, 9))));
        else if (c.id === 0xa3) await block(c, time);
        else if (c.id === 0xaf) no("encrypted");
        else if (c.id === 0xa0) {
          let b: Element | null = null;
          let key = true;
          for (let q = c.body; q < c.next; ) {
            const g = known(await at(q, c.next));
            if (g.id === 0xa1) b = g;
            if (g.id === 0xfb) key = false;
            q = g.next;
          }
          if (b) await block(b, time, key);
        }
        p = c.next;
      }
    }
    pos = e.next;
  }
  return { tracks: [...(tracks?.values() ?? [])].filter((t) => t.n), scale };
}

// MP4 boxes are lists of buffers, joined once at the end.
const u8 = (...a: number[]) => Buffer.from(a);
const u16 = (...a: number[]) => { const b = Buffer.alloc(a.length * 2); a.forEach((v, i) => b.writeUInt16BE(v, i * 2)); return b; };
const u32 = (...a: number[]) => { const b = Buffer.alloc(a.length * 4); a.forEach((v, i) => b.writeUInt32BE(v, i * 4)); return b; };
const lengthOf = (p: Buffer[]) => p.reduce((s, b) => s + b.length, 0);
const box = (type: string, ...parts: (Buffer | Buffer[])[]): Buffer[] => {
  const d = parts.flat();
  return [u32(lengthOf(d) + 8), Buffer.from(type), ...d];
};
const full = (type: string, flags: number, ...parts: (Buffer | Buffer[])[]) => box(type, u32(flags), ...parts);
const MATRIX = u32(65536, 0, 0, 0, 65536, 0, 0, 0, 0x40000000);

/** A table of (how many in a row, value) for `n` values, with its entry count. */
function runs(n: number, value: (i: number) => number): Buffer {
  let count = 0;
  for (let i = 0, last = -1; i < n; i++) { const v = value(i); if (v !== last) { count++; last = v; } }
  if (count * 8 > MAX_HEAD) no("header too big");
  const b = Buffer.allocUnsafe(4 + count * 8);
  b.writeUInt32BE(count);
  let p = -4;
  for (let i = 0, last = -1, len = 0; i < n; i++) {
    const v = value(i);
    if (v !== last) { p += 8; b.writeUInt32BE(v, p + 4); last = v; len = 0; }
    b.writeUInt32BE(++len, p);
  }
  return b;
}

/** Decode times and shown times of a track in its MP4 timescale. */
function timing(t: Track, scale: number) {
  const sorted = t.time.slice(0, t.n).sort();
  const first = sorted[0];
  // Evenly spaced frames keep the tables small and exact: every stamp within 2 ticks of `num/den` seconds a frame.
  const even = (num: number, den: number) => {
    const step = (num * 1e9) / den;
    if (step <= 4 * scale) return null; // too coarse to tell frames apart
    for (let i = 0; i < t.n; i++) if (Math.abs((sorted[i] - first) * scale - i * step) > 2 * scale) return null;
    return { num, den };
  };
  let c: { num: number; den: number } | null = null;
  if (t.video) {
    const fps = t.nominalNs ? Math.round(1.001e9 / t.nominalNs) : 0;
    if (fps) c = even(1, fps) ?? even(1001, fps * 1000);
  } else if (Number.isInteger(t.rate)) c = even(1024, t.rate) ?? even(2048, t.rate);
  const ts = c ? c.den : TICKS;
  const ticks = (v: number) =>
    c ? Math.round(((v - first) * scale * c.den) / (c.num * 1e9)) * c.num : Math.round(((v - first) * scale * TICKS) / 1e9);
  const dts = c ? (i: number) => i * c.num : (i: number) => ticks(sorted[i]);
  // Audio plays in file order; only video frames are stored out of order.
  const pts = t.video ? (i: number) => ticks(t.time[i]) : dts;
  // A frame can't be shown before it is decoded, so all are shown `shift` later and the edit list takes it back.
  let shift = 0;
  for (let i = 0; i < t.n; i++) shift = Math.max(shift, dts(i) - pts(i));
  const last = t.n > 1 ? dts(t.n - 1) - dts(t.n - 2) : c?.num ?? 1;
  return {
    ts, shift, total: dts(t.n - 1) + last,
    startMs: Math.round((first * scale) / 1e6),
    stts: runs(t.n, (i) => (i < t.n - 1 ? dts(i + 1) - dts(i) : last)),
    ctts: shift ? runs(t.n, (i) => pts(i) - dts(i) + shift) : null,
  };
}

/** Colour, light levels and pixel shape: the MKV keeps these beside the codec data, not in it. */
function pictureBoxes(t: Track, w: number, h: number): Buffer[] {
  const out: Buffer[] = [];
  const c = fields(t.sub.get(0x55b0));
  const [matrix, transfer, primaries] = [0x55b1, 0x55ba, 0x55bb].map((id) => uint(c.get(id), 2)); // 2 = unspecified
  if (matrix !== 2 || transfer !== 2 || primaries !== 2)
    out.push(...box("colr", Buffer.from("nclx"), u16(primaries, transfer, matrix), u8(uint(c.get(0x55b9)) === 2 ? 0x80 : 0)));
  const m = fields(c.get(0x55d0));
  if (m.size) {
    const v = (id: number, unit: number) => Math.round(float(m.get(id)) * unit);
    const xy = [0x55d3, 0x55d4, 0x55d5, 0x55d6, 0x55d1, 0x55d2, 0x55d7, 0x55d8].map((id) => v(id, 50_000)); // green, blue, red, white
    out.push(...box("mdcv", u16(...xy), u32(v(0x55d9, 10_000), v(0x55da, 10_000))));
  }
  if (c.has(0x55bc) || c.has(0x55bd)) out.push(...box("clli", u16(uint(c.get(0x55bc)), uint(c.get(0x55bd)))));
  const [dw, dh] = [uint(t.sub.get(0x54b0), w), uint(t.sub.get(0x54ba), h)];
  if (uint(t.sub.get(0x54b2)) !== 4 && dw && dh && dw * h !== dh * w) out.push(...box("pasp", u32(dw * h, dh * w)));
  return out;
}

function sampleEntry(t: Track, id: number): Buffer[] {
  if (t.video) {
    const [w, h] = [uint(t.sub.get(0xb0)), uint(t.sub.get(0xba))];
    const [entry, config] = t.codec === "V_MPEGH/ISO/HEVC" ? ["hvc1", "hvcC"] : ["avc1", "avcC"];
    return box(entry, Buffer.alloc(6), u16(1), Buffer.alloc(16), u16(w, h), u32(0x480000, 0x480000, 0), u16(1),
      Buffer.alloc(32), u16(24, 0xffff), box(config, t.priv), pictureBoxes(t, w, h));
  }
  const tag = (n: number, ...p: Buffer[]) => { const d = Buffer.concat(p); return Buffer.concat([u8(n, d.length), d]); };
  const rate = Math.round(t.rate);
  return box("mp4a", Buffer.alloc(6), u16(1), Buffer.alloc(8), u16(uint(t.sub.get(0x9f), 1), 16), u32(0),
    u32(rate < 65536 ? rate * 65536 : 0), // a higher rate doesn't fit; players read it from the codec data
    full("esds", 0, tag(3, u16(id), u8(0), tag(4, u8(0x40, 0x15, 0, 0, 0), u32(0, 0), tag(5, t.priv)), tag(6, u8(2)))));
}

const breathe = () => new Promise<void>((r) => setImmediate(r));

/**
 * The MP4 header for the MKV open in `fh`: `header + the file's own bytes` is the MP4.
 * Null when the file can't be shown that way or is damaged; disk errors are thrown.
 */
export async function mp4Head(fh: FileHandle, size: number): Promise<Buffer | null> {
  try {
    const { tracks, scale } = await scan(fh, size);
    if (!tracks.some((t) => t.video && t.key.includes(1))) return null;
    const wide = size > 0xffffffff - MAX_HEAD;
    const traks: Buffer[] = [];
    const offsets: Buffer[] = [];
    let filmMs = 0;
    for (const [i, t] of tracks.entries()) {
      await breathe();
      const m = timing(t, scale);
      const ms = Math.round((m.total * 1000) / m.ts);
      filmMs = Math.max(filmMs, m.startMs + ms);
      const sizes = Buffer.allocUnsafe(t.n * 4);
      for (let k = 0; k < t.n; k++) sizes.writeUInt32BE(t.size[k], k * 4);
      const offs = Buffer.alloc(t.n * (wide ? 8 : 4)); // filled in once the header's length is known
      offsets.push(offs);
      let keys = 0;
      for (let k = 0; k < t.n; k++) keys += t.key[k];
      const sync = Buffer.allocUnsafe(keys * 4);
      if (t.video) for (let k = 0, p = 0; k < t.n; k++) if (t.key[k]) p = sync.writeUInt32BE(k + 1, p);
      const [w, h] = t.video ? [uint(t.sub.get(0xb0)), uint(t.sub.get(0xba))] : [0, 0];
      traks.push(...box("trak",
        full("tkhd", 3, u32(0, 0, i + 1, 0, m.startMs + ms, 0, 0), u16(0, 0, t.video ? 0 : 256, 0), MATRIX, u32(w * 65536, h * 65536)),
        box("edts", full("elst", 0, u32(m.startMs ? 2 : 1), ...(m.startMs ? [u32(m.startMs, 0xffffffff, 65536)] : []), u32(ms, m.shift, 65536))),
        box("mdia", full("mdhd", 0, u32(0, 0, m.ts, m.total), u16(0x55c4, 0)),
          full("hdlr", 0, u32(0), Buffer.from(t.video ? "vide" : "soun"), Buffer.alloc(12), u8(0)),
          box("minf", t.video ? full("vmhd", 1, Buffer.alloc(8)) : full("smhd", 0, u32(0)),
            box("dinf", full("dref", 0, u32(1), full("url ", 1))),
            box("stbl", full("stsd", 0, u32(1), sampleEntry(t, i + 1)), full("stts", 0, m.stts),
              m.ctts ? full("ctts", 0, m.ctts) : [], t.video ? full("stss", 0, u32(keys), sync) : [],
              full("stsc", 0, u32(1, 1, 1, 1)), full("stsz", 0, u32(0, t.n), sizes), full(wide ? "co64" : "stco", 0, u32(t.n), offs))))));
    }
    await breathe();
    const ftyp = box("ftyp", Buffer.from("isom"), u32(512), Buffer.from("isomiso2mp41"));
    const mvhd = full("mvhd", 0, u32(0, 0, 1000, filmMs, 65536), u16(256), Buffer.alloc(10), MATRIX, Buffer.alloc(24), u32(tracks.length + 1));
    const mdat = Buffer.alloc(16);
    mdat.writeUInt32BE(1);
    mdat.write("mdat", 4);
    mdat.writeBigUInt64BE(BigInt(size + 16), 8);
    const parts = [...ftyp, ...box("moov", mvhd, traks), mdat];
    const length = lengthOf(parts);
    if (length > MAX_HEAD) return null;
    tracks.forEach((t, i) => {
      for (let k = 0; k < t.n; k++) {
        if (wide) offsets[i].writeBigUInt64BE(BigInt(length + t.at[k]), k * 8);
        else offsets[i].writeUInt32BE(length + t.at[k], k * 4);
      }
    });
    return Buffer.concat(parts, length);
  } catch (e) {
    // A number that doesn't fit its MP4 field is a damaged file too.
    if (e instanceof Unsupported || e instanceof RangeError) return null;
    throw e;
  }
}
