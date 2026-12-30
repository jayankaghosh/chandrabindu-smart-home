"use client";

import { useEffect, useState } from "react";
import { Face } from "../Parts";
import { buzz } from "../Front";
import type { PhoneGame } from "../types";
import { Die, useDie } from "./Die";
import "./ludo.css";

interface Choice { token: number; can: boolean; title: string; why: string }

const Phone: PhoneGame = ({ view: v, me, who, act }) => {
  const { face, settled } = useDie(v.dice, v.rolls);
  const [asked, setAsked] = useState(-1);
  const choices: Choice[] = v.choices ?? [];
  // The hub's own order of what is good: a capture, home, a star, then the first that can move.
  const best = (["Capture", "Get home", "Move to a star"].map((t) => choices.find((c) => c.can && c.title.startsWith(t))).find(Boolean) ?? choices.find((c) => c.can))?.token ?? 0;
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => { setPicked(null); setAsked(-1); }, [v.rolls, v.step]);
  const mine = v.mine && v.step === "roll";
  useEffect(() => { if (mine) buzz([80, 60, 80]); }, [mine, v.rolls]);
  const token = picked ?? best, letter = "ABCD"[token];
  const place = v.rank.indexOf(me.id);

  const head = (t: string, s: string) => (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <Face p={me} size={62} style={{ boxShadow: "0 0 0 4px var(--c)" }} />
      <div role="status" style={{ minWidth: 0, flex: 1 }}><h1 style={{ fontSize: 25 }}>{t}</h1><p style={{ fontSize: 18 }}>{s}</p></div>
      {v.step === "move" && v.mine && <Die n={face} size={62} rolling={!settled} />}
    </div>
  );
  const page = (body: React.ReactNode) => <div className={`gn ggp ld ${v.colour}`}>{body}</div>;

  if (v.step === "end") return page(<>{head(place === 0 ? "You win!" : `You came ${["first", "second", "third", "last"][place] ?? "close"}`, place === 0 ? "Try to be nice about it." : "The dice were clearly broken.")}<div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}><Die n={place === 0 ? 6 : 1} size={200} tilt={-9} /></div><p style={{ textAlign: "center" }}>Look at the TV for what's next.</p></>);
  if (v.mine && v.step === "move" && settled) {
    return page(
      <>
        {head(`You got a ${["", "one", "two", "three", "four", "five", "six"][v.dice]}`, "Which token moves?")}
        <div style={{ display: "grid", gap: 12, marginTop: 20 }}>
          {choices.map((c) => (
            <button key={c.token} className={`ldp-pick ${c.token === token ? "on" : ""}`} disabled={!c.can} aria-pressed={c.token === token} onClick={() => setPicked(c.token)}>
              <i aria-hidden>{"ABCD"[c.token]}</i><span><b>{c.title}</b><small>{c.why}</small></span>
            </button>
          ))}
        </div>
        <div style={{ flex: 1, minHeight: 14 }} />
        {v.dice === 6 && <p style={{ textAlign: "center", marginBottom: 12, fontSize: 18 }}>A six means you roll again after this</p>}
        <button className="gg-act" style={{ minHeight: 76 }} onClick={() => act("move", token)}>Move token {letter}</button>
      </>,
    );
  }
  const other = who(v.turn);
  const rolling = v.mine && !settled;
  const [title, text] = place >= 0 ? ["All home!", "Watch the others suffer."] : mine ? [`Your turn, ${me.name}`, `You are ${v.colour}`] : v.mine ? [rolling ? "Rolling" : v.note ? "Bad luck" : "Nice move", `You are ${v.colour}`] : [`${other.name}'s turn`, `You are ${v.colour}`];
  const said = rolling ? "" : v.note === "sixes" && v.mine ? "Three sixes in a row. That's your turn gone." : v.note === "stuck" && v.mine ? "Nothing can move with that." : mine ? "Give it a good shake." : v.moved?.hit.includes(me.id) && settled ? `${other.name} sent your token back to the yard.` : "Watch the board on the TV.";
  return page(
    <>
      {head(title, text)}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 34, padding: "20px 0" }}>
        <Die n={face} size={190} tilt={-9} rolling={!settled} />
        <p style={{ textAlign: "center", fontSize: 20 }}>{said}</p>
      </div>
      {mine && <button className="gg-act" disabled={asked === v.rolls} onClick={() => { setAsked(v.rolls); buzz(30); act("roll"); }} style={{ minHeight: 92, fontSize: 34, background: "var(--c)", color: "var(--i)", border: "3px solid #fff" }}>Roll</button>}
    </>,
  );
};
export default Phone;
