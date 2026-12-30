"use client";

import { useEffect } from "react";
import { Check } from "lucide-react";
import { Clock, listNames } from "../Parts";
import { buzz, Pic } from "../Front";
import { EndPhone, Gap, Head, Mid, Sheet, Time } from "../party";
import type { PhoneGame } from "../types";
import "./alibi.css";

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const up = v.mine && v.step === "ready";
  useEffect(() => { if (up) buzz([80, 60, 80]); }, [up]);
  if (v.step === "end") return <EndPhone {...{ id: "alibi", cls: "ab", room, view: v, me, who }} />;
  const p = who(v.teller);
  if (v.step === "show") return <Sheet cls="ab"><Head p={p} t={v.mine ? "The verdict" : `What ${p.name} hid`} s={`You have ${v.score} ${v.score === 1 ? "point" : "points"}`} /><div className="pp-list">{v.words.map((w: any) => <div key={w.word} className="pp-card" style={{ padding: 13 }}><div className="big" style={{ fontSize: 25 }}>{w.word}</div><p style={{ fontSize: 17 }}>{!w.said ? "Never said" : w.by.length ? `Spotted by ${listNames(w.by.map((x: string) => who(x).name))}` : "Nobody noticed"}</p></div>)}</div></Sheet>;
  if (v.mine) {
    const all = v.words.every((w: any) => w.said);
    return (
      <Sheet cls="ab"><Head p={me} t={up ? "You're accused!" : "Keep talking"} s={up ? <>Plan your story. <Clock endsAt={room.endsAt} /></> : <Clock endsAt={room.endsAt} />} />
        <div className="pp-card" style={{ textAlign: "left", fontSize: 19, lineHeight: 1.35 }}>{v.question ?? v.crime}</div><Gap />
        <p style={{ textAlign: "center", marginBottom: 10 }}>{up ? "Hide these in your story:" : "Tap each one as you say it"}</p>
        <div className="pp-list">{v.words.map((w: any) => <button key={w.word} className="gg-act soft" style={{ minHeight: 58, display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }} aria-pressed={w.said} disabled={up} onClick={() => { buzz(20); act("said", w.word); }}>{w.said && <Check size={26} aria-label="Said" />}{w.word}</button>)}</div>
        <button className="gg-act" style={{ marginTop: 16 }} disabled={!up && !(all && v.last)} onClick={() => act(up ? "go" : "done")}>{up ? "I'm innocent. Listen!" : "I rest my case"}</button></Sheet>
    );
  }
  return <Sheet cls="ab"><Head p={p} t={v.step === "ready" ? `${p.name} is accused` : "Does that word belong?"} s={v.step === "ready" ? "They're working on their story" : `${v.left} ${v.left === 1 ? "buzz" : "buzzes"} left`} />{v.step === "ready" ? <Mid><Pic src="alibi/front" z={210} /><p>{v.crime}</p></Mid> : <><Mid><button className="pp-buzz" disabled={!v.left} onClick={() => { buzz(90); act("buzz"); }}>{v.left ? "Odd word!" : "All used"}</button></Mid><p style={{ textAlign: "center" }}><Time room={room} size={22} /></p></>}</Sheet>;
};
export default Phone;
