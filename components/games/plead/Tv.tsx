"use client";

import { Clock, Face } from "../Parts";
import { Pic } from "../Front";
import { Done, partyGame, Star, Time, type StageProps } from "../party";
import "./plead.css";

function Stage({ room, view: v, who, next }: StageProps) {
  const p = who(v.speaker), ids = v.table.map((r: any) => r.id).filter((x: string) => x !== v.speaker);
  if (v.step === "choose") return <><div className="pp-mid"><Star p={p}><p style={{ fontSize: 31, margin: "8px 0 0" }}>is choosing which madness to defend</p></Star></div><span className="pp-tag" style={{ position: "absolute", left: 48, bottom: 44 }}>Speech {v.turn} of {v.turns}</span>{next("Choose for them")}</>;
  if (v.step === "show") return <><div className="pp-mid"><p style={{ fontSize: 28, margin: 0, maxWidth: 900 }}>&ldquo;{v.claim}&rdquo;</p><div className="big pp-pop" style={{ fontSize: 200, lineHeight: 1.1 }}>{v.got}<span style={{ fontSize: 70 }}> / 10</span></div><h1 style={{ fontSize: 48 }}>{v.got >= 8 ? `${p.name} has convinced us all` : v.got >= 5 ? `${p.name} has a point. Almost.` : `Sit down, ${p.name}`}</h1></div>{next("Next")}</>;
  return (
    <>
      <div style={{ position: "absolute", left: 60, top: 48, display: "flex", alignItems: "center", gap: 20 }}><Face p={p} size={90} style={{ boxShadow: "0 0 0 6px var(--ring)" }} /><div><h2 className="gg-cut" style={{ fontSize: 36, lineHeight: 1.25, maxWidth: 600 }}>{p.name}</h2><div style={{ fontSize: 24 }}>{v.step === "vote" ? "rests their case" : "will now prove that"}</div></div></div>
      <Pic src="plead/front" z={330} style={{ position: "absolute", right: 50, top: 66 }} />
      <h1 style={{ position: "absolute", left: 60, width: 780, top: 172, height: 190, display: "flex", alignItems: "center", fontSize: v.claim.length > 48 ? 52 : 64, lineHeight: 1.12 }}>{v.claim}</h1>
      {v.step === "vote" ? <div style={{ position: "absolute", left: 60, width: 820, top: 420 }}><h2 style={{ fontSize: 38, marginBottom: 26 }}>How convinced are you?</h2><div style={{ display: "flex" }}><Done ids={ids} done={v.voted} who={who} /></div></div>
        : <div style={{ position: "absolute", left: 60, right: 60, top: 400, display: "flex", gap: 16 }}>{v.facts.length ? v.facts.map((f: string, i: number) => <div key={f} className="gg-card pp-pop" style={{ flex: 1, maxWidth: 480, padding: "20px 26px", opacity: i === v.facts.length - 1 ? 1 : 0.75 }}><div style={{ fontSize: 22 }}>New fact! Work it in</div><h2 style={{ fontSize: 31, lineHeight: 1.2, marginTop: 8 }}>{f}</h2></div>) : <p style={{ fontSize: 27 }}>A new &ldquo;fact&rdquo; is on its way&hellip;</p>}</div>}
      <div style={{ position: "absolute", left: 60, bottom: 40 }}>{v.step === "speak" ? <span className="pp-tag">Part {v.part + 1} of 4&ensp;<Clock endsAt={room.endsAt} idle="…" /></span> : <Time room={room} />}</div>
      {next(v.step === "speak" ? "End speech" : "Count the votes")}
    </>
  );
}
export default partyGame({
  id: "plead", cls: "pd", Stage, lobby: "Order, order!",
  about: "Pick a claim no sane person would make and argue for it for one minute. Strange facts will land while you speak. Use them.",
  level: { easy: "One surprise fact.", hard: "Three surprise facts, one after the other." },
  adult: "Shameless cases, with embarrassing evidence.",
  steps: [
    { t: "Pick your side", d: "Two ridiculous claims on your phone. Choose the one you can live with.", pic: "party/phone" },
    { t: "Make your case", d: "One minute, standing up, with total confidence.", pic: "plead/front" },
    { t: "Use the facts", d: "New ones pop up on the TV. Your speech has to make sense of them.", pic: "party/eyes" },
    { t: "Be judged", d: "Everyone scores you in secret, from rubbish to convinced. Ten is a perfect speech.", pic: "party/stars" },
  ],
  foot: "Heckling is allowed. Being right is not required.",
});
