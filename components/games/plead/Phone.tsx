"use client";

import { useEffect } from "react";
import { Clock } from "../Parts";
import { buzz, Pic } from "../Front";
import { EndPhone, Gap, Head, Mid, Sheet, Time } from "../party";
import type { PhoneGame } from "../types";
import "./plead.css";

const SCORE = ["Rubbish", "Not really", "Maybe", "Nearly there", "Convinced!"];
const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const up = v.mine && v.step === "choose", fact = v.mine && v.fact;
  useEffect(() => { if (up) buzz([80, 60, 80]); }, [up]);
  useEffect(() => { if (fact) buzz(60); }, [fact]);
  if (v.step === "end") return <EndPhone {...{ id: "plead", cls: "pd", room, view: v, me, who }} />;
  const p = who(v.speaker);
  if (up) return <Sheet cls="pd"><Head p={me} t="You have the floor" s={<>Which one will you defend? <Clock endsAt={room.endsAt} /></>} /><Mid><Pic src="plead/front" z={200} /></Mid><div className="pp-list">{v.two.map((c: string) => <button key={c} className="gg-act" style={{ minHeight: 92, fontSize: 23, lineHeight: 1.2 }} onClick={() => { buzz(40); act("claim", c); }}>{c}</button>)}</div></Sheet>;
  if (v.mine && v.step === "speak") return <Sheet cls="pd"><Head p={me} t="Convince them!" s={<Clock endsAt={room.endsAt} />} /><div className="pp-card"><p>You believe that</p><div className="big" style={{ fontSize: 27 }}>{v.claim}</div></div><Mid>{v.fact ? <div key={v.fact} className="pp-card pp-pop" style={{ width: "100%", background: "var(--go)", color: "var(--go-ink)" }}><p>Work this in</p><div className="big" style={{ fontSize: 25 }}>{v.fact}</div></div> : <p style={{ fontSize: 20 }}>A new fact is on its way. Keep talking.</p>}</Mid><button className="gg-act soft" disabled={!v.ready} onClick={() => act("done")}>I rest my case</button></Sheet>;
  if (v.step === "vote" && !v.mine) return <Sheet cls="pd"><Head p={p} t="How convinced are you?" s="Nobody sees who said what" /><div className="pp-card" style={{ fontSize: 20 }}>{v.claim}</div><Gap /><div className="pp-list">{[5, 4, 3, 2, 1].map((n) => <button key={n} className="gg-act soft" style={{ minHeight: 56, fontSize: 22 }} aria-pressed={v.vote === n} onClick={() => { buzz(30); act("vote", n); }}>{SCORE[n - 1]}</button>)}</div></Sheet>;
  return <Sheet cls="pd"><Head p={p} t={v.step === "show" ? `${v.got} out of 10` : v.step === "vote" ? "They're deciding" : v.step === "choose" ? `${p.name} is choosing` : `${p.name} is speaking`} s={`You have ${v.score} ${v.score === 1 ? "point" : "points"}`} /><Mid><Pic src={v.step === "show" ? "party/stars" : "plead/front"} z={220} /><p style={{ fontSize: 21 }}>{v.step === "speak" ? "Listen, heckle, and get ready to judge." : v.claim}</p>{v.step === "speak" && <Time room={room} size={22} />}</Mid></Sheet>;
};
export default Phone;
