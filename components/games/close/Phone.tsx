"use client";

import { useEffect, useState } from "react";
import { Clock, Face } from "../Parts";
import { buzz } from "../Front";
import type { PhoneGame } from "../types";
import { Lens } from "./Lens";
import "./close.css";

const Phone: PhoneGame = ({ room, view: v, me, act }) => {
  const [text, setText] = useState("");
  useEffect(() => setText(""), [v.n]);
  useEffect(() => { if (v.got) buzz([40, 40, 120]); }, [v.got]);
  const big = (title: string, say: string) => <div className="gn ggp cl clp" style={{ alignItems: "center", justifyContent: "center", textAlign: "center", gap: 18 }}><Face p={me} size={150} style={{ boxShadow: "0 0 0 8px #fff" }} /><h1 role="status">{title}</h1><p>{say}</p></div>;
  if (v.step === "end") return big(v.place === 1 && v.score ? "You win!" : `${v.score} points`, "Look at the TV for the scores.");
  if (v.step === "shown") return big(`It was ${v.name}`, v.got ? `Plus ${v.got}. ${v.score} in all.` : `Nothing this time. ${v.score} in all.`);
  if (v.step === "cat") return big(v.cat, `Picture ${v.n} is coming up.`);
  if (v.got) return big(v.first ? "First!" : "You got it!", `Plus ${v.got}. Look smug, say nothing.`);
  const send = () => { const t = text.trim(); if (t) { act("guess", t); setText(""); } };
  return (
    <div className="gn ggp cl clp">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14 }}><h1>{v.cat}</h1><span className="big" style={{ fontSize: 30 }}><Clock endsAt={room.endsAt} /></span></div>
      <div style={{ display: "flex", justifyContent: "center", marginTop: 14 }}><Lens photo={v.photo} level={v.level} z={190} /></div>
      <p style={{ textAlign: "center", marginTop: 12, minHeight: 26 }}>{v.hint ? <>Hint {v.level}: <b>{v.hint}</b></> : `No hint yet. ${v.bonus ? "4 points, 5 if you're first." : "Still 4 points."}`}</p>
      <form onSubmit={(e) => { e.preventDefault(); send(); }} style={{ marginTop: 12 }}>
        <input type="text" aria-label="Your guess" placeholder="It looks like..." value={text} maxLength={40} autoComplete="off" enterKeyHint="send" onChange={(e) => setText(e.target.value)} />
        <button className="gg-act" style={{ marginTop: 12 }} disabled={!text.trim()}>Guess</button>
      </form>
      <p role="status" style={{ textAlign: "center", minHeight: 26, marginTop: 10 }}>{v.last ? (v.last.close ? `${v.last.text}? So close!` : `${v.last.text}? Nope.`) : ""}</p>
      <div style={{ flex: 1 }} />
      <button className="gg-act soft" disabled={v.skipped} onClick={() => act("skip")}>{v.skipped ? "Waiting for the others" : v.level < 3 ? "No idea, zoom out" : "No idea, show me"}</button>
    </div>
  );
};
export default Phone;
