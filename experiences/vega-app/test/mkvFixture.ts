// Writes small MKVs, and reads back the frames of the MP4 pieces made from them.
export type Bytes = number[];
const be = (n: number, len: number): Bytes => Array.from({length: len}, (_, i) => Math.floor(n / 256 ** (len - 1 - i)) % 256);
export const uint = (n: number): Bytes => be(n, 4);
export const ascii = (s: string): Bytes => [...s].map(c => c.charCodeAt(0));
export const float = (n: number): Bytes => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setFloat64(0, n);
  return [...b];
};
export const el = (id: number, ...parts: Bytes[]): Bytes => {
  const d = parts.flat();
  const name = be(id, 4);
  return [...name.slice(name.findIndex(x => x)), 0x10, ...be(d.length, 3), ...d];
};

export const AVCC = [1, 0x64, 0, 0x1f, 0xff, 0xe1, 0];
export const video = (extra: Bytes = [], frameNs = 41708333, codec = 'V_MPEG4/ISO/AVC', priv: Bytes = AVCC) =>
  el(0xae, el(0xd7, [1]), el(0x83, [1]), el(0x86, ascii(codec)), el(0x23e383, uint(frameNs)), el(0x63a2, priv), el(0xe0, el(0xb0, uint(640)), el(0xba, uint(360))), extra);
export const audio = (no = 2, name = '', extra: Bytes = [], codec = 'A_AAC', priv: Bytes = [0x11, 0x90]) =>
  el(0xae, el(0xd7, [no]), el(0x83, [2]), el(0x86, ascii(codec)), el(0x63a2, priv), el(0x536e, ascii(name)), el(0xe1, el(0xb5, float(48000)), el(0x9f, [2])), extra);
export const words = (no: number, codec = 'S_TEXT/ASS') => el(0xae, el(0xd7, [no]), el(0x83, [17]), el(0x86, ascii(codec)));

export const block = (no: number, rel: number, data: Bytes, flags = 0x80) => el(0xa3, [0x80 | no], be((rel + 65536) % 65536, 2), [flags], data);
export const group = (no: number, rel: number, data: Bytes, lasts: number) => el(0xa0, el(0xa1, [0x80 | no], be(rel, 2), [0], data), el(0x9b, uint(lasts)));

export type Shown = {ms: number; key: boolean; id: number};
/** Every frame's bytes are its number, so a lost or mixed-up one shows. */
export const bytesOf = (id: number): Bytes => [...be(id, 4), 7, 7];

/** `secs` seconds of 23.976 a second with B-frames, a keyframe and a cluster every 24 frames, and AAC. The index is at the end. */
export function film({secs = 60, tracks = [video(), audio()], lines = [] as {at: number; data: Bytes; lasts: number}[], sounds = [2]} = {}) {
  const head = el(0x1a45dfa3, el(0x4282, ascii('matroska')));
  const frames: Shown[] = [];
  const at = (i: number) => Math.round((i * 1001) / 24);
  const clusters: {ms: number; bytes: Bytes}[] = [];
  let sound = 0;
  for (let g = 0; at(g) < secs * 1000; g += 24) {
    const t = at(g);
    const inside: Bytes[] = [];
    for (let i = 0; i < 24; i++) {
      // Decoded I P B P B ... P: each pair after the keyframe is swapped.
      const shown = g + (i === 0 || i === 23 ? i : i % 2 ? i + 1 : i - 1);
      frames.push({ms: (shown * 1001) / 24, key: i === 0, id: g + i});
      inside.push(block(1, at(shown) - t, bytesOf(g + i), i ? 0 : 0x80));
    }
    for (; (sound * 1024) / 48 < at(g + 24); sound++) for (const no of sounds) inside.push(block(no, Math.round((sound * 1024) / 48) - t, bytesOf(no * 1e6 + sound)));
    for (const l of lines) if (l.at >= t && l.at < at(g + 24)) inside.push(group(3, l.at - t, l.data, l.lasts));
    clusters.push({ms: t, bytes: el(0x1f43b675, el(0xe7, uint(t)), ...inside)});
  }
  const info = el(0x1549a966, el(0x2ad7b1, uint(1000000)), el(0x4489, float(secs * 1000)));
  const list = el(0x1654ae6b, ...tracks);
  const seek = (cuesAt: number) => el(0x114d9b74, el(0x4dbb, el(0x53ab, [0x1c, 0x53, 0xbb, 0x6b]), el(0x53ac, uint(cuesAt))));
  const front = seek(0).length + info.length + list.length;
  let pos = front;
  const cues = clusters.map(c => {
    const p = el(0xbb, el(0xb3, uint(c.ms)), el(0xb7, el(0xf7, [1]), el(0xf1, uint(pos))));
    pos += c.bytes.length;
    return p;
  });
  const all: Bytes = [];
  for (const c of clusters) for (const b of c.bytes) all.push(b);
  const body = [seek(pos), info, list, all, el(0x1c53bb6b, ...cues)];
  const size = body.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(head.length + 8 + size);
  let i = 0;
  for (const part of [head, [0x18, 0x53, 0x80, 0x67, 0x10, ...be(size, 3)], ...body]) {
    out.set(part, i);
    i += part.length;
  }
  return {bytes: out, frames, clusters: clusters.map(c => c.ms)};
}

export type Sample = {ms: number; dts: number; ends: number; key: boolean; id: number};
const u32 = (b: Uint8Array, i: number) => b[i] * 2 ** 24 + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
export function boxes(b: Uint8Array): {type: string; data: Uint8Array}[] {
  const out = [];
  for (let i = 0; i < b.length; ) {
    const n = u32(b, i);
    if (n < 8 || i + n > b.length) throw new Error('bad box');
    out.push({type: String.fromCharCode(...b.subarray(i + 4, i + 8)), data: b.subarray(i + 8, i + n)});
    i += n;
  }
  return out;
}
export const inside = (b: Uint8Array, ...path: string[]): Uint8Array => path.reduce((d, n) => boxes(d).find(x => x.type === n)!.data, b);

/** The frames of joined pieces, in the order they decode; an init segment before them sets the clock. */
export function samples(b: Uint8Array, clock: {ts: number}): Sample[] {
  const out: Sample[] = [];
  let moof: Uint8Array | null = null;
  for (const x of boxes(b)) {
    if (x.type === 'moov') clock.ts = u32(inside(x.data, 'trak', 'mdia', 'mdhd'), 12);
    if (x.type === 'moof') moof = x.data;
    if (x.type !== 'mdat' || !moof) continue;
    const t = inside(moof, 'traf', 'tfdt'), run = inside(moof, 'traf', 'trun');
    let dts = u32(t, 4) * 2 ** 32 + u32(t, 8), at = 0;
    for (let i = 0; i < u32(run, 4); i++) {
      const r = 12 + i * 16;
      const lasts = u32(run, r), size = u32(run, r + 4);
      const ms = ((dts + (u32(run, r + 12) | 0)) * 1000) / clock.ts;
      out.push({ms, dts: (dts * 1000) / clock.ts, ends: ms + (lasts * 1000) / clock.ts, key: u32(run, r + 8) === 0x02000000, id: u32(x.data, at)});
      dts += lasts;
      at += size;
    }
    if (at !== x.data.length) throw new Error('bytes left over');
  }
  return out;
}
