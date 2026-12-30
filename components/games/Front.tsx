"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Footprints, Sofa, Timer, Users } from "lucide-react";
import { gameInfo, playersText } from "@/lib/games/catalog";
import type { Level } from "@/lib/games/engine";
import { Face, listNames, QrCode, typed } from "./Parts";
import { Wave } from "./Wave";
import type { HostPerson, Person, Qr } from "./types";

// The pieces of a game's pages on the TV that say the same thing in every game. Colours and letters come from the game's
// own css (the --variables of .gg in games.css), so each still looks like itself.

/** Who is in, and whether the game can start. */
export function seats(people: HostPerson[], min: number, max: number | null) {
  const n = people.filter((p) => !p.out).length, more = Math.max(0, min - n), full = max !== null && n >= max;
  const asked = people.filter((p) => !p.out && p.asked).map((p) => p.name);
  const note = asked.length ? `Waiting for ${asked.length > 3 ? `${asked.length} people` : listNames(asked)} to say they are 18 or older.` : full ? "Everyone fits, and nobody else does." : more ? `${n ? `${n} in.` : "Nobody yet."} ${more} more and you can start.`
    : max === null ? `${n} ${n === 1 ? "is" : "are"} in. Room for everyone else too.` : `${n} ${n === 1 ? "is" : "are"} in. ${max - n} more can still join.`;
  return { n, more, full, note, ready: !more && !asked.length && (max === null || n <= max) };
}

export function Facts({ id, style }: { id: string; style?: CSSProperties }) {
  const g = gameInfo(id)!;
  const Place = g.place === "couch" ? Sofa : Footprints;
  return (
    <div className="gg-facts" style={style}>
      <span><Users size={32} aria-hidden />{playersText(g)}</span>
      <span><Place size={32} aria-hidden />{g.place === "couch" ? "On the couch" : "On your feet"}</span>
      <span><Timer size={32} aria-hidden />{g.minutes} minutes</span>
    </div>
  );
}

export function StartButtons({ onStart, onHow, style }: { onStart: () => void; onHow: () => void; style?: CSSProperties }) {
  return <div className="gg-row" style={style}><button className="gg-btn go" data-first onClick={onStart}>Start Game</button><button className="gg-btn" onClick={onHow}>How to Play</button></div>;
}

export function EndButtons({ onAgain, onMore, onOther, style }: { onAgain: () => void; onMore: () => void; onOther: () => void; style?: CSSProperties }) {
  return <div className="gg-row" style={style}><button className="gg-btn go" data-first onClick={onAgain}>Play again</button><button className="gg-btn" onClick={onMore}>Add players</button><button className="gg-btn" onClick={onOther}>Another game</button></div>;
}

const LEVEL = "games-level";
/** How hard it should be, remembered on this screen for every game. */
export function useLevel(): [Level, (l: Level) => void] {
  const [level, set] = useState<Level>("hard");
  useEffect(() => { try { if (localStorage.getItem(LEVEL) === "easy") set("easy"); } catch { /* no storage: tricky */ } }, []);
  return [level, (l) => { set(l); try { localStorage.setItem(LEVEL, l); } catch { /* not kept */ } }];
}
/** A row of choices for a lobby, with what the chosen one means under it. */
export function Choices({ of, on, onPick, style }: { of: Record<string, [string, string]>; on: string; onPick: (k: string) => void; style?: CSSProperties }) {
  return (
    <div style={{ fontSize: 22, ...style }}>
      <div className="gg-row" style={{ gap: 12 }}>{Object.entries(of).map(([k, [name]]) => <button key={k} className="gg-btn pick" aria-pressed={on === k} onClick={() => onPick(k)} style={{ minHeight: 54 }}>{name}</button>)}</div>
      <div role="status" style={{ marginTop: 10 }}>{of[on]?.[1]}</div>
    </div>
  );
}
export const levels = (say: Record<Level, string>): Record<Level, [string, string]> => ({ easy: ["Relaxed", say.easy], hard: ["Tricky", say.hard] });
/** The level, for a lobby. `say` is what each one means in this game. */
export const LevelPick = ({ level, onPick, say, style }: { level: Level; onPick: (l: Level) => void; say: Record<Level, string>; style?: CSSProperties }) => <Choices of={levels(say)} on={level} onPick={(l) => onPick(l as Level)} style={style} />;

/** The code to scan, and what to type when a camera won't read it. */
export function JoinCard({ qr, size = 280, title = "Scan to join", foot, className = "", style }: { qr: Qr | null; size?: number; title?: string; foot?: string; className?: string; style?: CSSProperties }) {
  return (
    <div className={`gg-join ${className}`} style={style}>
      <h2 style={{ fontSize: 34 }}>{title}</h2>
      <div style={{ display: "flex", justifyContent: "center", margin: "14px 0" }}><QrCode qr={qr} size={size} /></div>
      <div style={{ fontSize: 21, lineHeight: 1.35 }}>Or open {typed(qr)}<br />and type <b style={{ fontSize: 25 }}>{qr?.code}</b>{foot && <><br />{foot}</>}</div>
    </div>
  );
}

/** Everyone who joined. OK on a face lets them sit out or takes them off the list. */
export function Crowd({ people, onTap, size, room, card, style }: { people: HostPerson[]; onTap: (p: HostPerson) => void; size: number; room: boolean; card?: (p: HostPerson | null, face: ReactNode) => ReactNode; style?: CSSProperties }) {
  const plain = (p: HostPerson | null, face: ReactNode) => <>{face}<span className="gg-name" style={{ maxWidth: size + 26, fontSize: size < 90 ? 20 : 24 }}>{p?.name ?? ""}</span></>;
  const draw = card ?? plain;
  return (
    <div className="gg-crowd" style={style}>
      {people.map((p) => (
        <button key={p.id} className="gg-seat" onClick={() => onTap(p)} aria-label={`${p.name}${p.out ? ", sitting out" : ""}`} style={{ opacity: p.out || !p.on ? 0.55 : 1 }}>
          {draw(p, <span style={{ position: "relative", display: "inline-flex" }}><Face p={p} size={size} style={{ boxShadow: "0 0 0 6px var(--ring)" }} />{p.out && <span className="gg-out">Sitting out</span>}<Wave p={p} /></span>)}
        </button>
      ))}
      {room && <div className="gg-seat">{draw(null, <span className="gg-free" style={{ width: size, height: size }}>You?</span>)}</div>}
    </div>
  );
}

/** Four cards that explain a game, and what counts. */
export function HowTo({ className, steps, foot, onStart }: { className: string; steps: { t: string; d: string; pic: ReactNode }[]; foot: string; onStart: () => void }) {
  return (
    <div className={`gg ${className}`} style={{ padding: "44px 48px 36px", display: "flex", flexDirection: "column", gap: 22 }}>
      <h1 style={{ fontSize: 50 }}>How to Play</h1>
      <div style={{ flex: 1, display: "flex", gap: 18 }}>
        {steps.map((s) => (
          <div key={s.t} className="gg-card" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <div className="gg-pic">{s.pic}</div>
            <div style={{ padding: 22 }}><h2 style={{ fontSize: 30 }}>{s.t}</h2><p style={{ margin: "12px 0 0", fontSize: 22, lineHeight: 1.35 }}>{s.d}</p></div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 40, fontSize: 23, lineHeight: 1.35 }}>{foot}<button className="gg-btn go" data-first onClick={onStart}>Start Game</button></div>
    </div>
  );
}

export interface Line { p: Person; n: ReactNode; on?: boolean; sub?: ReactNode }
/** A list of players with a number or word at the end. */
export function Lines({ rows, size = 50, style }: { rows: Line[]; size?: number; style?: CSSProperties }) {
  return (
    <div style={{ display: "grid", gap: 8, ...style }}>
      {rows.map((r) => (
        <div key={r.p.id} className={`gg-line ${r.on ? "on" : ""}`} style={{ fontSize: size * 0.48 }}>
          <Face p={r.p} size={size} style={{ boxShadow: "0 0 0 3px var(--ring)" }} />
          <span style={{ flex: 1, minWidth: 0 }}><span className="gg-cut">{r.p.name}</span>{r.sub && <span className="gg-cut" style={{ fontSize: "0.8em", opacity: 0.85 }}>{r.sub}</span>}</span>
          <span className="big">{r.n}</span>
        </div>
      ))}
    </div>
  );
}

export const Pic = ({ src, z, style }: { src: string; z: number; style?: CSSProperties }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={`/games/${src}.webp`} alt="" width={z} height={z} style={{ flex: "none", ...style }} />
);
export const buzz = (ms: number | number[]) => { try { navigator.vibrate?.(ms); } catch { /* not on this phone */ } };
