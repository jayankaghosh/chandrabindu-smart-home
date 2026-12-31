"use client";

import { useEffect } from "react";
import { TOYS } from "@/lib/games/missingToys";
import type { Spot, Trick } from "@/lib/games/missing";
import { Face } from "../Parts";
import { Pic } from "../Front";
import { Done, partyGame, Time, type StageProps } from "../party";
import { ASKS, HELPS, TOLD, toy } from "./words";
import "./missing.css";

/** A toy that arrives later than the others would give itself away: all are fetched while the first page is up. */
let kept: HTMLImageElement[] = [];
const fetchToys = () => { kept = TOYS.map((t) => Object.assign(new Image(), { src: `/games/missing/${t.id}.webp` })); };

function Stage({ room, view: v, who, next }: StageProps) {
  useEffect(() => { fetchToys(); return () => { kept = []; }; }, []);
  if (v.step === "ready") return <><div className="pp-mid"><Pic src="missing/front" z={330} /><h1 style={{ fontSize: 84 }}>Look carefully</h1><p style={{ fontSize: 28, margin: "14px 0 0" }}>Remember what is there, where it is and what colour it has.</p></div>{next("Show the tray")}</>;
  const shown = v.step === "shown", answer: string[] = v.answer ?? [], tray: Spot[] = shown ? [...v.tray, ...answer.filter((id) => !v.tray.some((t: Spot) => t.toy === id)).map((id) => ({ toy: id }))] : v.tray;
  const cols = Math.ceil(tray.length / 2), z = Math.min(196, Math.floor(1060 / cols) - 18), trick: Trick = v.trick;
  const won = shown ? (Object.entries(v.said) as [string, { got: number }][]).filter(([, x]) => x.got).sort((a, b) => b[1].got - a[1].got) : [];
  const title = v.step === "look" ? "Remember this" : v.step === "cover" ? "No peeking..." : shown ? `${answer.map(toy).join(" and ")}!` : ASKS[trick];
  return (
    <>
      <div style={{ position: "absolute", left: 60, right: 190, top: 34, height: 84, display: "flex", flexDirection: v.step === "ask" ? "column-reverse" : "column", justifyContent: "center" }}>
        <div style={{ fontSize: 24 }}>{shown ? TOLD[trick] : v.step === "ask" ? HELPS[trick] : `Tray ${v.n} of ${v.of}${v.double ? ", worth double" : ""}`}</div>
        <h1 role="status" style={{ fontSize: title.length > 36 ? 38 : 46, lineHeight: 1.15, whiteSpace: "nowrap" }}>{title}</h1>
      </div>
      {!shown && v.step !== "cover" && <div style={{ position: "absolute", right: 60, top: 60 }}><Time room={room} /></div>}
      <div className="ms-tray">
        <div className="ms-toys" style={{ gridTemplateColumns: `repeat(${cols}, ${z + 18}px)` }}>
          {tray.map((t) => {
            const it = answer.includes(t.toy);
            return <span key={t.toy} className={`ms-toy ${shown ? (it ? "it" : "not") : ""}`}><img src={`/games/missing/${t.toy}.webp`} alt={toy(t.toy)} width={z} height={z} style={t.hue ? { filter: `hue-rotate(${t.hue}deg)` } : undefined} /></span>; // eslint-disable-line @next/next/no-img-element
          })}
        </div>
        <div className="ms-cloth" data-down={v.step === "cover" || undefined} />
      </div>
      <div style={{ position: "absolute", left: 60, right: 330, bottom: 34, height: 76, display: "flex", alignItems: "center", gap: 16, fontSize: 25 }}>
        {v.step === "ask" && <Done ids={v.table.map((r: any) => r.id)} done={v.done} who={who} />}
        {shown && (won.length ? won.slice(0, 8).map(([id, x]) => <span key={id} style={{ display: "flex", alignItems: "center", gap: 7 }}><Face p={who(id)} size={56} style={{ boxShadow: "0 0 0 4px #fff" }} /><b className="big">+{x.got}</b></span>) : "Nobody saw it. Not one of you.")}
      </div>
      {next(v.step === "look" ? "We're ready" : v.step === "cover" ? "Lift the cloth" : v.step === "ask" ? "Show it" : v.n < v.of ? "Next tray" : "The scores")}
    </>
  );
}

export default partyGame({
  id: "missing", cls: "ms", Stage, lobby: "How sharp are you?",
  about: "A tray of toys, a few seconds to look, and a cloth over the top. When it comes off, something has changed. What?",
  level: { easy: "Fewer toys, and they stay where they are.", hard: "Up to 12 toys, and they move about." },
  steps: [
    { t: "Look", d: "Every toy, its colour and where it lies. You don't know yet what you'll be asked.", pic: "party/eyes" },
    { t: "Wait", d: "The cloth goes over the tray, and somebody meddles with it.", pic: "missing/front" },
    { t: "Pick", d: "One toy is gone, new, replaced or another colour. The TV says which, you tap the toy on your phone.", pic: "party/phone" },
    { t: "Be quick", d: "5 points for the right answer, and up to 5 more for speed.", pic: "party/glass" },
  ],
  foot: "Eight trays. The last one counts double. You can play it alone too.",
});
