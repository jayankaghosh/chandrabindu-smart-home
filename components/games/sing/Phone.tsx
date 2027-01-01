"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FITS, near } from "@/lib/games/sing";
import { Face } from "../Parts";
import { buzz } from "../Front";
import type { PhoneGame } from "../types";
import { came, Dots, secs } from "./Bits";
import { pitch } from "./pitch";
import "./sing.css";

const EVERY = 85;
interface Ear { ctx: AudioContext; stream: MediaStream; hear: AnalyserNode }

/** The microphone, on only while this phone's owner is up. Nothing is recorded: each moment becomes one number. */
function useEar() {
  const ear = useRef<Ear | null>(null), [on, setOn] = useState(false), [wrong, setWrong] = useState<string | null>(null), opening = useRef(false);
  const close = useCallback(() => {
    ear.current?.stream.getTracks().forEach((t) => t.stop());
    void ear.current?.ctx.close().catch(() => {});
    ear.current = null;
    setOn(false);
  }, []);
  /** Has to be called by a tap: a phone keeps sound asleep until then. */
  const open = useCallback(async () => {
    if (ear.current || opening.current) return !!ear.current;
    if (!navigator.mediaDevices) { setWrong("This page can't use the microphone. Scan the code on the TV again with your camera."); return false; }
    opening.current = true;
    setWrong(null);
    const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext, ctx = new Audio();
    try {
      void ctx.resume();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const hear = ctx.createAnalyser();
      hear.fftSize = 2048;
      ctx.createMediaStreamSource(stream).connect(hear);
      ear.current = { ctx, stream, hear };
      setOn(true);
      return true;
    } catch {
      void ctx.close().catch(() => {});
      setWrong("The microphone is off for this page. Allow it in the browser's settings for this page, then try again.");
      return false;
    } finally { opening.current = false; }
  }, []);
  useEffect(() => close, [close]);
  return { ear, on, open, close, wrong };
}

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const soon = v.step === "next" && v.ahead === 0, mine = v.mine && v.step === "sing", { ear, on, open, close, wrong } = useEar();
  const [note, setNote] = useState<number | null>(null);
  useEffect(() => { if (soon) buzz([200, 100, 200, 100, 300]); }, [soon]);
  useEffect(() => { if (!soon && !mine) close(); }, [soon, mine, close]);

  const tell = useRef(act), t0 = useRef(v.t0);
  tell.current = act; t0.current = v.t0;
  const held = room.paused || room.away;
  useEffect(() => {
    if (!mine || !on || held) return;
    const e = ear.current!, x = new Float32Array(e.hear.fftSize), last: (number | null)[] = [];
    // Nobody touches the phone while singing, and one that falls asleep hears nothing.
    let lock: { release(): Promise<void> } | undefined, over = false;
    void (navigator as unknown as { wakeLock?: { request(t: "screen"): Promise<typeof lock> } }).wakeLock?.request("screen").then((l) => { if (over) void l?.release(); else lock = l; }).catch(() => {});
    let sent = 0;
    const t = setInterval(() => {
      if (e.ctx.state !== "running") void e.ctx.resume().catch(() => {});
      e.hear.getFloatTimeDomainData(x);
      last.push(pitch(x, e.ctx.sampleRate));
      if (last.length > 5) last.shift();
      const now = Date.now();
      if (now - sent < EVERY) return;
      // The middle one of the last few: a single wrong reading is never sent.
      const sung = last.filter((n): n is number => n !== null).sort((a, b) => a - b), m = sung.length * 2 > last.length ? +sung[sung.length >> 1].toFixed(2) : null;
      sent = now;
      setNote(m);
      if (now - room.skew >= t0.current) tell.current("sing", { t: now - room.skew, m });
    }, 17);
    return () => { over = true; clearInterval(t); void lock?.release().catch(() => {}); };
  }, [mine, on, held, ear, room.skew]);

  const head = (t: string, s: string) => <div style={{ display: "flex", alignItems: "center", gap: 14, paddingRight: 60 }}><Face p={me} size={60} style={{ boxShadow: "0 0 0 4px #ffc13d" }} /><div role="status" style={{ minWidth: 0 }}><h1 style={{ fontSize: 26 }}>{t}</h1><p style={{ fontSize: 18 }}>{s}</p></div></div>;
  const bad = wrong && <p role="alert" style={{ padding: "12px 16px", borderRadius: 16, background: "#fff", color: "#9b1c06", fontSize: 18, marginBottom: 14 }}>{wrong}</p>;

  if (mine) {
    const hole: number = v.course[Math.min(v.n, v.course.length - 1)], s = note === null ? null : near(note, hole), off = s === null ? 0 : s - hole, yes = s !== null && Math.abs(off) <= FITS;
    return (
      <div className="gn ggp sg">
        {head(`Sing, ${me.name}`, "Hold the phone near you, and watch the TV")}
        <div className="sg-dial">
          <div className={`sg-want ${yes ? "yes" : ""}`} />
          {s !== null && <div className="sg-me" style={{ transform: `translateY(${Math.max(-120, Math.min(120, -off * 30)).toFixed(0)}px)` }} />}
          <div className={`sg-say ${off < 0 ? "up" : ""}`}>{!on ? "" : s === null ? "Sing a note" : yes ? "That's it, hold it!" : off < 0 ? "Higher" : "Lower"}</div>
        </div>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 16 }}><Dots of={v.course.length} n={v.n} /></div>
        {bad}
        {!on ? <button className="gg-act" onClick={() => void open()}>Turn the microphone on</button> : <button className="gg-act soft" style={{ fontSize: 20, minHeight: 56 }} onClick={() => act("stop")}>I give up</button>}
      </div>
    );
  }
  if (soon) {
    return (
      <div className="gn ggp sg sg-up">
        {head(`You're up, ${me.name}!`, "The TV plays the first note, then it's you")}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", gap: 14 }}><h1 style={{ fontSize: 42 }}>Ready to sing?</h1><p>Your phone asks to use the microphone. It only listens for how high you sing, and nothing is recorded.</p></div>
        {bad}
        <button className="gg-act" style={{ minHeight: 84, fontSize: 30 }} onClick={async () => { if (await open()) act("go"); }}>I&rsquo;m ready</button>
        {!v.last && <button className="gg-act soft" style={{ marginTop: 14, fontSize: 19 }} onClick={() => act("later")}>Not yet, move me to the end</button>}
      </div>
    );
  }
  const before = v.ahead === 0 ? v.now : null;
  const title = v.step === "end" || v.ahead < 0 ? (v.best === null ? (v.step === "end" ? "That's the end" : "You're out of the queue") : v.best.ms !== null ? `${v.step === "end" && v.place === 0 ? "First, in" : "You took"} ${secs(v.best.ms)}` : `You got through ${came(v.best)}`)
    : before ? `You're on after ${who(before).name}` : `${v.ahead} ${v.ahead === 1 ? "turn" : "turns"} before yours`;
  const text = v.step === "end" ? "Look at the TV for the times." : v.ahead < 0 ? "Now hush: the phone hears you too." : "Hush while the others sing. This page flashes when it's you.";
  return (
    <div className="gn ggp sg">
      <div role="status" style={{ paddingRight: 60 }}><h1>{title}</h1><p style={{ marginTop: 10 }}>{text}</p></div>
      <div style={{ display: "grid", gap: 9, margin: "22px auto 0" }}>
        {v.list.map((x: { id: string; best: { ms: number | null; n: number } | null }) => {
          const own = x.id === me.id, p = who(x.id), say = v.now === x.id ? "Singing" : v.step === "next" && v.next === x.id ? "Next" : x.best ? came(x.best) : "Waiting";
          return <div key={x.id} className={`gg-line ${own ? "on" : ""}`} style={{ fontSize: 20 }}><Face p={p} size={46} style={{ boxShadow: "0 0 0 3px #fff" }} /><span className="gg-cut" style={{ flex: 1 }}>{own ? `You, ${p.name}` : p.name}</span><span style={{ fontSize: 18 }}>{say}</span></div>;
        })}
      </div>
      <div style={{ flex: 1, minHeight: 18 }} />
      {v.ahead >= 0 && !v.last && v.step !== "end" && <button className="gg-act soft" style={{ fontSize: 20 }} onClick={() => act("later")}>Move me to the end</button>}
    </div>
  );
};
export default Phone;
