"use client";

import { useEffect, useRef, useState } from "react";
import type { Cue, Note, Sounds } from "./notes";
import type { HostRoom } from "./types";

// Plays a game's sounds, and its tune, on the TV or desktop. Phones stay quiet: ten of them at once is a noise, not a sound.

const KEY = "games-sound", TUNES = "games-music", CHANGED = "games-sound";
export function soundOn(): boolean { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } }
function tunesOn(): boolean { try { return localStorage.getItem(TUNES) !== "off"; } catch { return true; } }
/** The tune alone. Without sound there is no tune either. */
export function setMusic(on: boolean): void {
  try { localStorage.setItem(TUNES, on ? "on" : "off"); } catch { /* only until the page is left */ }
  dispatchEvent(new Event(CHANGED));
}
export function setSound(on: boolean): void {
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* only until the page is left */ }
  if (!on) quiet();
  dispatchEvent(new Event(CHANGED));
}
export const useSoundOn = () => useKept(soundOn);
export const useMusicOn = () => useKept(tunesOn);
function useKept(kept: () => boolean): boolean {
  const [on, set] = useState(true);
  useEffect(() => { const read = () => set(kept()); read(); addEventListener(CHANGED, read); return () => removeEventListener(CHANGED, read); }, [kept]);
  return on;
}

let audio: AudioContext | null = null, out: AudioNode | null = null, noise: AudioBuffer | null = null;
function wake(): AudioContext | null {
  if (!soundOn()) return null;
  try {
    if (!audio) {
      const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Audio) return null;
      audio = new Audio();
      // As loud as a programme on the TV, and several sounds at once must not crackle.
      const gain = audio.createGain(), press = audio.createDynamicsCompressor();
      gain.gain.value = 2;
      gain.connect(press).connect(audio.destination);
      out = gain;
      noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (audio.state !== "running") void audio.resume().catch(() => {});
    return audio;
  } catch { return null; }
}
/** Everything stops, and what it took is given back. */
export function quiet(): void {
  void audio?.close().catch(() => {});
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  audio = out = noise = null;
}

export function play(sound: Note[], wait = 0, up = 0): void {
  const a = wake(), asked = Date.now();
  if (!a) return;
  if (a.state === "running") return notes(a, sound, wait, up);
  // It takes a moment to wake up. Before the first press a browser keeps it asleep, and saved up it would all come out at once.
  void a.resume().then(() => { const late = (Date.now() - asked) / 1000; if (late < 0.5 && a === audio) notes(a, sound, wait - late, up); }).catch(() => {});
}
function notes(a: AudioContext, sound: Note[], wait: number, up: number): void {
  const lift = 2 ** (up / 12);
  for (const [wave, from, to, length, loud, at = 0] of sound) {
    const t = a.currentTime + 0.01 + Math.max(0, wait) + at, g = a.createGain(), end = t + length;
    let src: AudioScheduledSourceNode;
    if (wave === "n") {
      const s = a.createBufferSource(), f = a.createBiquadFilter();
      s.buffer = noise; s.loop = true;
      f.type = "bandpass"; f.Q.value = 0.8;
      f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, end);
      s.connect(f).connect(g); src = s;
    } else {
      const o = a.createOscillator();
      o.type = wave === "s" ? "sine" : wave === "t" ? "triangle" : wave === "q" ? "square" : "sawtooth";
      o.frequency.setValueAtTime(from * lift, t); o.frequency.exponentialRampToValueAtTime(to * lift, end);
      o.connect(g); src = o;
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(loud, t + Math.min(0.012, length / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    g.connect(out!);
    src.onended = () => g.disconnect();
    src.start(t); src.stop(end + 0.02);
  }
}

const TICK: Note[] = [["t", 1500, 1100, 0.04, 0.07]], TOCK: Note[] = [["t", 2100, 1500, 0.07, 0.12]];

/** Listens to the room and plays what the running game says. */
export function useGameSounds(room: HostRoom | null, sounds: Sounds | null): void {
  const was = useRef<HostRoom | null>(null), playing = room?.phase === "playing", paused = !!room?.paused;
  useEffect(() => {
    const press = () => { if (audio && audio.state !== "running") wake(); };
    addEventListener("pointerdown", press); addEventListener("keydown", press);
    return () => { removeEventListener("pointerdown", press); removeEventListener("keydown", press); quiet(); };
  }, []);
  useEffect(() => {
    const old = was.current;
    was.current = room;
    if (!room || !sounds || !old || room.game !== old.game) return;
    if (room.phase === "lobby") { if (old.phase === "lobby" && room.players.length > old.players.length) play(sounds.join); return; }
    if (room.phase !== "playing") return;
    // Playing again starts from the last page of the game before.
    if (old.phase !== "playing" || (old.finished && !room.finished)) return play(sounds.start);
    if (!room.view || !old.view) return;
    const cues: Cue[] = sounds.on(room.view, old.view, Date.now() - room.skew);
    for (const c of cues) { const [name, wait, up] = typeof c === "string" ? [c] : c; if (sounds.kit[name]) play(sounds.kit[name], wait, up); }
    if (room.finished && !old.finished && sounds.win) play(sounds.win, 0.15);
  }, [room, sounds]);
  // What was still to come belongs to a game that is held or over.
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

/** The game's tune, round and round: fuller while people join, soft under the game, and gone while it is held. */
export function useGameMusic(room: HostRoom | null, sounds: Sounds | null): void {
  const on = useSoundOn(), tunes = useMusicOn();
  const playing = room?.phase === "playing", id = on && tunes && sounds && (playing || room?.phase === "lobby") ? room!.game : null;
  const loud = !room || !sounds || room.paused || room.short ? 0 : !playing || room.finished ? 0.5 : 0.3 * (room.view && sounds.music ? sounds.music(room.view) : 1);
  const level = useRef(loud);
  level.current = loud;
  useEffect(() => {
    if (!id) return;
    const a = new Audio(`/games/music/${id}.m4a`);
    a.loop = true; a.volume = 0;
    // Before the first press a browser refuses to play, and a TV put on another app must not go on playing.
    const go = () => { if (level.current && !document.hidden) void a.play().catch(() => {}); else if (document.hidden) a.pause(); };
    const fade = setInterval(() => {
      const to = level.current, by = to - a.volume;
      if (by) a.volume = Math.abs(by) < 0.03 ? to : a.volume + Math.sign(by) * 0.03;
      if (!to && !a.volume && !a.paused) a.pause();
      else if (to && a.paused && !a.error) go();
    }, 100);
    document.addEventListener("visibilitychange", go);
    return () => { clearInterval(fade); document.removeEventListener("visibilitychange", go); a.pause(); a.removeAttribute("src"); a.load(); };
  }, [id]);
}
