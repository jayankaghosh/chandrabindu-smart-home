// Plays an MKV by feeding the TV's player its frames a few seconds at a time. The player's own MKV reader refuses every
// jump; here a jump is just reading on from another keyframe, so the hub has nothing to prepare.
import type {Cue} from '../subtitles';
import {createMuxer, format, initSegment, join, Piece} from './fmp4';
import {createReader, cueBefore, Film, Frame, openFilm, text, Track, Unsupported} from './mkv';

/** The bytes at `at`, and the file's size. */
export type Fetch = (at: number, n: number, signal?: AbortSignal) => Promise<{bytes: Uint8Array; size: number}>;

type Buffer = {
  readonly updating: boolean;
  readonly buffered: {length: number; start(i: number): number; end(i: number): number};
  appendBuffer(b: Uint8Array): void;
  remove(from: number, to: number): void;
  abort(): void;
  addEventListener(name: string, f: () => void): void;
};
type Source = {readyState: string; duration: number; addSourceBuffer(mime: string): Buffer; endOfStream(): void; addEventListener(name: string, f: () => void): void};
type SourceKind = {new (): Source; isTypeSupported(mime: string): boolean};
type Player = {currentTime: number; srcObject: any};

const AHEAD_MS = 30000;
const AHEAD_BYTES = 24 * 1024 * 1024;
const BEHIND_MS = 20000;
const APPEND_BYTES = 1024 * 1024;
const PUMP_MS = 200;
/** A break in the network this long ends the film. */
const GIVE_UP_MS = 30000;

type Sink = {track: Track; buf: Buffer; mux: ReturnType<typeof createMuxer>; queue: Piece[]; /** Handed to the player, or waiting to be, up to here. */ untilMs: number};

export type Feed = Awaited<ReturnType<typeof openFeed>>;

/** A subtitle line in the film: plain text, or the last column of an ASS event. */
export function lineOf(f: Frame): string {
  let s = text(f.data);
  if (f.track.codec !== 'S_TEXT/UTF8') s = s.split(',').slice(8).join(',').replace(/\{[^}]*\}/g, '').replace(/\\[Nn]/g, '\n').replace(/\\h/g, ' ');
  return s.replace(/<[^>]*>/g, '').replace(/\{\\[^}]*\}/g, '').replace(/\r/g, '').trim();
}
const TEXTS = ['S_TEXT/UTF8', 'S_TEXT/ASS', 'S_TEXT/SSA'];

/** Reads what is in the film. Throws `Unsupported` for one the plain player should try instead. */
export async function openFeed(fetch: Fetch, MediaSource: SourceKind) {
  let first: {bytes: Uint8Array; size: number} | null = await fetch(0, 64 * 1024);
  const {size} = first;
  const film: Film = await openFilm(async (at, n) => {
    const head = first;
    first = null;
    return head && at === 0 ? head.bytes : (await fetch(at, Math.min(n, size - at))).bytes;
  }, size);
  const plays = (t: Track) => {
    try {
      return MediaSource.isTypeSupported(format(t).mime);
    } catch {
      return false;
    }
  };
  const video = film.tracks.find(t => t.kind === 'video')!;
  const audios = film.tracks.filter(t => t.kind === 'audio' && plays(t));
  if (!plays(video)) throw new Unsupported('picture');
  // Silence would look like a fault: let the plain player say what it can do with the sound.
  if (!audios.length && film.tracks.some(t => t.kind === 'audio')) throw new Unsupported('sound');
  const texts = film.tracks.filter(t => t.kind === 'text' && TEXTS.includes(t.codec));
  const bytesPerMs = size / film.durationMs;
  const aheadMs = Math.min(AHEAD_MS, AHEAD_BYTES / bytesPerMs);
  const readBytes = Math.round(Math.min(Math.max(bytesPerMs * 3000, 256 * 1024), 2 * 1024 * 1024));

  let player: Player | null = null;
  let source: Source | null = null;
  let sinks: Sink[] = [];
  let audio: Track | null = audios.find(t => t.preferred) ?? audios[0] ?? null;
  let reader: ReturnType<typeof createReader>;
  let at = 0;
  let reading: AbortController | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let closed = false;
  let targetMs: number | null = null; // where a jump is heading, until its frames are in
  let brokenAt = 0;
  let retryAt = 0;
  let ended = false;
  let onError: (e: unknown) => void = () => {};
  const cues = new Map<number, Map<number, Cue>>(texts.map(t => [t.no, new Map()]));

  const fail = (e: unknown) => {
    if (closed) return;
    close();
    onError(e);
  };
  const posMs = () => targetMs ?? (player?.currentTime ?? 0) * 1000;
  // Sound that stops early mustn't have the whole rest of the picture read ahead.
  const fedMs = () => Math.max(Math.min(...sinks.map(s => s.untilMs)), Math.max(...sinks.map(s => s.untilMs)) - 10000);

  const sinkFor = (track: Track, buf: Buffer): Sink => {
    const s: Sink = {track, buf, queue: [], untilMs: 0, mux: null as any};
    s.mux = createMuxer(track, p => {
      s.queue.push(p);
      s.untilMs = p.untilMs;
    });
    return s;
  };

  /** Reads on from the keyframe before `ms`. */
  const from = (ms: number) => {
    reading?.abort();
    reading = null;
    brokenAt = retryAt = 0;
    ended = false;
    at = cueBefore(film, ms).at;
    reader = createReader(film, t => t === video || t === audio || cues.has(t.no), f => {
      const lines = cues.get(f.track.no);
      if (!lines) return sinks.find(s => s.track === f.track)?.mux.add(f);
      const line = lineOf(f);
      if (line && f.lastsMs > 0) lines.set(f.ms, {start: f.ms / 1000, end: (f.ms + f.lastsMs) / 1000, text: line});
    });
  };

  const has = (b: Buffer, sec: number, early = 0.3) => {
    const r = b.buffered;
    // Films often begin a few frames in.
    for (let i = 0; i < r.length; i++) if (sec + early >= r.start(i) && sec + 0.5 <= r.end(i)) return true;
    return false;
  };

  const read = () => {
    const ctl = (reading = new AbortController());
    fetch(at, Math.min(readBytes, film.end - at), ctl.signal)
      .then(({bytes}) => {
        if (reading !== ctl || closed) return;
        reading = null;
        brokenAt = 0;
        at += bytes.length;
        reader.push(bytes);
        const more = at < film.end;
        for (const s of sinks) if (s.track.kind === 'audio' || !more) s.mux.flush(more);
        pump();
      })
      .catch(e => {
        if (reading !== ctl || closed) return;
        reading = null;
        const now = Date.now();
        brokenAt ||= now;
        retryAt = now + 1000;
        if (e?.kind !== 'unreachable' || now - brokenAt > GIVE_UP_MS) fail(e);
      });
  };

  const pump = () => {
    if (closed || !source || !sinks.length) return;
    try {
      const pos = posMs();
      for (const s of sinks) {
        if (s.buf.updating) continue;
        const r = s.buf.buffered;
        const old = (pos - BEHIND_MS) / 1000;
        // Only now and then, in steps of ten seconds; at the end not at all, as that would open the film's end again.
        if (!ended && r.length && old - r.start(0) > 10) {
          s.buf.remove(0, old);
          continue;
        }
        if (!s.queue.length) continue;
        const parts: Piece[] = [];
        for (let n = 0; s.queue.length && (!n || n + s.queue[0].data.length <= APPEND_BYTES); ) {
          n += s.queue[0].data.length;
          parts.push(s.queue.shift()!);
        }
        try {
          s.buf.appendBuffer(join(parts.map(p => p.data)));
        } catch (e: any) {
          if (!/quota/i.test(`${e?.name} ${e?.message}`)) throw e;
          s.queue.unshift(...parts); // full: it goes in once the film has moved on
        }
      }
      const past = targetMs === null ? 0 : player!.currentTime * 1000 - targetMs;
      if (targetMs !== null && ((past > 300 && past < 5000) || sinks.every(s => has(s.buf, targetMs! / 1000)))) targetMs = null;
      if (at < film.end) {
        if (!reading && fedMs() - pos < aheadMs && Date.now() >= retryAt) read();
      } else if (!ended && !reading && sinks.every(s => !s.queue.length && !s.buf.updating)) {
        ended = true;
        targetMs = null;
        source.endOfStream();
      }
    } catch (e) {
      fail(e);
    }
  };

  /** Empties the player and reads on from `ms`, with the track of sound chosen by now. */
  const restart = (ms: number) => {
    targetMs = ms;
    if (!player || !sinks.length) return;
    from(ms);
    sinks = sinks.map(s => {
      try {
        s.buf.abort();
      } catch {
        // Not taking anything just then.
      }
      const track = s.track.kind === 'audio' ? audio! : s.track;
      const next = sinkFor(track, s.buf);
      if (track !== s.track) next.queue.push({data: initSegment(track, film.durationMs), untilMs: 0});
      return next;
    });
    player.currentTime = ms / 1000;
    for (const s of sinks) if (!s.buf.updating && s.buf.buffered.length) s.buf.remove(0, film.durationMs / 1000 + 1);
    pump();
  };

  const close = () => {
    closed = true;
    reading?.abort();
    reading = null;
    if (timer) clearInterval(timer);
    timer = null;
  };

  return {
    durationMs: film.durationMs,
    audios,
    texts,
    /** Gives the player this film from `startMs` on. */
    attach(p: Player, startMs: number, failed: (e: unknown) => void) {
      player = p;
      onError = failed;
      targetMs = startMs;
      const src = (source = new MediaSource());
      let opened = false;
      src.addEventListener('sourceopen', () => {
        if (closed || opened) return;
        opened = true;
        try {
          sinks = [video, audio].flatMap(t => (t ? sinkFor(t, src.addSourceBuffer(format(t).mime)) : []));
          src.duration = film.durationMs / 1000;
          for (const s of sinks) {
            s.queue.push({data: initSegment(s.track, film.durationMs), untilMs: 0});
            s.buf.addEventListener('updateend', pump);
            s.buf.addEventListener('error', () => fail(new Error('refused')));
          }
          from(startMs);
          if (startMs > 0) p.currentTime = startMs / 1000;
          timer = setInterval(pump, PUMP_MS);
          pump();
        } catch (e) {
          fail(e);
        }
      });
      p.srcObject = src;
    },
    seek(ms: number) {
      if (!player) return;
      if (sinks.length && targetMs === null && sinks.every(s => has(s.buf, ms / 1000, ms < 300 ? 0.3 : 0))) player.currentTime = ms / 1000;
      else restart(Math.min(ms, film.durationMs - 1000));
    },
    audio: () => audio,
    setAudio(t: Track) {
      if (t === audio) return;
      audio = t;
      restart(posMs());
    },
    /** The lines read so far. */
    cues: (t: Track): Cue[] => [...(cues.get(t.no)?.values() ?? [])],
    /** How far the film is ready to play. */
    readyMs: () => (sinks.length ? Math.max(fedMs(), 0) : 0),
    /** Waiting for the network, not for the player. */
    starved: () => at < film.end && fedMs() - posMs() < 1500,
    close,
  };
}
