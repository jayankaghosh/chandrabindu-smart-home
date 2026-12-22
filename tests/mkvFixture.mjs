// Writes small MKVs for the tests, and reads the samples back out of an MP4.
import crypto from "node:crypto";

export const el = (id, ...parts) => {
  const d = Buffer.concat(parts.map((p) => (typeof p === "number" ? uintBytes(p) : Buffer.from(p))));
  const size = Buffer.alloc(8);
  size.writeBigUInt64BE((1n << 56n) | BigInt(d.length));
  return Buffer.concat([Buffer.from(id, "hex"), size, d]);
};
const uintBytes = (n) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(BigInt(n));
  const i = b.findIndex((x) => x);
  return b.subarray(i < 0 ? 7 : i);
};
const float = (n) => { const b = Buffer.alloc(8); b.writeDoubleBE(n); return b; };
export const unknownSize = (id, ...parts) => Buffer.concat([Buffer.from(id, "hex"), Buffer.from("01ffffffffffffff", "hex"), ...parts]);

export const HVCC = Buffer.concat([Buffer.from([1, 2]), Buffer.alloc(21, 3)]);
export const ASC = Buffer.from([0x11, 0x90]);
export const frame = (n = 40) => crypto.randomBytes(n);

export const videoTrack = ({ no = 1, codec = "V_MPEGH/ISO/HEVC", priv = HVCC, colour, fps = 25, video = [], extra = [] } = {}) =>
  el("ae", el("d7", no), el("83", 1), el("86", Buffer.from(codec)), ...(fps ? [el("23e383", Math.round(1e9 / fps))] : []),
    el("63a2", priv), el("e0", el("b0", 640), el("ba", 360), ...(colour ? [el("55b0", ...colour)] : []), ...video), ...extra);
export const audioTrack = ({ no = 2, codec = "A_AAC", priv = ASC, extra = [], rate = 48000 } = {}) =>
  el("ae", el("d7", no), el("83", 2), el("86", Buffer.from(codec)), el("63a2", priv), el("e1", el("b5", float(rate)), el("9f", 2)), ...extra);

const blockBody = (no, rel, flags, data) => {
  const h = Buffer.from([0x80 | no, 0, 0, flags]);
  h.writeInt16BE(rel, 1);
  return Buffer.concat([h, data]);
};
export const simple = (no, rel, data, key = true) => el("a3", blockBody(no, rel, key ? 0x80 : 0, data));
export const group = (no, rel, data, key = true) =>
  el("a0", el("a1", blockBody(no, rel, 0, data)), el("9b", 40), ...(key ? [] : [el("fb", 1)]));
export const laced = (no, rel, frames, kind) => {
  const L = [frames.length - 1];
  const sizes = frames.map((f) => f.length);
  if (kind === "xiph") for (const z of sizes.slice(0, -1)) { let r = z; for (; r >= 255; r -= 255) L.push(255); L.push(r); }
  if (kind === "ebml") sizes.slice(0, -1).forEach((z, i) => { const v = i ? z - sizes[i - 1] + 8191 : z; L.push(0x40 | (v >> 8), v & 255); });
  return el("a3", blockBody(no, rel, 0x80 | { xiph: 2, fixed: 4, ebml: 6 }[kind], Buffer.concat([Buffer.from(L), ...frames])));
};
export const cluster = (time, ...blocks) => el("1f43b675", el("e7", time), ...blocks);
export const ebml = (...extra) => el("1a45dfa3", el("4282", Buffer.from("matroska")), ...extra);
export const INFO = el("1549a966", el("2ad7b1", 1000000));
export const mkv = (tracks, clusters, { head = ebml(), before = [] } = {}) =>
  Buffer.concat([head, el("18538067", ...before, INFO, el("1654ae6b", ...tracks), ...clusters)]);

/** A film: `n` video frames at 25 fps with B-frames, a keyframe every 10, and AAC alongside. Returns what each sample must be. */
export function film({ n = 50, audioDelay = 0, wrap = simple, tracks = [videoTrack(), audioTrack()] } = {}) {
  const video = [], audio = [], clusters = [];
  for (let g = 0; g < n; g += 10) {
    const blocks = [];
    for (let i = 0; i < 10; i++) {
      // Decode order I P B, P B, ...: every pair after the keyframe is swapped.
      const shown = i === 0 || i === 9 ? i : i % 2 ? i + 1 : i - 1;
      const f = { data: frame(60 + i), ms: (g + shown) * 40, key: i === 0 };
      video.push(f);
      blocks.push(wrap(1, shown * 40, f.data, f.key));
    }
    for (let a = audio.length; Math.round((a * 1024) / 48) < (g + 10) * 40; a++) {
      const f = { data: frame(20 + (a % 7)), ms: Math.round((a * 1024) / 48) + audioDelay, key: true };
      audio.push(f);
      blocks.push(wrap(2, f.ms - g * 40, f.data));
    }
    clusters.push(cluster(g * 40, ...blocks));
  }
  return { bytes: mkv(tracks, clusters), video, audio };
}

/** The tracks of an MP4: every sample's bytes, time in ms, and keyframe flag, following the tables and the edit list. */
export function readMp4(b) {
  const boxes = (d) => {
    const out = [];
    for (let i = 0; i < d.length; ) {
      let size = d.readUInt32BE(i), h = 8;
      if (size === 1) { size = Number(d.readBigUInt64BE(i + 8)); h = 16; }
      if (size < h || i + size > d.length) throw new Error("bad box");
      out.push({ type: d.toString("latin1", i + 4, i + 8), data: d.subarray(i + h, i + size) });
      i += size;
    }
    return out;
  };
  const at = (d, ...names) => names.reduce((x, n) => x && boxes(x).find((y) => y.type === n)?.data, d);
  const all = (d, n) => boxes(d).filter((x) => x.type === n).map((x) => x.data);
  const u32 = (d) => Array.from({ length: d.length >> 2 }, (_, i) => d.readUInt32BE(i * 4));
  const runs = (d) => { const v = u32(d).slice(2), o = []; for (let i = 0; i < v.length; i += 2) for (let k = 0; k < v[i]; k++) o.push(v[i + 1]); return o; };
  const top = boxes(b);
  const moov = at(b, "moov");
  return {
    top: top.map((x) => x.type),
    mdat: top.at(-1).data,
    tracks: all(moov, "trak").map((t) => {
      const stbl = at(t, "mdia", "minf", "stbl");
      const ts = at(t, "mdia", "mdhd").readUInt32BE(12);
      const entry = boxes(at(stbl, "stsd").subarray(8))[0];
      const sizes = u32(at(stbl, "stsz")).slice(3);
      const wide = at(stbl, "co64");
      const offs = wide ? sizes.map((_, i) => Number(wide.readBigUInt64BE(8 + i * 8))) : u32(at(stbl, "stco")).slice(2);
      const d = runs(at(stbl, "stts")), c = at(stbl, "ctts") ? runs(at(stbl, "ctts")) : d.map(() => 0);
      const stss = at(stbl, "stss") && new Set(u32(at(stbl, "stss")).slice(2));
      const e = u32(at(t, "edts", "elst")).slice(1); // [count, dur, media, rate, ...]
      const gap = e[0] === 2 ? e[1] : 0, media = e[0] === 2 ? e[5] : e[2];
      let dts = 0;
      return {
        kind: at(t, "mdia", "hdlr").toString("latin1", 8, 12), entry: entry.type,
        boxes: Object.fromEntries(boxes(entry.data.subarray(entry.type === "mp4a" ? 28 : 78)).map((x) => [x.type, x.data])),
        samples: sizes.map((z, i) => {
          const ms = gap + ((dts + c[i] - media) * 1000) / ts;
          dts += d[i];
          return { data: b.subarray(offs[i], offs[i] + z), ms, key: stss ? stss.has(i + 1) : true };
        }),
      };
    }),
  };
}
