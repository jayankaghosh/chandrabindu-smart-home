"use client";

import { useEffect, useRef, useState } from "react";
import type { Line } from "@/lib/games/halfShapes";
import { Clock, Face } from "../Parts";
import { buzz } from "../Front";
import type { PhoneGame } from "../types";
import { ASK, Cut, ends, praise, split } from "./Food";
import "./half.css";

/** The board: drag anywhere for a new line, or drag one of its ends. */
function Board({ foods, line, onLine, locked }: { foods: Parameters<typeof Cut>[0]["foods"]; line: Line | null; onLine: (l: Line) => void; locked: boolean }) {
  const drag = useRef<{ id: number; end: 0 | 1; keep: [number, number] } | null>(null);
  const at = (e: React.PointerEvent): [number, number] => { const b = e.currentTarget.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * 224 - 112, ((e.clientY - b.top) / b.height) * 224 - 112].map((n) => Math.round(Math.max(-112, Math.min(112, n)) * 10) / 10) as [number, number]; };
  const down = (e: React.PointerEvent) => {
    if (locked || drag.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = at(e), near = (x: number, y: number) => Math.hypot(p[0] - x, p[1] - y);
    const [a, b] = line ? [near(line[0], line[1]), near(line[2], line[3])] : [99, 99];
    drag.current = line && Math.min(a, b) < 24 ? { id: e.pointerId, end: a < b ? 0 : 1, keep: a < b ? [line[2], line[3]] : [line[0], line[1]] } : { id: e.pointerId, end: 1, keep: p };
  };
  const move = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    const p = at(e);
    if (Math.hypot(p[0] - g.keep[0], p[1] - g.keep[1]) > 14) onLine(g.end ? [...g.keep, ...p] : [...p, ...g.keep]);
  };
  const up = (e: React.PointerEvent) => { if (drag.current?.id === e.pointerId) drag.current = null; };
  const far = line && ends(line);
  return (
    <div className="hf-board hf-pad" style={{ position: "relative" }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <Cut foods={foods} line={null} z={224} />
      <svg viewBox="-112 -112 224 224" style={{ position: "absolute", inset: 0 }} aria-hidden>
        {far && line && <><line x1={far[0]} y1={far[1]} x2={far[2]} y2={far[3]} className="hf-knife" />{!locked && [[line[0], line[1]], [line[2], line[3]]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={9} fill="#ffd43a" stroke="#4a0f1c" strokeWidth={3} />)}</>}
      </svg>
    </div>
  );
}

const Phone: PhoneGame = ({ room, view: v, me, act }) => {
  const [line, setLine] = useState<Line | null>(null);
  useEffect(() => { setLine(null); if (v.step === "cut") buzz(60); }, [v.n, v.step]);
  const [title, ask] = ASK[v.ask], text = line || v.ask === "memory" ? ask : `${ask} Drag across it.`;
  const top = (t: string, s: string) => <div role="status" style={{ display: "flex", alignItems: "center", gap: 14, paddingRight: 50 }}><Face p={me} size={56} style={{ boxShadow: "0 0 0 4px #ffd43a" }} /><div style={{ minWidth: 0 }}><h1 style={{ fontSize: 24 }}>{t}</h1><p style={{ fontSize: 17, marginTop: 4 }}>{s}</p></div></div>;
  if (v.step === "end") return (
    <div className="gn ggp hf" style={{ justifyContent: "center", textAlign: "center" }}>
      <Face p={me} size={130} style={{ flex: "none", width: 130, height: 130, boxShadow: "0 0 0 6px #ffd43a" }} />
      <h1 style={{ marginTop: 24 }}>{v.solo ? `${v.average} out of 100` : v.place === 0 ? "The fairest of them all!" : `${v.average} out of 100`}</h1><p style={{ marginTop: 10 }}>Look at the TV for the scores.</p>
    </div>
  );
  if (v.step === "show") {
    const c = v.cut;
    return (
      <div className="gn ggp hf hf-work">
        {top(c ? praise(c.off) : "Too slow!", c ? `+${c.pts} points` : "No cut, no points")}
        <div className="hf-board hf-pad"><Cut foods={v.foods} line={c?.line ?? null} gap={11} z={224} className="hf-part" /></div>
        <div className="big" style={{ textAlign: "center", fontSize: c?.parts.length > 1 ? 26 : 36, marginTop: 20 }}>{c ? split(c.parts) : ""}</div>
        <div style={{ flex: 1, minHeight: 14 }} />
        {v.solo ? <button className="gg-act" onClick={() => act("next")}>{v.n === v.of ? "Results" : "Next one"}</button> : <p style={{ textAlign: "center" }}>{v.average} out of 100 so far</p>}
      </div>
    );
  }
  return (
    <div className="gn ggp hf hf-work">
      {top(title, v.sent ? "Done. No taking it back." : v.step === "look" ? "Remember it!" : text)}
      <Board foods={v.foods ?? []} line={v.sent ? v.line : line} onLine={setLine} locked={v.sent || v.step !== "cut"} />
      <div className="big" style={{ textAlign: "center", fontSize: 30, margin: "14px 0" }}><Clock endsAt={room.endsAt} /></div>
      <div style={{ flex: 1 }} />
      {v.step === "cut" && (v.sent ? <p style={{ textAlign: "center" }}>Waiting for the others to finish.</p> : <button className="gg-act" disabled={!line} onClick={() => { buzz(40); act("cut", line); }}>{line ? "Cut!" : "Draw a line"}</button>)}
    </div>
  );
};
export default Phone;
