"use client";

import { useState } from "react";
import { Clock } from "../Parts";
import { buzz, Pic } from "../Front";
import { EndPhone, Gap, Head, Mid, Sheet } from "../party";
import type { PhoneGame } from "../types";
import "./fib.css";

function Own({ onSend }: { onSend: (t: string) => void }) {
  const [open, setOpen] = useState(false), [t, setT] = useState("");
  if (!open) return <button className="gg-act soft" style={{ minHeight: 54, fontSize: 20 }} onClick={() => setOpen(true)}>Write my own</button>;
  return <form className="pp-list" onSubmit={(e) => { e.preventDefault(); if (t.trim()) onSend(t); }}><input type="text" aria-label="Your lie" placeholder="A few words" maxLength={40} autoFocus autoComplete="off" value={t} onChange={(e) => setT(e.target.value)} /><button className="gg-act" disabled={!t.trim()}>Use this lie</button></form>;
}
const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  if (v.step === "end") return <EndPhone {...{ id: "fib", cls: "fb", room, view: v, me, who }} />;
  if (v.step === "show") return <Sheet cls="fb"><Head p={me} t={v.got ? `+${v.got}` : "Nothing this time"} s={`You have ${v.score} ${v.score === 1 ? "point" : "points"}`} /><Mid><Pic src={v.got ? "party/stars" : "fib/front"} z={190} /><p>The truth is</p><div className="big" style={{ fontSize: 32 }}>{v.truth}</div></Mid></Sheet>;
  const q = <div className="pp-card" style={{ textAlign: "left", fontSize: 20, lineHeight: 1.35 }}>{v.q}</div>;
  if (v.step === "write") return (
    <Sheet cls="fb"><Head p={me} t={v.lie ? "Lie sent" : "Choose your lie"} s={<Clock endsAt={room.endsAt} />} />{q}
      {v.hit && <p role="status" style={{ textAlign: "center", marginTop: 12 }}>That&rsquo;s the truth! Keep quiet and pick a lie instead.</p>}<Gap />
      {v.lie ? <Mid><Pic src="fib/front" z={170} /><p>Your lie:</p><div className="big" style={{ fontSize: 28 }}>{v.lie}</div></Mid> : <div className="pp-list">{v.ready.map((l: string) => <button key={l} className="gg-act" style={{ fontSize: 22, lineHeight: 1.2 }} onClick={() => { buzz(30); act("lie", l); }}>{l}</button>)}<Own onSend={(t) => { buzz(30); act("lie", t); }} /></div>}</Sheet>
  );
  return <Sheet cls="fb"><Head p={me} t="Which one is true?" s={<Clock endsAt={room.endsAt} />} />{q}<Gap /><div className={v.options.length > 6 ? "pp-two" : "pp-list"}>{v.options.map((o: any, i: number) => <button key={i} className="gg-act soft" style={{ minHeight: 52, fontSize: 19, lineHeight: 1.2 }} aria-pressed={v.vote === i} disabled={o.mine} onClick={() => { buzz(30); act("vote", i); }}>{o.text}{o.mine && " (yours)"}</button>)}</div></Sheet>;
};
export default Phone;
