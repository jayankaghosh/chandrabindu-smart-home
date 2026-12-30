"use client";

import { useEffect } from "react";
import { Clock } from "../Parts";
import { buzz, Pic } from "../Front";
import { EndPhone, Gap, Head, Mid, Sheet } from "../party";
import type { PhoneGame } from "../types";
import "./dare.css";

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const up = v.mine && v.step === "choose";
  useEffect(() => { if (up) buzz([80, 60, 80]); }, [up]);
  if (v.step === "end") return <EndPhone {...{ id: "dare", cls: "dr", room, view: v, me, who }} />;
  if (v.step === "spin") return <Sheet cls="dr"><Head p={me} t="Who will it be?" s={`You have ${v.score} ${v.score === 1 ? "point" : "points"}`} /><Mid><Pic src="party/bottle" z={240} /><p style={{ fontSize: 21 }}>Look innocent.</p></Mid></Sheet>;
  const p = who(v.who);
  if (up) return <Sheet cls="dr"><Head p={me} t="It's you!" s={<Clock endsAt={room.endsAt} />} /><Mid><div className="big" style={{ fontSize: 42 }}>Truth or dare?</div></Mid><div className="pp-list"><button className="gg-act" style={{ minHeight: 120, fontSize: 38 }} onClick={() => { buzz(40); act("truth"); }}>Truth</button><button className="gg-act hot" style={{ minHeight: 120, fontSize: 38 }} onClick={() => { buzz(40); act("dare"); }}>Dare</button></div></Sheet>;
  if (v.step === "do") return (
    <Sheet cls="dr"><Head p={p} t={v.mine ? (v.kind === "dare" ? "Up you get" : "Tell the truth") : `${p.name}'s ${v.kind}`} s={<Clock endsAt={room.endsAt} />} /><div className="pp-card"><div className="big" style={{ fontSize: 27, lineHeight: 1.25 }}>{v.text}</div></div><Gap />
      {v.mine ? <><p style={{ textAlign: "center", marginBottom: 14 }}>The others decide when you&rsquo;re done.</p>{v.swap && <button className="gg-act soft" onClick={() => act("swap")}>Give me another one</button>}</> : <div className="pp-list"><button className="gg-act" aria-pressed={v.vote === true} onClick={() => { buzz(30); act("vote", true); }}>{v.kind === "dare" ? "They did it" : "I believe it"}</button><button className="gg-act hot" style={{ outline: v.vote === false ? "4px solid #fff" : undefined }} aria-label={v.vote === false ? "Chickened out, chosen" : undefined} onClick={() => { buzz(30); act("vote", false); }}>{v.kind === "dare" ? "Chickened out" : "Dodged it"}</button></div>}</Sheet>
  );
  return <Sheet cls="dr"><Head p={p} t={v.step === "show" ? (v.did ? (v.mine ? "Respect!" : `Respect, ${p.name}`) : "Chickened out") : `It's ${p.name}!`} s={`You have ${v.score} ${v.score === 1 ? "point" : "points"}`} /><Mid><Pic src={v.step === "show" ? (v.did ? "party/stars" : "party/eyes") : "party/bottle"} z={220} />{v.step === "choose" && <p style={{ fontSize: 21 }}>Truth or dare? They&rsquo;re deciding.</p>}</Mid></Sheet>;
};
export default Phone;
