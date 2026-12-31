// For the TV apps: a sound is worked out once, by the hub, as a small sound file, and the app plays it.
import { useEffect, useRef, useState } from "react";
import { createHash } from "node:crypto";
import { MADE, screen } from "@/lib/tvScreens/screen";
import type { Cue, Note, Sounds } from "./notes";
import type { HostRoom } from "./types";

const KEY = "games-sound", TUNES = "games-music", CHANGED = "games-sound";
export const soundOn = () => localStorage.getItem(KEY) !== "off";
const tunesOn = () => localStorage.getItem(TUNES) !== "off";
export function setMusic(on: boolean): void { localStorage.setItem(TUNES, on ? "on" : "off"); dispatchEvent(new Event(CHANGED)); }
export function setSound(on: boolean): void { localStorage.setItem(KEY, on ? "on" : "off"); if (!on) quiet(); dispatchEvent(new Event(CHANGED)); }
export const useSoundOn = () => useKept(soundOn);
export const useMusicOn = () => useKept(tunesOn);
function useKept(kept: () => boolean): boolean {
  const [on, set] = useState(kept);
  useEffect(() => { const read = () => set(kept()); addEventListener(CHANGED, read); return () => removeEventListener(CHANGED, read); }, [kept]);
  return on;
}
/** A hub being tried out at night says nothing at all. */
const SILENT = process.env.GAMES_SILENT === "1";
export function quiet(): void { screen.say({ quiet: 1 }); }

const RATE = 32_000, done = new Set<string>();
/** The same sound sound.ts makes in a browser, as a file. */
export function wav(sound: Note[], up: number): Buffer {
  const lift = 2 ** (up / 12), long = Math.max(...sound.map(([, , , length, , at = 0]) => at + length)) + 0.05, n = Math.ceil(long * RATE), mix = new Float32Array(n);
  let seed = 7;
  const rough = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed / 0x3fffffff) - 1; };
  for (const [wave, a, b, length, loud, at = 0] of sound) {
    const from = wave === "n" ? a : a * lift, to = wave === "n" ? b : b * lift, start = Math.floor(at * RATE), count = Math.floor(length * RATE), rise = Math.min(0.012, length / 4);
    let turn = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < count && start + i < n; i++) {
      const t = i / RATE, f = from * (to / from) ** (t / length);
      const g = t < rise ? 0.0001 * (loud / 0.0001) ** (t / rise) : loud * (0.0001 / loud) ** ((t - rise) / (length - rise));
      let v: number;
      if (wave === "n") {
        const w = (2 * Math.PI * Math.min(f, RATE * 0.45)) / RATE, al = Math.sin(w) / 1.6, x = rough();
        v = (al * x - al * x2 + 2 * Math.cos(w) * y1 - (1 - al) * y2) / (1 + al);
        x2 = x1; x1 = x; y2 = y1; y1 = v;
      } else {
        turn = (turn + f / RATE) % 1;
        v = wave === "s" ? Math.sin(2 * Math.PI * turn) : wave === "t" ? 1 - 4 * Math.abs(turn - 0.5) : wave === "q" ? (turn < 0.5 ? 1 : -1) : 2 * turn - 1;
      }
      mix[start + i] += v * g;
    }
  }
  const out = Buffer.alloc(44 + n * 2);
  out.write("RIFF", 0); out.writeUInt32LE(36 + n * 2, 4); out.write("WAVEfmt ", 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write("data", 36); out.writeUInt32LE(n * 2, 40);
  // As loud as a programme, and several notes at once must not crackle.
  for (let i = 0; i < n; i++) out.writeInt16LE(Math.round(Math.tanh(mix[i] * 2) * 32_000), 44 + i * 2);
  return out;
}
export function play(sound: Note[], wait = 0, up = 0): void {
  if (SILENT || !soundOn()) return;
  const name = createHash("sha1").update(JSON.stringify([sound, up])).digest("base64url").slice(0, 16) + ".wav";
  if (!done.has(name)) { done.add(name); screen.made(name, wav(sound, up), "audio/wav"); }
  screen.say({ play: [{ src: MADE + name, in: Math.max(0, Math.round(wait * 1000)) }] });
}

const TICK: Note[] = [["t", 1500, 1100, 0.04, 0.07]], TOCK: Note[] = [["t", 2100, 1500, 0.07, 0.12]];
export function useGameSounds(room: HostRoom | null, sounds: Sounds | null): void {
  const was = useRef<HostRoom | null>(null), playing = room?.phase === "playing", paused = !!room?.paused;
  useEffect(() => {
    const old = was.current;
    was.current = room;
    if (!room || !sounds || !old || room.game !== old.game) return;
    if (room.phase === "lobby") { if (old.phase === "lobby" && room.players.length > old.players.length) play(sounds.join); return; }
    if (room.phase !== "playing") return;
    if (old.phase !== "playing" || (old.finished && !room.finished)) return play(sounds.start);
    if (!room.view || !old.view) return;
    const cues: Cue[] = sounds.on(room.view, old.view, Date.now() - room.skew);
    for (const c of cues) { const [name, wait, up] = typeof c === "string" ? [c] : c; if (sounds.kit[name]) play(sounds.kit[name], wait, up); }
    if (room.finished && !old.finished && sounds.win) play(sounds.win, 0.15);
  }, [room, sounds]);
  useEffect(() => { if (paused || !room?.game) quiet(); }, [paused, room?.game]);
  const last = playing && !paused && !room!.finished && room!.view && sounds?.tick ? sounds.tick(room!.view) : 0, endsAt = room?.endsAt ?? null;
  useEffect(() => {
    if (!last || endsAt === null) return;
    let said = Infinity;
    const t = setInterval(() => {
      const left = Math.ceil((endsAt - Date.now()) / 1000);
      if (left > last || left < 1 || left >= said) return;
      said = left;
      play(left <= 3 ? TOCK : TICK);
    }, 100);
    return () => clearInterval(t);
  }, [last, endsAt]);
}
export function useGameMusic(room: HostRoom | null, sounds: Sounds | null): void {
  const on = useSoundOn(), tunes = useMusicOn();
  const playing = room?.phase === "playing", id = on && tunes && !SILENT && sounds && (playing || room?.phase === "lobby") ? room!.game : null;
  const loud = !room || !sounds || room.paused || room.short ? 0 : !playing || room.finished ? 0.5 : 0.3 * (room.view && sounds.music ? sounds.music(room.view) : 1);
  useEffect(() => { screen.say({ music: id ? { src: `/games/music/${id}.m4a`, loud } : null }); }, [id, loud]);
}
