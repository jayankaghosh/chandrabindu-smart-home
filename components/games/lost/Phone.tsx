"use client";

import { Clock } from "../Parts";
import { buzz, Pic } from "../Front";
import { EndPhone, Gap, Head, Mid, Sheet } from "../party";
import type { PhoneGame } from "../types";
import "./lost.css";

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  if (v.step === "end") return <EndPhone {...{ id: "lost", cls: "lt", room, view: v, me, who }} />;
  if (v.step === "show") return <Sheet cls="lt"><Head p={me} t={v.got ? `${v.got === 3 ? "First! " : ""}+${v.got}` : v.mine ? "Lost in translation" : "Too slow"} s={`You have ${v.score} ${v.score === 1 ? "point" : "points"}`} /><Mid><Pic src={v.got ? "party/stars" : "lost/front"} z={200} /><p>It was</p><div className="big" style={{ fontSize: 32 }}>{v.answer}</div></Mid></Sheet>;
  return (
    <Sheet cls="lt">
      <Head p={me} t={v.step === "read" ? "What is this?" : v.mine ? "Locked in" : "Pick one, fast"} s={v.step === "read" ? "Choices in a moment" : <Clock endsAt={room.endsAt} />} />
      <div className="pp-card" style={{ textAlign: "left", fontSize: 20, lineHeight: 1.35 }}>{v.text}</div><Gap />
      {v.step === "read" ? <Mid><Pic src="lost/front" z={190} /></Mid> : <div className="pp-list">{v.choices.map((c: string) => <button key={c} className="gg-act soft" style={{ minHeight: 54, fontSize: 19, lineHeight: 1.2 }} aria-pressed={v.mine === c} disabled={!!v.mine && v.mine !== c} onClick={() => { buzz(30); act("pick", c); }}>{c}</button>)}</div>}
    </Sheet>
  );
};
export default Phone;
