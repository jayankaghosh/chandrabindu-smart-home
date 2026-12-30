"use client";

import { Face, listNames } from "../Parts";
import { Pic } from "../Front";
import { partyGame, Time, type StageProps } from "../party";
import "./alibi.css";

function Stage({ room, view: v, who, next }: StageProps) {
  const p = who(v.teller), others = v.table.map((r: any) => r.id).filter((id: string) => id !== v.teller);
  const top = <div style={{ position: "absolute", left: 60, top: 48, right: 190, display: "flex", alignItems: "center", gap: 22 }}><Face p={p} size={100} style={{ boxShadow: "0 0 0 6px var(--ring)" }} /><div style={{ minWidth: 0 }}><div style={{ fontSize: 24 }}>Case {v.turn} of {v.turns}. The accused:</div><h1 className="gg-cut" style={{ fontSize: 46, lineHeight: 1.25 }}>{p.name}</h1></div></div>;
  if (v.step === "show") {
    const missed = v.words.filter((w: any) => w.at !== null && !w.by.length).length;
    return <>{top}<div style={{ position: "absolute", left: 60, right: 60, top: 190, display: "grid", gap: 14 }}>{v.words.map((w: any) => <div key={w.word} className="gg-card" style={{ display: "flex", alignItems: "center", gap: 22, minHeight: 86, padding: "10px 26px" }}><h2 style={{ fontSize: 36, width: 380 }}>{w.word}</h2><span style={{ flex: 1, fontSize: 25 }}>{w.at === null ? "Never said it" : w.by.length ? `Spotted by ${listNames(w.by.map((x: string) => who(x).name))}` : `Nobody noticed. +2 for ${p.name}`}</span>{w.by.slice(0, 5).map((x: string) => <Face key={x} p={who(x)} size={52} />)}</div>)}</div><span className="pp-tag" style={{ position: "absolute", left: 60, bottom: 46 }}>{missed === v.words.length ? "A born liar" : missed ? "Released on bail" : "Guilty as charged"}</span>{next("Next case")}</>;
  }
  return (
    <>{top}<Pic src="alibi/front" z={330} style={{ position: "absolute", right: 48, top: 60 }} />
      <div className="gg-card ab-file pp-pop" key={v.question ?? "crime"} style={{ position: "absolute", left: 60, width: 780, top: 190, minHeight: 270, padding: "28px 40px", display: "flex", flexDirection: "column", justifyContent: "center" }}><div style={{ fontSize: 24 }}>{v.question ? "The detective asks" : "You are accused:"}</div><h2 style={{ fontSize: v.question ? 48 : 40, lineHeight: 1.25, marginTop: 10 }}>{v.question ?? v.crime}</h2></div>
      {v.step === "ready" ? <p style={{ position: "absolute", left: 60, width: 780, top: 492, margin: 0, fontSize: 27, lineHeight: 1.4 }}>{p.name} is reading {v.how} odd words that have to go into the story. Listen carefully.</p>
        : <div style={{ position: "absolute", left: 60, right: 380, top: 496, display: "flex", flexWrap: "wrap", gap: "14px 20px" }}>{others.map((id: string) => <span key={id} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 24 }}><Face p={who(id)} size={54} />{Array.from({ length: v.most }, (_, i) => <i key={i} className={i < (v.buzzes[id] ?? 0) ? "ab-used" : "ab-left"} />)}</span>)}</div>}
      <div style={{ position: "absolute", left: 60, bottom: 40 }}><Time room={room} /></div>{next(v.step === "ready" ? "Start now" : v.question ? "Next question" : "First question")}</>
  );
}
export default partyGame({
  id: "alibi", cls: "ab", Stage, lobby: "The usual suspects", flip: true,
  about: "You're accused of something absurd. Talk your way out of it, and smuggle a few very odd words into your story without anyone noticing.",
  level: { easy: "Three words to hide.", hard: "Four words to hide." },
  adult: "Scandals, towels and very awkward words.",
  steps: [
    { t: "Hear the charge", d: "The TV reads it out. Your phone shows the odd words you must use.", pic: "alibi/front" },
    { t: "Tell your story", d: "Tap each word on your phone as you say it. The detective interrupts twice.", pic: "party/bubbles" },
    { t: "Buzz in", d: "Heard a word that didn't belong? Buzz at once. You only have three.", pic: "party/buzzer" },
    { t: "The verdict", d: "Two points for each word nobody caught. One for everyone who caught one.", pic: "party/stars" },
  ],
  foot: "Throw in a few odd words that aren't on your list. It makes them waste their buzzes.",
});
