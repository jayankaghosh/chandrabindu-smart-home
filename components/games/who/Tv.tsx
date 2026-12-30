"use client";

import { Face } from "../Parts";
import { Pic } from "../Front";
import { partyGame, Time, type StageProps } from "../party";
import "./who.css";

const SAID: Record<string, string> = { yes: "Yes!", no: "No!", sort: "Sort of" };
function Stage({ room, view: v, who, next }: StageProps) {
  const p = who(v.asker), found = v.step === "found", ids: string[] = v.table.map((r: any) => r.id), many = ids.length > 6;
  return (
    <>
      <Pic src="who/front" z={310} style={{ position: "absolute", left: 50, top: 66 }} />
      <div style={{ position: "absolute", left: 400, right: 60, top: 54, height: 370, display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}><Face p={p} size={110} style={{ boxShadow: "0 0 0 7px var(--ring)" }} /><div style={{ minWidth: 0 }}><h1 className="gg-cut" style={{ fontSize: p.name.length > 10 ? 44 : 58, lineHeight: 1.25 }}>{p.name}</h1><div style={{ fontSize: 28 }}>{found ? "has worked it out!" : "Ask something out loud that can be answered yes or no"}</div></div></div>
        <div role="status" key={`${v.asker}${v.left}${v.step}`} className="pp-pop" style={{ marginTop: 26, minHeight: 110 }}>
          {found ? <h1 style={{ fontSize: 66 }}>{v.names[v.asker]}</h1> : v.said ? <><span style={{ fontSize: 26 }}>{who(v.said.id).name} heard </span><b className="big" style={{ fontSize: 76, color: v.said.a === "no" ? "#c4002f" : v.said.a === "yes" ? "#007a3a" : "inherit" }}>{SAID[v.said.a]}</b></> : <p style={{ fontSize: 26, margin: 0 }}>A yes and you go on, up to three times. A no and it&rsquo;s the next one&rsquo;s turn.</p>}
        </div>
        {v.hint && <div><span className="pp-tag" style={{ fontSize: 26 }}>A hint: {v.hint}</span></div>}
      </div>
      <div style={{ position: "absolute", left: 60, right: 60, top: 446, display: "flex", justifyContent: "center", gap: many ? 12 : 22 }}>{ids.map((id) => <div key={id} className="gg-card" style={{ flex: 1, minWidth: 0, maxWidth: 210, padding: "12px 8px", textAlign: "center", outline: id === v.asker ? "6px solid var(--hot)" : "none" }}><Face p={who(id)} size={62} /><div className="gg-cut" style={{ fontSize: 22, marginTop: 6 }}>{who(id).name}</div><div className="gg-cut" style={{ fontSize: 22, fontWeight: 800, color: "#c4005e" }}>{v.names[id] ?? "???"}</div></div>)}</div>
      <div style={{ position: "absolute", left: 60, bottom: 38 }}><Time room={room} /></div>{next(found ? "Next" : "Skip turn")}
    </>
  );
}
export default partyGame({
  id: "who", cls: "wi", Stage, lobby: "Forget who you are", flip: true,
  about: "Everyone's phone says who you are. Everyone's except yours. Ask the room and work it out before they do.",
  level: { easy: "Names everyone knows.", hard: "Harder names too, and hints come later." },
  adult: "Lovers, lingerie and things from the bottom drawer.",
  steps: [
    { t: "Look at the others", d: "Your phone tells you who everyone else is. Your own stays a mystery.", pic: "party/phone" },
    { t: "Ask out loud", d: "Am I alive? Am I famous for my moustache? Yes or no questions only.", pic: "who/front" },
    { t: "Answer honestly", d: "The others tap yes, no or sort of. A no passes the turn on.", pic: "party/bubbles" },
    { t: "Say your name", d: "Think you know? Say it on your turn. The sooner you get it, the more it's worth.", pic: "party/stars" },
  ],
  foot: "Stuck? After a few turns the TV starts to give you hints.",
});
