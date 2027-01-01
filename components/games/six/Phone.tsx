"use client";

import { useEffect, useRef } from "react";
import { ArrowUp, ArrowUpLeft, ArrowUpRight } from "lucide-react";
import { Face } from "../Parts";
import { buzz } from "../Front";
import type { PhoneGame } from "../types";
import { Dots, runs } from "./Bits";
import "./six.css";

const WAYS = [[-1, "Left", ArrowUpLeft], [0, "Straight", ArrowUp], [1, "Right", ArrowUpRight]] as const;
const SAY = (h: { how: string; out: string | null; runs: number }) => (h.out === "bowled" ? "Bowled!" : h.out ? "Caught!" : h.how === "missed" ? "Missed" : h.how === "left" ? "Left alone" : h.runs === 6 ? "Six! Perfect" : h.runs === 4 ? "Four!" : h.runs ? runs(h.runs) : "Straight to a fielder");

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const soon = v.step === "next" && v.ahead === 0, hit = v.mine ? v.hit : null, last = useRef(0);
  useEffect(() => { if (soon) buzz([200, 100, 200, 100, 300]); }, [soon]);
  useEffect(() => { if (hit) buzz(hit.out ? [300] : hit.runs === 6 ? [60, 40, 60, 40, 160] : 40); }, [v.ball, !!hit]); // eslint-disable-line react-hooks/exhaustive-deps
  // Where and when, in one touch. A second finger isn't a second swing.
  const swing = (dir: number) => { const t = Date.now(); if (t - last.current < 250) return; last.current = t; buzz(20); act("swing", { at: t - room.skew, dir }); };
  const keys = useRef(swing);
  keys.current = v.mine ? swing : () => {};
  // On a laptop, the arrow keys.
  useEffect(() => {
    const press = (e: KeyboardEvent) => { const d = { ArrowLeft: -1, ArrowUp: 0, ArrowRight: 1 }[e.key]; if (d !== undefined && !e.repeat) keys.current(d); };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
  const head = (t: string, s: string) => <div style={{ display: "flex", alignItems: "center", gap: 14, paddingRight: 56 }}><Face p={me} size={62} style={{ boxShadow: "0 0 0 4px #fff" }} /><div role="status" style={{ minWidth: 0 }}><h1 style={{ fontSize: 27 }}>{t}</h1><p style={{ fontSize: 18 }}>{s}</p></div></div>;

  if (v.mine) {
    const off = hit?.swung && Math.abs(hit.off) > 11 ? `${Math.abs(hit.off)} ms too ${hit.off < 0 ? "early" : "late"}` : "";
    return (
      <div className="gn ggp sx sx-bat">
        {head(hit ? SAY(hit) : `You're batting, ${me.name}`, hit ? off || (hit.swung ? "Right on time" : "Next ball coming") : "Watch the TV, press here")}
        <div className="gg-line" style={{ marginTop: 14, padding: "8px 14px", justifyContent: "space-between" }}><span className="big" style={{ fontSize: 44 }}>{v.team ? v.team.runs : v.runs}</span><span style={{ fontSize: 17, textAlign: "right" }}>{v.togo} {v.togo === 1 ? "ball" : "balls"} {v.team ? "of yours" : "to go"}, {v.lives} {v.lives === 1 ? "wicket" : "wickets"} left{v.beat && <><br />{v.beat.runs >= v.runs ? `${v.beat.runs - v.runs + 1} to beat ${who(v.beat.id).name}` : "You're in the lead!"}</>}</span></div>
        <div className="sx-pad">
          {WAYS.map(([d, name, Icon]) => <button key={d} onPointerDown={() => swing(d)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") swing(d); }}><Icon size={58} strokeWidth={3.2} aria-hidden />{name}</button>)}
        </div>
      </div>
    );
  }
  if (soon) {
    return (
      <div className="gn ggp sx plain sx-up">
        {head(`You're in, ${me.name}!`, v.tie ? "A super over, for the win" : "Eyes on the TV")}
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center" }}><h1 style={{ fontSize: 46 }}>Pads on, bat up</h1></div>
        <button className="gg-act" style={{ minHeight: 88, fontSize: 32 }} onClick={() => act("go")}>I&rsquo;m ready</button>
        {!v.last && <button className="gg-act soft" style={{ marginTop: 14, fontFamily: "Outfit", fontSize: 19, fontWeight: 700 }} onClick={() => act("later")}>Not yet, move me to the end</button>}
      </div>
    );
  }
  const before = v.ahead === 0 ? v.now : null;
  const title = v.step === "end" ? (v.place === 0 && v.best ? "Player of the match!" : v.best === null ? "That's the end" : `You made ${runs(v.best)}`)
    : v.ahead < 0 ? (v.best === null ? "You're not batting" : `You made ${runs(v.best)}`) : before ? `You're in after ${who(before).name}` : `${v.ahead} ${v.ahead === 1 ? "turn" : "turns"} before yours`;
  const text = v.step === "end" ? "Look at the TV for the scores." : v.ahead < 0 ? "Now you get to shout advice." : "Watch the TV. We'll make this page flash when it's you.";
  return (
    <div className="gn ggp sx plain">
      <div role="status"><h1 style={{ paddingRight: 56 }}>{title}</h1><p style={{ marginTop: 8 }}>{text}</p></div>
      {v.now && v.marks.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 16 }}><Dots marks={v.marks} /></div>}
      <div style={{ display: "grid", gap: 9, margin: "20px auto 0" }}>
        {v.list.map((x: { id: string; best: number | null }) => {
          const mine = x.id === me.id, p = who(x.id), say = v.now === x.id ? "Batting" : v.step === "next" && v.next === x.id ? "Next" : x.best !== null ? runs(x.best) : "Waiting";
          return <div key={x.id} className={`gg-line ${mine ? "on" : ""}`} style={{ fontSize: 20 }}><Face p={p} size={46} style={{ boxShadow: "0 0 0 3px #fff" }} /><span className="gg-cut" style={{ flex: 1 }}>{mine ? `You, ${p.name}` : p.name}</span><span style={{ fontSize: 18 }}>{say}</span></div>;
        })}
      </div>
      <div style={{ flex: 1, minHeight: 18 }} />
      {v.ahead >= 0 && !v.last && v.step !== "end" && <button className="gg-act soft" style={{ fontFamily: "Outfit", fontSize: 20, fontWeight: 700 }} onClick={() => act("later")}>Move me to the end</button>}
    </div>
  );
};
export default Phone;
