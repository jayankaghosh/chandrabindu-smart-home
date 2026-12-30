"use client";

import { useEffect } from "react";
import { Clock, Face } from "../Parts";
import { buzz, Pic } from "../Front";
import { EndPhone, Gap, Head, Mid, Sheet } from "../party";
import type { PhoneGame } from "../types";
import "./who.css";

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const up = v.mine && v.step === "ask";
  useEffect(() => { if (up) buzz([80, 60, 80]); }, [up]);
  if (v.step === "end") return <EndPhone {...{ id: "who", cls: "wi", room, view: v, me, who }} />;
  const p = who(v.asker), it = v.others.find((o: any) => o.id === v.asker);
  const rest = (list: any[]) => list.length > 0 && <div className="pp-list" style={{ gap: 7 }}>{list.map((o) => <div key={o.id} className="gg-line" style={{ fontSize: 18, padding: "5px 14px 5px 6px" }}><Face p={who(o.id)} size={38} /><span className="gg-cut" style={{ flex: 1 }}>{who(o.id).name}</span><b style={{ maxWidth: "60%", textAlign: "right", lineHeight: 1.15 }}>{o.name}</b></div>)}</div>;
  if (v.mine) return (
    <Sheet cls="wi"><Head p={me} t={v.step === "found" ? "You got it!" : "Who are you?"} s={v.step === "found" ? v.me : <>Ask out loud. <Clock endsAt={room.endsAt} /></>} />
      <Mid><Pic src={v.step === "found" ? "party/stars" : "who/front"} z={v.others.length > 4 ? 120 : 190} />{v.said?.id === me.id && <div className="big" style={{ fontSize: 34 }}>{v.said.a === "yes" ? "Yes! Ask again" : "Sort of. Ask again"}</div>}</Mid>
      {v.step === "ask" && <button className="gg-act soft" style={{ marginBottom: 14 }} onClick={() => act("pass")}>Pass</button>}{rest(v.others)}</Sheet>
  );
  const others = v.others.filter((o: any) => o.id !== v.asker);
  return (
    <Sheet cls="wi"><Head p={p} t={v.step === "found" ? `${p.name} got it` : `${p.name} is asking`} s={v.me ? `You are ${v.me}` : "Don't let anything slip"} />
      <div className="pp-card"><p>{p.name} is</p><div className="big">{it?.name}</div></div><Gap />
      {v.step === "ask" && <><div className="pp-two"><button className="gg-act" onClick={() => { buzz(30); act("answer", { q: v.q, a: "yes" }); }}>Yes</button><button className="gg-act hot" onClick={() => { buzz(30); act("answer", { q: v.q, a: "no" }); }}>No</button><button className="gg-act soft" style={{ fontSize: 21 }} onClick={() => { buzz(30); act("answer", { q: v.q, a: "sort" }); }}>Sort of</button><button className="gg-act soft" style={{ fontSize: 21 }} onClick={() => { buzz(60); act("found", { q: v.q }); }}>They got it!</button></div><p style={{ textAlign: "center", fontSize: 16, margin: "10px 0" }}>One of you taps for everyone</p></>}
      {rest(others)}</Sheet>
  );
};
export default Phone;
