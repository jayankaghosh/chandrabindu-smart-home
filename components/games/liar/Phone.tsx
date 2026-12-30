"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useState } from "react";
import { Clock, Face } from "../Parts";
import type { PhoneGame } from "../types";
import "./liar.css";

const DARK = { background: "#22150a", color: "#fff6dd" };
const buzz = (ms: number | number[]) => { try { navigator.vibrate?.(ms); } catch {} };

/**
 * A secret and the liar's lack of one are the same page to anyone glancing over: same picture, colours and layout.
 * Once read it stays hidden until asked for, so a phone on a table gives nothing away.
 */
function Secret({ v, name, onSeen }: { v: any; name: string; onSeen: () => void }) {
  const [open, setOpen] = useState(!v.seen);
  return (
    <div className="gn lr-phone" style={DARK}>
      <p>For {name}'s eyes only</p>
      <div style={{ flex: 1, margin: "22px 0", padding: 20, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 20, background: "#d81f3f", border: "6px solid #fff6dd" }}>
        <img src="/games/liar/magnifier.webp" alt="" width={150} height={150} />
        {open ? <><h1>{v.word ?? "You are the liar"}</h1><p>{v.word ? v.twins ? `${v.about}. One of you has a slightly different word and doesn't know it. It could be you.` : `${v.about}. One of you hasn't seen it. Show that you have, without giving it away.` : `${v.about}. That's all you get. Listen to the others and blend in.`}</p></>
          : <><h1>Hidden</h1><p>{v.step === "peek" ? "Waiting for the others." : "Look at the TV."}</p></>}
      </div>
      <button className="lr-act" onClick={() => { if (open && !v.seen) onSeen(); setOpen(!open); }}>{open ? "Hide my secret" : "Show it again"}</button>
    </div>
  );
}

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => { if (v.speaking) buzz([80, 60, 80]); }, [v.speaking]);
  useEffect(() => { setPick(null); }, [v.step]);
  const wall = { backgroundColor: "#ffb81c", backgroundImage: "var(--rays)", color: "#22150a" };

  if (v.step === "clue" && v.speaking) {
    return (
      <div className="gn lr-phone" style={wall}>
        <p>Your turn, {me.name}</p>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 20 }}>
          <h1 style={{ fontSize: 46 }}>Say one clue aloud</h1>
          <p>{v.word ? <>Your word is <b>{v.word}</b>. Don't say it.</> : <>You are the liar. It's this: {v.about.toLowerCase()}.</>}</p>
          <p role="timer" style={{ fontFamily: "Alfa Slab One", fontSize: 54 }}><Clock endsAt={room.endsAt} /></p>
        </div>
        <button className="lr-act" style={DARK} onClick={() => act("done")}>I've said it</button>
      </div>
    );
  }

  if (v.step === "vote") {
    const now = pick ?? v.vote;
    return (
      <div className="gn lr-phone" style={wall}>
        <h1>{v.twins ? "Who has the odd word?" : "Who is lying?"}</h1>
        <div style={{ marginTop: 24, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          {v.others.map((id: string) => {
            const p = who(id), on = now === id;
            return <button key={id} aria-pressed={on} onClick={() => setPick(id)} style={{ minWidth: 0, padding: "14px 6px 10px", display: "flex", flexDirection: "column", alignItems: "center", gap: 10, border: "5px solid #22150a", borderRadius: 4, background: on ? "#d81f3f" : "#fffdf4", color: on ? "#fff" : "#22150a", fontSize: 21 }}><Face p={p} size={92} /><span style={{ maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</span></button>;
          })}
        </div>
        <div className="gn-grow" />
        <p style={{ margin: "16px 0 12px" }}>{v.vote ? "You can change your mind for " : "Time left: "}<Clock endsAt={room.endsAt} /></p>
        <button className="lr-act" style={DARK} disabled={!now || now === v.vote} onClick={() => act("vote", now)}>{!now ? "Tap a face" : now === v.vote ? `You accused ${who(now).name}` : `Accuse ${who(now).name}`}</button>
      </div>
    );
  }

  if (v.step === "guess") {
    return (
      <div className="gn lr-phone" style={{ background: "#d81f3f", color: "#fff6dd" }}>
        {v.choices ? (
          <><h1>Caught!</h1><p style={{ marginTop: 14 }}>{v.twins ? "Yours was the odd word. Name everyone else's and you still win. One guess" : "Name the word and you still win. One guess"}, <Clock endsAt={room.endsAt} />.</p>
            <div style={{ marginTop: 24, display: "grid", gap: 12 }}>{v.choices.map((w: string) => <button key={w} className="lr-act" style={{ background: "#fff6dd" }} onClick={() => act("guess", w)}>{w}</button>)}</div></>
        ) : <><div className="gn-grow" /><h1>Got them!</h1><p style={{ marginTop: 14 }}>The liar has one guess at the word. Keep a straight face.</p><div className="gn-grow" /></>}
      </div>
    );
  }

  if (v.step === "end") {
    return (
      <div className="gn lr-phone" style={{ background: "#d81f3f", color: "#fff6dd", justifyContent: "center", gap: 18 }}>
        <h1 style={{ fontSize: 52 }}>{v.got ? `${v.got} points!` : "No points"}</h1>
        <p>{v.got ? "Look at the TV and enjoy it." : "There is always the next round."}</p>
      </div>
    );
  }

  return <Secret key={v.step === "peek" ? "peek" : "later"} v={v} name={me.name} onSeen={() => act("seen")} />;
};
export default Phone;
