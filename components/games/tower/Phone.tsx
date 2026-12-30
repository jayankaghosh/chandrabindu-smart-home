"use client";

import { useEffect, useRef } from "react";
import { Face } from "../Parts";
import { buzz } from "../Front";
import type { PhoneGame } from "../types";
import "./tower.css";

const floors = (n: number) => `${n} ${n === 1 ? "floor" : "floors"}`;

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const soon = v.step === "next" && v.ahead === 0;
  useEffect(() => { if (soon) buzz([200, 100, 200, 100, 300]); }, [soon]);
  // A second finger, or a bounce, isn't a second drop: the next block needs a moment to appear.
  const last = useRef(0);
  const head = (t: string, s: string) => <div style={{ display: "flex", alignItems: "center", gap: 14 }}><Face p={me} size={62} style={{ boxShadow: "0 0 0 4px #f5ad38" }} /><div role="status" style={{ minWidth: 0 }}><h1 style={{ fontSize: 25 }}>{t}</h1><p style={{ fontSize: 18 }}>{s}</p></div></div>;

  if (v.mine && v.step === "build") {
    const more = v.beat ? v.beat.floors - v.floors + 1 : 0;
    return (
      <div className="gn ggp tw">
        {head(`Your turn, ${me.name}`, "Watch the TV, not this")}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: 24 }}>
          <div><span className="big" style={{ fontSize: 72 }}>{v.floors}</span><span style={{ fontSize: 20, marginLeft: 10 }}>{v.floors === 1 ? "floor" : "floors"}</span></div>
          {v.beat && <div style={{ fontSize: 19, textAlign: "right", lineHeight: 1.35 }}>{more > 0 ? <>Beat {who(v.beat.id).name}:<br />{more} more</> : "You're in the lead!"}</div>}
        </div>
        <button className="tw-drop" onPointerDown={() => { const t = Date.now(); if (t - last.current < 200) return; last.current = t; buzz(25); act("drop", t - room.skew); }}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") act("drop", Date.now() - room.skew); }}>Drop</button>
      </div>
    );
  }
  if (soon) {
    return (
      <div className="gn ggp tw tw-you">
        {head(`You're up, ${me.name}!`, v.tie ? "One last turn to break the tie" : "Eyes on the TV")}
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center" }}><h1 style={{ fontSize: 46 }}>Get ready to tap</h1></div>
        <button className="gg-act" style={{ minHeight: 88, fontSize: 32 }} onClick={() => act("go")}>I&rsquo;m ready</button>
        {!v.last && <button className="gg-act soft" style={{ marginTop: 14, fontFamily: "Figtree", fontSize: 19 }} onClick={() => act("later")}>Not yet, move me to the end</button>}
      </div>
    );
  }
  const before = v.ahead === 0 ? v.now : null;
  const title = v.step === "end" ? (v.place === 0 && v.best ? "Top of the tower!" : v.best === null ? "That's the end" : `You built ${floors(v.best)}`)
    : v.ahead < 0 ? (v.best === null ? "You're out of the queue" : `You built ${floors(v.best)}`) : before ? `You're on after ${who(before).name}` : `${v.ahead} ${v.ahead === 1 ? "turn" : "turns"} before yours`;
  const text = v.step === "end" ? "Look at the TV for the scores." : v.ahead < 0 ? "Now you get to watch the others miss." : "Watch the TV. We'll make this page flash when it's you.";
  const need = v.beat && v.step !== "end" && v.ahead >= 0 && (v.best ?? 0) <= v.beat.floors;
  return (
    <div className="gn ggp tw">
      <div role="status"><h1>{title}</h1><p style={{ marginTop: 10 }}>{text}</p></div>
      <div style={{ display: "grid", gap: 9, margin: "22px auto 0" }}>
        {v.list.map((x: { id: string; best: number | null }) => {
          const mine = x.id === me.id, p = who(x.id), say = v.now === x.id && v.step === "build" ? "Building" : v.step === "next" && v.next === x.id ? "Next" : x.best !== null ? floors(x.best) : "Waiting";
          return <div key={x.id} className={`gg-line ${mine ? "on" : ""}`} style={{ fontSize: 20 }}><Face p={p} size={46} style={{ boxShadow: "0 0 0 3px #fff" }} /><span className="gg-cut" style={{ flex: 1 }}>{mine ? `You, ${p.name}` : p.name}</span><span style={{ fontSize: 18 }}>{say}</span></div>;
        })}
      </div>
      <div style={{ flex: 1, minHeight: 18 }} />
      {need && <div className="gg-line" style={{ justifyContent: "center", padding: 12, marginBottom: 14, fontSize: 19 }}>{floors(v.beat.floors + 1)} would put you first</div>}
      {v.ahead >= 0 && !v.last && v.step !== "end" && <button className="gg-act soft" style={{ fontFamily: "Figtree", fontSize: 20, fontWeight: 700 }} onClick={() => act("later")}>Move me to the end</button>}
    </div>
  );
};
export default Phone;
