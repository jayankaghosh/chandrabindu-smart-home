// Reads an MKV in pieces: what is in it (tracks, length, where the keyframes are), then its frames as the bytes arrive.
// Every size comes from the file, so each is checked before it is used.

/** Not a film this reader can feed to the player; the plain player may still open it. */
export class Unsupported extends Error {}
const no = (why: string): never => {
  throw new Unsupported(why);
};

const MAX_ELEMENT = 32 * 1024 * 1024;

type Element = {id: number; /** Where its content starts, from the header's first byte. */ head: number; /** -1: unknown. */ size: number};

/** The element header at `b[i]`, or null when it isn't all there yet. */
export function element(b: Uint8Array, i: number): Element | null {
  if (i >= b.length) return null;
  const n = Math.clz32(b[i]) - 23;
  if (n > 4) no('bad element');
  if (i + n >= b.length) return null;
  const m = Math.clz32(b[i + n]) - 23;
  if (m > 8) no('bad element');
  if (i + n + m > b.length) return null;
  let id = 0;
  for (let k = 0; k < n; k++) id = id * 256 + b[i + k];
  let size = b[i + n] & (0xff >> m);
  let ones = size === 0xff >> m;
  for (let k = 1; k < m; k++) {
    size = size * 256 + b[i + n + k];
    ones = ones && b[i + n + k] === 0xff;
  }
  if (ones) size = -1;
  else if (!Number.isSafeInteger(size)) no('bad size');
  return {id, head: n + m, size};
}

function children(b: Uint8Array): [number, Uint8Array][] {
  const out: [number, Uint8Array][] = [];
  for (let i = 0; i < b.length; ) {
    const e = element(b, i);
    if (!e || e.size < 0 || i + e.head + e.size > b.length) return no('bad element');
    out.push([e.id, b.subarray(i + e.head, i + e.head + e.size)]);
    i += e.head + e.size;
  }
  return out;
}
/** Children by id; the first of each. */
const fields = (b?: Uint8Array) => {
  const out = new Map<number, Uint8Array>();
  if (b) for (const [id, d] of children(b)) if (!out.has(id)) out.set(id, d);
  return out;
};
const uint = (b?: Uint8Array, fallback = 0) => (b ? b.reduce((v, x) => v * 256 + x, 0) : fallback);
const float = (b?: Uint8Array, fallback = 0) => {
  if (!b || (b.length !== 4 && b.length !== 8)) return fallback;
  const v = new DataView(b.buffer, b.byteOffset, b.length);
  return b.length === 8 ? v.getFloat64(0) : v.getFloat32(0);
};

/** UTF-8 text; bytes that aren't are read one by one. */
export function text(b?: Uint8Array): string {
  if (!b) return '';
  let s = '';
  for (const x of b) if (x) s += String.fromCharCode(x);
  try {
    return decodeURIComponent(escape(s));
  } catch {
    return s;
  }
}

export type Track = {
  no: number;
  kind: 'video' | 'audio' | 'text';
  codec: string;
  priv: Uint8Array;
  /** Milliseconds a frame lasts; 0 when the file doesn't say. */
  frameMs: number;
  width: number;
  height: number;
  rate: number;
  channels: number;
  lang: string | null;
  name: string;
  preferred: boolean;
  /** Bytes every frame starts with, left out of the file to save room. */
  prefix: Uint8Array;
};

export type Film = {
  durationMs: number;
  /** Milliseconds a timestamp tick lasts. */
  tickMs: number;
  tracks: Track[];
  /** Keyframes: when, and the file offset of their cluster. */
  cues: {ms: number; at: number}[];
  /** Where the segment's content ends. */
  end: number;
};

const KINDS: Record<number, Track['kind']> = {1: 'video', 2: 'audio', 17: 'text'};

function track(b: Uint8Array): Track | null {
  const k = fields(b);
  const kind = KINDS[uint(k.get(0x83))];
  if (!kind) return null;
  let prefix = new Uint8Array(0);
  if (k.has(0x6d80)) {
    const all = children(k.get(0x6d80)!);
    const e = fields(all[0]?.[1]);
    const c = fields(e.get(0x5034));
    // Only "the same first bytes left out" is undone here; packed or encrypted frames aren't.
    if (all.length !== 1 || uint(e.get(0x5033)) !== 0 || uint(e.get(0x5032), 1) !== 1 || uint(c.get(0x4254)) !== 3) return null;
    prefix = Uint8Array.from(c.get(0x4255) ?? []);
  }
  const v = fields(k.get(0xe0)), a = fields(k.get(0xe1));
  const rate = float(a.get(0xb5), 8000);
  const lang = text(k.get(0x22b59d)) || (k.has(0x22b59c) ? text(k.get(0x22b59c)) : 'eng');
  return {
    no: uint(k.get(0xd7)),
    kind,
    codec: text(k.get(0x86)),
    priv: Uint8Array.from(k.get(0x63a2) ?? []),
    frameMs: uint(k.get(0x23e383)) / 1e6,
    width: uint(v.get(0xb0)),
    height: uint(v.get(0xba)),
    rate,
    channels: uint(a.get(0x9f), 1),
    lang: lang === 'und' ? null : lang,
    name: text(k.get(0x536e)),
    preferred: uint(k.get(0x88), 1) !== 0,
    prefix,
  };
}

/** The bytes of a file from `at`, up to `n` of them (fewer only at its end). */
export type Read = (at: number, n: number) => Promise<Uint8Array>;

const HEAD = 64 * 1024;

/** What is in the film: two or three small reads, wherever its index is kept. */
export async function openFilm(read: Read, size: number): Promise<Film> {
  let win = await read(0, HEAD), winAt = 0;
  const load = async (at: number, n: number) => {
    if (at < winAt || at + n > winAt + win.length) {
      win = await read(at, Math.max(n, HEAD));
      winAt = at;
    }
    return win.subarray(at - winAt, at - winAt + n);
  };
  const header = async (at: number) => element(await load(at, Math.min(12, size - at)), 0) ?? no('cut short');
  const body = async (at: number, e: Element) => {
    if (e.size < 0 || e.size > MAX_ELEMENT || at + e.head + e.size > size) no('bad size');
    return load(at + e.head, e.size);
  };

  const top = await header(0);
  if (top.id !== 0x1a45dfa3 || top.size < 0) no('not an MKV');
  const segAt = top.head + top.size;
  const seg = await header(segAt);
  if (seg.id !== 0x18538067) no('no segment');
  const base = segAt + seg.head;
  const end = seg.size < 0 ? size : Math.min(base + seg.size, size);

  let info: Map<number, Uint8Array> | null = null;
  let tracks: Track[] | null = null;
  let cues: [number, Uint8Array][] | null = null;
  const seek = new Map<number, number>();
  const take = async (at: number, e: Element) => {
    if (e.id === 0x114d9b74) {
      for (const [kid, d] of children(await body(at, e))) {
        if (kid !== 0x4dbb) continue;
        const f = fields(d);
        const id = uint(f.get(0x53ab));
        if (f.has(0x53ac) && !seek.has(id)) seek.set(id, base + uint(f.get(0x53ac)));
      }
    } else if (e.id === 0x1549a966) info ??= fields(Uint8Array.from(await body(at, e)));
    else if (e.id === 0x1654ae6b) tracks ??= children(await body(at, e)).flatMap(([id, d]) => (id === 0xae ? track(d) ?? [] : []));
    else if (e.id === 0x1c53bb6b) cues ??= children(Uint8Array.from(await body(at, e)));
  };
  for (let at = base; at < end; ) {
    const e = await header(at);
    // The rest is found by the index at the front.
    if (e.id === 0x1f43b675 || e.size < 0) break;
    await take(at, e);
    at += e.head + e.size;
  }
  for (const id of [0x1549a966, 0x1654ae6b, 0x1c53bb6b]) {
    const have = id === 0x1549a966 ? info : id === 0x1654ae6b ? tracks : cues;
    const at = seek.get(id);
    if (have || at === undefined || at >= end) continue;
    const e = await header(at);
    if (e.id === id) await take(at, e);
  }
  if (!info || !tracks || !cues) return no('no index');
  const tickMs = uint((info as Map<number, Uint8Array>).get(0x2ad7b1), 1e6) / 1e6;
  const durationMs = float((info as Map<number, Uint8Array>).get(0x4489)) * tickMs;
  if (!(tickMs > 0) || !(durationMs > 0)) no('no length');
  const video = (tracks as Track[]).find(t => t.kind === 'video') ?? no('no picture');
  const at: Film['cues'] = [];
  for (const [id, d] of cues as [number, Uint8Array][]) {
    if (id !== 0xbb) continue;
    const ms = uint(fields(d).get(0xb3)) * tickMs;
    for (const [pid, p] of children(d)) {
      const f = pid === 0xb7 ? fields(p) : null;
      if (f && uint(f.get(0xf7)) === video.no && f.has(0xf1)) at.push({ms, at: base + uint(f.get(0xf1))});
    }
  }
  at.sort((a, b) => a.ms - b.ms);
  if (!at.length || at.some(c => c.at >= end)) no('no index');
  return {durationMs, tickMs, tracks: tracks as Track[], cues: at, end};
}

/** Where to start reading to show the film at `ms`: the last keyframe before it. */
export function cueBefore(film: Film, ms: number): {ms: number; at: number} {
  let lo = 0, hi = film.cues.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (film.cues[mid].ms <= ms) lo = mid;
    else hi = mid - 1;
  }
  return film.cues[lo];
}

export type Frame = {track: Track; ms: number; data: Uint8Array; key: boolean; /** How long it shows, for text. */ lastsMs: number};

/** Takes the file's bytes from a cluster on, in pieces of any size, and hands over the frames of `wanted` tracks. */
export function createReader(film: Film, wanted: (t: Track) => boolean, onFrame: (f: Frame) => void) {
  const tracks = new Map(film.tracks.map(t => [t.no, t]));
  let rest = new Uint8Array(0);
  let skip = 0;
  let clusterTime = 0;

  const block = (b: Uint8Array, key: boolean | null, lasts: number) => {
    const n = Math.clz32(b[0] ?? 0) - 23;
    if (n > 4 || b.length < n + 3) return no('bad block');
    let num = b[0] & (0xff >> n);
    for (let k = 1; k < n; k++) num = num * 256 + b[k];
    const t = tracks.get(num);
    if (!t || !wanted(t)) return;
    const rel = ((b[n] << 24) >> 16) | b[n + 1];
    const flags = b[n + 2];
    const ms = (clusterTime + rel) * film.tickMs;
    const k = key ?? (flags & 0x80) !== 0;
    let p = n + 3;
    const sizes: number[] = [];
    if (flags & 6) {
      // Several frames in one block: all sizes but the last come first.
      const byte = () => (p < b.length ? b[p++] : no('bad lace'));
      const count = byte() + 1;
      if ((flags & 6) === 4) for (let i = 0, z = (b.length - p) / count; i < count; i++) sizes.push(z);
      else {
        for (let i = 1; i < count; i++) {
          let z = 0;
          if ((flags & 6) === 2) {
            let c: number;
            do z += c = byte();
            while (c === 255);
          } else {
            const first = byte(), l = Math.clz32(first) - 23;
            if (l > 6) no('bad lace');
            z = first & (0xff >> l);
            for (let j = 1; j < l; j++) z = z * 256 + byte();
            if (i > 1) z += sizes[i - 2] - (2 ** (7 * l - 1) - 1);
          }
          sizes.push(z);
        }
        sizes.push(b.length - p - sizes.reduce((s, z) => s + z, 0));
      }
      if (sizes.some(z => !Number.isInteger(z) || z <= 0)) no('bad lace');
    } else sizes.push(b.length - p);
    const each = t.frameMs || (t.kind === 'audio' ? 1024e3 / t.rate : 0);
    sizes.forEach((z, i) => {
      let data = b.subarray(p, p + z);
      p += z;
      if (t.prefix.length) {
        const whole = new Uint8Array(t.prefix.length + z);
        whole.set(t.prefix);
        whole.set(data, t.prefix.length);
        data = whole;
      }
      onFrame({track: t, ms: ms + i * each, data, key: k, lastsMs: lasts * film.tickMs});
    });
  };

  return {
    push(bytes: Uint8Array) {
      if (skip >= bytes.length) {
        skip -= bytes.length;
        return;
      }
      let b = skip ? bytes.subarray(skip) : bytes;
      skip = 0;
      if (rest.length) {
        const joined = new Uint8Array(rest.length + b.length);
        joined.set(rest);
        joined.set(b, rest.length);
        b = joined;
      }
      let i = 0;
      while (i < b.length) {
        const e = element(b, i);
        if (!e) break;
        const from = i + e.head;
        // Clusters are walked into, so one of unknown length needs no end.
        if (e.id === 0x1f43b675) {
          i = from;
          continue;
        }
        if (e.size < 0) no('unknown size');
        const mine = e.id === 0xe7 || e.id === 0xa3 || e.id === 0xa0;
        if (e.id === 0xaf) no('encrypted');
        if (from + e.size > b.length) {
          if (mine) {
            if (e.size > MAX_ELEMENT) no('bad size');
            break;
          }
          skip = from + e.size - b.length;
          i = b.length;
          break;
        }
        const d = b.subarray(from, from + e.size);
        if (e.id === 0xe7) clusterTime = uint(d);
        else if (e.id === 0xa3) block(d, null, 0);
        else if (e.id === 0xa0) {
          const g = fields(d);
          if (g.has(0xa1)) block(g.get(0xa1)!, !g.has(0xfb), uint(g.get(0x9b)));
        }
        i = from + e.size;
      }
      rest = b.slice(i);
    },
  };
}
