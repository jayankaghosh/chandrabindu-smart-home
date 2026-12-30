"use client";

import { useEffect, useState } from "react";
import { Face } from "../Parts";
import { Pic } from "../Front";
import { Done, partyGame, Star, Time, type StageProps } from "../party";
import "./dare.css";

/** Everyone in a circle, and the bottle that has already decided. */
function Ring({ ids, to, who }: { ids: string[]; to: string; who: StageProps["who"] }) {
  const [on, set] = useState(false), at = ids.indexOf(to), size = ids.length > 8 ? 88 : 112;
  useEffect(() => { const t = setTimeout(() => set(true), 60); return () => clearTimeout(t); }, []);
  return (
    <div style={{ position: "absolute", left: 340, top: 44, width: 600, height: 640 }}>
      <div className="dr-table" />
      {ids.map((id, i) => { const a = (i / ids.length) * Math.PI * 2; return <Face key={id} p={who(id)} size={size} style={{ position: "absolute", left: 300 + Math.sin(a) * 246 - size / 2, top: 320 - Math.cos(a) * 252 - size / 2, boxShadow: "0 0 0 6px var(--ring)" }} />; })}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="pp-bottle" src="/games/party/bottle.webp" alt="" width={300} height={300} style={{ position: "absolute", left: 150, top: 170, transform: `rotate(${on ? 1440 + (at / ids.length) * 360 : 0}deg)` }} />
    </div>
  );
}
const HEAT: Record<string, string> = { mild: "Mild", spicy: "Spicy", wild: "Wild", adult: "18+" };
function Stage({ room, view: v, who, next }: StageProps) {
  const count = <span className="pp-tag" style={{ position: "absolute", left: 48, top: 36 }}>{HEAT[v.heat]}&ensp;{v.n} of {v.of}</span>;
  if (v.step === "spin") return <>{count}<Ring key={v.n} ids={v.players} to={v.who} who={who} /></>;
  const p = who(v.who), ids = v.players.filter((x: string) => x !== v.who);
  if (v.step === "choose") return <>{count}<div className="pp-mid pp-pop"><Star p={p} size={210}><h1 style={{ fontSize: 76, marginTop: 10 }}>Truth or dare?</h1></Star></div>{next("Make it truth")}</>;
  if (v.step === "show") return <>{count}<div className="pp-mid pp-pop"><Pic src={v.did ? "party/stars" : "party/eyes"} z={250} /><h1 style={{ fontSize: 66, marginTop: 20 }}>{v.did ? `Respect, ${p.name}` : `${p.name} got away with it`}</h1><p style={{ fontSize: 28, margin: "14px 0 0" }}>{v.did ? `+${v.kind === "dare" ? 2 : 1}` : "No points for that"}</p></div>{next("Spin again")}</>;
  return (
    <>{count}
      <div style={{ position: "absolute", left: 60, top: 104, display: "flex", alignItems: "center", gap: 22 }}><Face p={p} size={104} style={{ boxShadow: "0 0 0 7px var(--ring)" }} /><div><h2 className="gg-cut" style={{ fontSize: 40, lineHeight: 1.25, maxWidth: 700 }}>{p.name}</h2><span className="pp-tag" style={{ background: v.kind === "dare" ? "var(--hot)" : "var(--deep)" }}>{v.kind === "dare" ? "Dare" : "Truth"}</span></div></div>
      <div className="gg-card pp-pop" key={v.text} style={{ position: "absolute", left: 60, right: 60, top: 244, height: 270, padding: "20px 50px", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center" }}><h1 style={{ fontSize: v.text.length > 80 ? 44 : 54, lineHeight: 1.2 }}>{v.text}</h1></div>
      <div style={{ position: "absolute", left: 60, bottom: 40, display: "flex", alignItems: "center", gap: 24 }}><Time room={room} /><Done ids={ids} done={v.voted} who={who} /></div>{next("Move on")}</>
  );
}
export default partyGame({
  id: "dare", cls: "dr", Stage, lobby: "Gather round", flip: true,
  about: "The bottle picks you. You pick truth or dare. The room decides if you really did it.",
  pick: { key: "heat", first: "spicy", of: { mild: ["Mild", "Silly and safe, for any company."], spicy: ["Spicy", "Embarrassing, among friends."], wild: ["Wild", "For people who know each other well."] } },
  adult: "Flirty truths and steamy dares. Clothes stay on.",
  steps: [
    { t: "Spin", d: "The bottle spins by itself. Nobody gets left out, and nobody gets out of it.", pic: "party/bottle" },
    { t: "Truth or dare", d: "Choose on your phone. If you hate what you get, you may swap it once.", pic: "party/phone" },
    { t: "Do it", d: "Answer out loud, or get up and do it. Everyone is watching.", pic: "party/eyes" },
    { t: "The room decides", d: "One point for a truth, two for a dare, if they believe you did it properly.", pic: "party/stars" },
  ],
  foot: "Anyone can say no to anything. It only costs the points.",
});
