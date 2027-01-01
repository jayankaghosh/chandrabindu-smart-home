"use client";

import { useEffect, useRef, useState } from "react";

export type Colour = "red" | "green" | "yellow" | "blue";
export type Place = number | null;
export interface Seat { id: string; colour: Colour; at: Place[] }
export const COLOURS: Colour[] = ["red", "green", "yellow", "blue"];

// The board is 15 squares of 42 inside an 18 frame.
const line = (n: number, f: (i: number) => [number, number]) => Array.from({ length: n }, (_, i) => f(i));
const TRACK: [number, number][] = [
  ...line(5, (i) => [i + 1, 6]), ...line(6, (i) => [6, 5 - i]), [7, 0], ...line(6, (i) => [8, i]), ...line(6, (i) => [9 + i, 6]), [14, 7],
  ...line(6, (i) => [14 - i, 8]), ...line(6, (i) => [8, 9 + i]), [7, 14], ...line(6, (i) => [6, 14 - i]), ...line(6, (i) => [5 - i, 8]), [0, 7], [0, 6],
];
const HOMEWARD: Record<Colour, [number, number][]> = { red: line(5, (i) => [i + 1, 7]), green: line(5, (i) => [7, i + 1]), yellow: line(5, (i) => [13 - i, 7]), blue: line(5, (i) => [7, 13 - i]) };
const YARD: Record<Colour, [number, number]> = { red: [0, 0], green: [9, 0], yellow: [9, 9], blue: [0, 9] };
const MIDDLE: Record<Colour, [number, number]> = { red: [276, 315], green: [315, 276], yellow: [354, 315], blue: [315, 354] };
export function spot(colour: Colour, token: number, at: Place): [number, number] {
  if (at === null) return [(YARD[colour][0] + (token % 2 ? 4.25 : 1.75)) * 42, (YARD[colour][1] + (token > 1 ? 4.25 : 1.75)) * 42];
  if (at === 56) return [MIDDLE[colour][0] + (token % 2 ? 9 : -9), MIDDLE[colour][1] + (token > 1 ? 9 : -9)];
  const [x, y] = at > 50 ? HOMEWARD[colour][at - 51] : TRACK[(COLOURS.indexOf(colour) * 13 + at) % 52];
  return [x * 42 + 21, y * 42 + 21];
}

/** Where to draw every token: the one that moved walks there square by square, and only then does the captured one go. */
export function useWalk(now: Seat[], rolls: number, moved: { id: string; token: number; from: Place; to: number } | null): Seat[] {
  const [shown, setShown] = useState(now);
  const done = useRef(moved ? rolls : 0);
  const latest = useRef(now);
  latest.current = now;
  const key = moved ? rolls : 0;
  useEffect(() => {
    if (!moved || done.current === key) { setShown(latest.current); return; }
    let at = moved.from === null ? 0 : moved.from + 1;
    const step = () => {
      if (at >= moved.to) { done.current = key; setShown(latest.current); clearInterval(t); return; }
      const here = at++;
      setShown((all) => all.map((s) => (s.id === moved.id ? { ...s, at: s.at.map((x, i) => (i === moved.token ? here : x)) } : s)));
    };
    const t = setInterval(step, 140);
    step();
    return () => clearInterval(t);
    // `moved` is a new object in every message; `key` says when it is a new move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, now.length]);
  return shown;
}

export const SIZE = 666;

export function Board({ all, can, turn, style }: { all: Seat[]; can: number[]; turn: string; style?: React.CSSProperties }) {
  const crowd: Record<string, number> = {}, order: Record<string, number> = {};
  const tokens = all.flatMap((s) => s.at.map((at, i) => ({ s, i, at, p: spot(s.colour, i, at) })));
  for (const t of tokens) crowd[String(t.p)] = (crowd[String(t.p)] ?? 0) + 1;
  return (
    <div style={{ position: "relative", width: SIZE, height: SIZE, ...style }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/games/ludo/board.webp" alt="The Ludo board" width={SIZE} height={SIZE} style={{ position: "absolute" }} />
      {tokens.map(({ s, i, at, p }) => {
        const k = String(p), n = crowd[k], me = (order[k] = (order[k] ?? 0) + 1) - 1, on = s.id === turn && can.includes(i);
        const x = p[0] + 18 - 22 + (n > 1 ? (me - (n - 1) / 2) * Math.min(14, 30 / n) : 0), y = p[1] + 18 - 30;
        return (
          <div key={s.colour + i} className={`ld-token ${on ? "can" : ""} ${at === null ? "far" : ""}`} style={{ transform: `translate(${x}px, ${y}px) scale(${n > 1 || at === 56 ? 0.8 : 1})`, zIndex: Math.round(p[1]) + (on ? 700 : 0) }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/games/ludo/${s.colour}.webp`} alt="" />
          </div>
        );
      })}
    </div>
  );
}
