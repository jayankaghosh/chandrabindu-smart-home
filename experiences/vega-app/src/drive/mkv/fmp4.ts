// Puts MKV frames into the MP4 pieces the TV's player takes. The frames themselves are the same in both.
import {Track, Unsupported} from './mkv';

type Part = Uint8Array | number[];
const u16 = (...a: number[]) => a.flatMap(v => [(v >>> 8) & 255, v & 255]);
const u32 = (...a: number[]) => a.flatMap(v => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
const u64 = (v: number) => u32(Math.floor(v / 2 ** 32), v % 2 ** 32);
const zeros = (n: number) => new Array<number>(n).fill(0);
const ascii = (s: string) => [...s].map(c => c.charCodeAt(0));

/** Joined into a buffer of exactly that size: the player is handed the whole buffer behind an array. */
export function join(parts: Part[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
const box = (type: string, ...parts: Part[]) => {
  const d = join(parts);
  return join([u32(d.length + 8), ascii(type), d]);
};
const full = (type: string, version: number, flags: number, ...parts: Part[]) => box(type, u32(version * 2 ** 24 + flags), ...parts);
const MATRIX = u32(65536, 0, 0, 0, 65536, 0, 0, 0, 0x40000000);

const hex = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');

type Format = {mime: string; entry: string; config: Uint8Array};

function hevc(p: Uint8Array): string {
  let compat = 0;
  for (let i = 0; i < 32; i++) if (p[2 + (i >> 3)] & (0x80 >> (i & 7))) compat += 2 ** i;
  const limits = [...p.subarray(6, 12)];
  while (limits.length && !limits[limits.length - 1]) limits.pop();
  const space = ['', 'A', 'B', 'C'][p[1] >> 6];
  return ['hvc1', `${space}${p[1] & 31}`, compat.toString(16).toUpperCase(), `${p[1] & 32 ? 'H' : 'L'}${p[12]}`, ...limits.map(x => x.toString(16).toUpperCase())].join('.');
}

/** How a track is named to the player, and the box that describes it. Throws for one it has no form for. */
export function format(t: Track): Format {
  const p = t.priv;
  switch (t.codec) {
    case 'V_MPEG4/ISO/AVC':
      if (p.length < 7) break;
      return {mime: `video/mp4; codecs="avc1.${hex(p[1])}${hex(p[2])}${hex(p[3])}"`, entry: 'avc1', config: box('avcC', p)};
    case 'V_MPEGH/ISO/HEVC':
      if (p.length < 23) break;
      return {mime: `video/mp4; codecs="${hevc(p)}"`, entry: 'hvc1', config: box('hvcC', p)};
    case 'V_AV1': {
      if (p.length < 4) break;
      const level = String(p[1] & 31).padStart(2, '0');
      const depth = p[2] & 0x40 ? (p[2] & 0x20 ? 12 : 10) : 8;
      return {mime: `video/mp4; codecs="av01.${p[1] >> 5}.${level}${p[2] & 0x80 ? 'H' : 'M'}.${String(depth).padStart(2, '0')}"`, entry: 'av01', config: box('av1C', p)};
    }
    case 'A_AAC': {
      if (p.length < 2 || p.length > 64) break;
      const tag = (n: number, ...d: Part[]) => {
        const b = join(d);
        return join([[n, b.length], b]);
      };
      const kind = p[0] >> 3;
      const esds = full('esds', 0, 0, tag(3, u16(1), [0], tag(4, [0x40, 0x15, 0, 0, 0], u32(0, 0), tag(5, p)), tag(6, [2])));
      return {mime: `audio/mp4; codecs="mp4a.40.${kind}"`, entry: 'mp4a', config: esds};
    }
    case 'A_OPUS': {
      if (p.length < 19) break;
      // The same header, but its numbers the other way round.
      const swap = [0, p[9], p[11], p[10], p[15], p[14], p[13], p[12], p[17], p[16], ...p.subarray(18)];
      return {mime: 'audio/mp4; codecs="opus"', entry: 'Opus', config: box('dOps', swap)};
    }
  }
  throw new Unsupported(`no form for ${t.codec}`);
}

/**
 * Ticks a second, and in a frame. The file rounds times to milliseconds, and the player stops at a gap of even one
 * tick, so a steady picture gets a clock its frames fit exactly (24000 and 1001 for 23.976 a second).
 */
function clockOf(t: Track): {ts: number; frame: number; steady: boolean} {
  if (t.kind === 'audio') {
    const ts = t.codec === 'A_OPUS' ? 48000 : Math.round(t.rate);
    return {ts, frame: Math.round((t.frameMs * ts) / 1000) || 1024, steady: true};
  }
  const fps = t.frameMs ? Math.round(1000 / t.frameMs) : 0;
  for (const frame of [1000, 1001]) if (fps && Math.abs(t.frameMs * fps - frame) < 0.05) return {ts: fps * 1000, frame, steady: true};
  return {ts: 90000, frame: Math.round(t.frameMs * 90) || 3750, steady: false};
}

/** What the player needs before the first frame. */
export function initSegment(t: Track, durationMs: number): Uint8Array {
  const f = format(t);
  const video = t.kind === 'video';
  const {ts} = clockOf(t);
  const entry = video
    ? box(f.entry, zeros(6), u16(1), zeros(16), u16(t.width, t.height), u32(0x480000, 0x480000, 0), u16(1), zeros(32), u16(24, 0xffff), f.config)
    : box(f.entry, zeros(6), u16(1), zeros(8), u16(t.channels, 16), u32(0), u32(ts < 65536 ? ts * 65536 : 0), f.config);
  return join([
    box('ftyp', ascii('iso5'), u32(512), ascii('iso5iso6mp41')),
    box(
      'moov',
      full('mvhd', 0, 0, u32(0, 0, 1000, 0, 65536), u16(256), zeros(10), MATRIX, zeros(24), u32(2)),
      box(
        'trak',
        full('tkhd', 0, 3, u32(0, 0, 1, 0, 0, 0, 0), u16(0, 0, video ? 0 : 256, 0), MATRIX, u32(t.width * 65536, t.height * 65536)),
        box(
          'mdia',
          full('mdhd', 0, 0, u32(0, 0, ts, 0), u16(0x55c4, 0)),
          full('hdlr', 0, 0, u32(0), ascii(video ? 'vide' : 'soun'), zeros(12), [0]),
          box(
            'minf',
            video ? full('vmhd', 0, 1, zeros(8)) : full('smhd', 0, 0, u32(0)),
            box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
            box('stbl', full('stsd', 0, 0, u32(1), entry), full('stts', 0, 0, u32(0)), full('stsc', 0, 0, u32(0)), full('stsz', 0, 0, u32(0, 0)), full('stco', 0, 0, u32(0))),
          ),
        ),
      ),
      box('mvex', full('mehd', 0, 0, u32(Math.min(Math.round(durationMs), 0xffffffff))), full('trex', 0, 0, u32(1, 1, 0, 0, 0))),
    ),
  ]);
}

type Sample = {pts: number; key: boolean; data: Uint8Array};

function fragment(seq: number, start: number, samples: Sample[], dts: number[], next: number): Uint8Array {
  const rows: number[] = [];
  samples.forEach((s, i) => {
    rows.push(...u32((i + 1 < dts.length ? dts[i + 1] : next) - dts[i], s.data.length, s.key ? 0x02000000 : 0x01010000, s.pts - dts[i]));
  });
  const moof = (offset: number) =>
    box(
      'moof',
      full('mfhd', 0, 0, u32(seq)),
      box('traf', full('tfhd', 0, 0x020000, u32(1)), full('tfdt', 1, 0, u64(start)), full('trun', 1, 0xf01, u32(samples.length, offset), rows)),
    );
  const bytes = samples.reduce((s, x) => s + x.data.length, 0);
  return join([moof(moof(0).length + 8), u32(bytes + 8), ascii('mdat'), ...samples.map(s => s.data)]);
}

export type Piece = {data: Uint8Array; /** The film up to here, in ms, once this has been taken. */ untilMs: number};
type Frame = {ms: number; key: boolean; data: Uint8Array};

/** Aim for pieces this long; they can only be cut where no later frame shows earlier. */
const PIECE_MS = 500;

export function createMuxer(t: Track, out: (p: Piece) => void) {
  const {ts, frame, steady} = clockOf(t);
  const video = t.kind === 'video';
  const slack = (ts * 2) / 1000;
  let held: Sample[] = [];
  let cut = 0; // this many held frames make a piece, kept back until two more are in
  let lo = Infinity, hi = -Infinity;
  let seq = 0;
  let last = -1; // the decode time before the next piece
  let shift = 0; // how much earlier frames are decoded than shown
  let clock: number | null = null; // where the sound has got to
  let startKey: number | null = null;
  let grid = 0; // a frame's time the others are counted from

  // A piece never holds a single frame: the TV then drops the piece before it, and stops there.
  const emit = (n: number) => {
    if (!n) return;
    const piece = held.slice(0, n);
    const shown = piece.map(s => s.pts).sort((a, b) => a - b);
    piece.forEach((s, i) => (shift = Math.max(shift, shown[i] - s.pts)));
    const dts: number[] = [];
    for (const p of shown) dts.push((last = Math.max(last + 1, p - shift)));
    const end = shown[shown.length - 1] + frame;
    out({data: fragment(++seq, dts[0], piece, dts, Math.max(last + 1, end - shift)), untilMs: (end * 1000) / ts});
    held = held.slice(n);
    cut = 0;
    lo = Math.min(...held.map(s => s.pts));
    hi = Math.max(...held.map(s => s.pts));
  };

  return {
    add(f: Frame) {
      let pts = Math.round((f.ms * ts) / 1000);
      if (video) {
        if (startKey === null) {
          if (!f.key) return;
          startKey = grid = pts;
        }
        // Shown before the first keyframe: they need frames that were never read.
        if (pts < startKey - slack) return;
        if (steady) {
          const snapped = grid + Math.round((pts - grid) / frame) * frame;
          if (Math.abs(snapped - pts) <= slack) pts = snapped;
          else grid = pts;
        }
        // Everything before a keyframe is shown before it.
        const whole = !cut && held.length > 1 && t.frameMs > 0 && hi - lo <= (held.length - 1) * frame + slack && hi - lo >= (PIECE_MS * ts) / 1000;
        if (whole || (f.key && held.length > 1)) cut = held.length;
      } else {
        // The file rounds to milliseconds, so sound runs on its own clock unless the two really part.
        if (clock !== null && Math.abs(pts - clock) <= (ts * 5) / 1000) pts = clock;
        clock = pts + frame;
        if (pts < 0) return;
      }
      held.push({pts: Math.max(pts, 0), key: video ? f.key : true, data: f.data});
      lo = Math.min(lo, pts);
      hi = Math.max(hi, pts);
      if (cut && held.length - cut > 1) emit(cut);
    },
    /** Sound at the end of each read, with `more` to come; everything left at the end of the film. */
    flush(more = false) {
      if (!more) emit(held.length);
      else if (held.length > 3) emit(held.length - 2);
    },
  };
}
