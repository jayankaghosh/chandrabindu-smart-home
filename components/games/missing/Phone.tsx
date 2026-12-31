"use client";

import { useEffect, useState } from "react";
import { Clock } from "../Parts";
import { buzz, Pic } from "../Front";
import { EndPhone, Head, Mid, Sheet } from "../party";
import type { PhoneGame } from "../types";
import { ASKS, HELPS, toy } from "./words";
import "./missing.css";

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const [on, setOn] = useState<string[]>([]);
  const asked = v.step === "ask";
  useEffect(() => { setOn([]); if (asked) buzz(60); }, [asked, v.n]);
  if (v.step === "end") return <EndPhone {...{ id: "missing", cls: "ms", room, view: v, me, who }} />;
  const score = `You have ${v.score} ${v.score === 1 ? "point" : "points"}`;
  if (asked && v.options && !v.pick) {
    const tap = (id: string) => {
      const now = on.includes(id) ? on.filter((x) => x !== id) : [...on, id];
      buzz(30);
      setOn(now);
      if (now.length === v.need) act("pick", now);
    };
    return (
      <Sheet cls="ms">
        <Head p={me} t={ASKS[v.trick as keyof typeof ASKS]} s={<><Clock endsAt={room.endsAt} />{v.need > 1 && ` · pick ${v.need}`}</>} />
        <p style={{ margin: "0 0 12px", fontSize: 19, lineHeight: 1.3 }}>{HELPS[v.trick as keyof typeof HELPS]}</p>
        <div className="ms-pick">{v.options.map((id: string) => <button key={id} aria-pressed={on.includes(id)} onClick={() => tap(id)}><Pic src={`missing/${id}`} z={96} />{toy(id)}</button>)}</div>
      </Sheet>
    );
  }
  if (asked) return <Sheet cls="ms"><Head p={me} t="Locked in" s={score} /><Mid><div style={{ display: "flex" }}>{v.pick?.map((id: string) => <Pic key={id} src={`missing/${id}`} z={150} />)}</div><p style={{ fontSize: 21 }}>Look sure of yourself.</p></Mid></Sheet>;
  if (v.step === "shown") return <Sheet cls="ms"><Head p={me} t={v.got ? `Right! Plus ${v.got}` : v.pick ? "Not that one" : "Too slow"} s={score} /><Mid><div style={{ display: "flex" }}>{v.answer.map((id: string) => <Pic key={id} src={`missing/${id}`} z={150} />)}</div><div className="big" style={{ fontSize: 28 }}>{v.answer.map(toy).join(" and ")}</div></Mid></Sheet>;
  return <Sheet cls="ms"><Head p={me} t={v.step === "cover" ? "What was there?" : "Eyes on the TV"} s={score} /><Mid><Pic src={v.step === "cover" ? "missing/front" : "party/eyes"} z={220} /><p style={{ fontSize: 21 }}>{v.step === "cover" ? "Say it to yourself. Quickly." : "Every toy, its place and its colour."}</p></Mid></Sheet>;
};
export default Phone;
