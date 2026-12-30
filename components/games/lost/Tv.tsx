"use client";

import { Face } from "../Parts";
import { Done, partyGame, Time, type StageProps } from "../party";
import { Pic } from "../Front";
import "./lost.css";

const KIND: Record<string, string> = { film: "A film", saying: "A saying", show: "A TV show", thing: "Something everyday" };
function Stage({ room, view: v, who, next }: StageProps) {
  const six = v.choices.length > 4, ids = v.table.map((r: any) => r.id);
  return (
    <>
      <div style={{ position: "absolute", left: 48, top: 36, display: "flex", gap: 14 }}><span className="pp-tag">{KIND[v.kind]}</span><span className="pp-tag">{v.n} of {v.of}</span>{v.step === "pick" && <Time room={room} size={24} />}</div>
      <Pic src="lost/front" z={v.step === "read" ? 380 : 240} style={{ position: "absolute", left: 40, top: v.step === "read" ? 170 : 104 }} />
      <div className="gg-card lt-say" key={v.n} style={{ position: "absolute", left: v.step === "read" ? 470 : 320, right: 60, top: v.step === "read" ? 190 : 104, minHeight: v.step === "read" ? 300 : 200, padding: "26px 38px", display: "flex", alignItems: "center", fontSize: v.step === "read" ? 42 : v.text.length > 120 ? 30 : 34, lineHeight: 1.3 }}>{v.text}</div>
      {v.step !== "read" && (
        <div style={{ position: "absolute", left: 60, right: 60, top: 356, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          {v.choices.map((c: string) => {
            const right = v.answer === c;
            return <div key={c} className={`gg-line ${right ? "on pp-pop" : ""}`} style={{ minHeight: six ? 72 : 94, padding: "8px 20px", fontSize: c.length > 40 ? 23 : 27, opacity: v.answer && !right ? 0.55 : 1 }}><span style={{ flex: 1 }}>{c}</span>{v.picks.filter((p: any) => p.a === c).slice(0, 6).map((p: any) => <Face key={p.id} p={who(p.id)} size={44} />)}</div>;
          })}
        </div>
      )}
      <div style={{ position: "absolute", left: 60, bottom: 38 }}>{v.step === "pick" ? <Done ids={ids} done={v.picked} who={who} /> : v.step === "read" ? <span className="pp-tag">Choices in a moment</span> : <span className="pp-tag">{v.picks.some((p: any) => p.a === v.answer) ? "The faster you were, the more you got" : "Nobody! The translator is proud"}</span>}</div>
      {next(v.step === "show" ? "Next" : v.step === "read" ? "Show the choices" : "Show the answer")}
    </>
  );
}
export default partyGame({
  id: "lost", cls: "lt", Stage, lobby: "Something was lost",
  about: "Something famous, explained by someone who understood none of it. Work out what it really is before the others do.",
  level: { easy: "Four answers to pick from.", hard: "Six answers to pick from." },
  adult: "Naughty things, told by someone very innocent.",
  steps: [
    { t: "Hear him out", d: "The translator describes a film, a show, a saying or something you use every day.", pic: "lost/front" },
    { t: "Think", d: "Argue about it out loud. Mislead people if you like.", pic: "party/bubbles" },
    { t: "Pick fast", d: "Tap the right one on your phone. You can't change your mind.", pic: "party/phone" },
    { t: "Take the points", d: "Three for the first who gets it, two for the second, one for everyone after.", pic: "party/stars" },
  ],
  foot: "Eight rounds. Films only say how they begin, so nothing is given away.",
});
