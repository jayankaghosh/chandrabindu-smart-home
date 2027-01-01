"use client";

import { useEffect, useRef, useState } from "react";
import { Face } from "../Parts";
import { buzz } from "../Front";
import type { PhoneGame } from "../types";
import { Board, SIZE, spot, useWalk, type Seat } from "./Board";
import { Die, useDie } from "./Die";
import "./ludo.css";

/** The middle of a token on the drawn board; spot() says where its foot stands, inside the board's frame of 18. */
const middle = (s: Seat, i: number): [number, number] => { const [x, y] = spot(s.colour, i, s.at[i]); return [x + 18, y + 14]; };

/** The TV's board, as wide as the phone. A tap moves the nearest token that can move: on a phone a token is smaller than a finger. */
function Touch({ seats, me, choices, onPick, onUnsure }: { seats: Seat[]; me: Seat; choices: { token: number; title: string }[]; onPick: (token: number) => void; onUnsure: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0);
  useEffect(() => {
    const see = new ResizeObserver(([e]) => setK(e.contentRect.width / SIZE));
    see.observe(box.current!);
    return () => see.disconnect();
  }, []);
  const tap = (e: React.MouseEvent) => {
    const r = box.current!.getBoundingClientRect();
    const near = choices.map((c) => { const [x, y] = middle(me, c.token); return { ...c, far: Math.hypot(e.clientX - r.left - x * k, e.clientY - r.top - y * k) }; }).sort((a, b) => a.far - b.far);
    if (!near.length || near[0].far > 48) return;
    // A move can't be taken back, so a tap between two tokens isn't guessed at.
    const other = near.find((c) => me.at[c.token] !== me.at[near[0].token]);
    if (other && other.far - near[0].far < 8) onUnsure();
    else onPick(near[0].token);
  };
  return (
    <div ref={box} className={`ldp-board ${choices.length ? "pick" : ""}`} onClick={tap}>
      {k > 0 && <Board all={seats} can={choices.map((c) => c.token)} turn={me.id} style={{ position: "absolute", left: 0, top: 0, transform: `scale(${k})`, transformOrigin: "0 0" }} />}
      {choices.map((c) => { const [x, y] = middle(me, c.token); return <button key={c.token} aria-label={c.title} onClick={(e) => { e.stopPropagation(); onPick(c.token); }} style={{ left: x * k, top: y * k }} />; })}
    </div>
  );
}

const Phone: PhoneGame = ({ view: v, me, who, act }) => {
  const { face, settled } = useDie(v.dice, v.rolls);
  const shown = useWalk(v.seats, v.rolls, v.moved);
  const [asked, setAsked] = useState(-1);
  const [unsure, setUnsure] = useState(false);
  useEffect(() => { setAsked(-1); setUnsure(false); }, [v.rolls, v.step]);
  const mine = v.mine && v.step === "roll";
  useEffect(() => { if (mine) buzz([80, 60, 80]); }, [mine, v.rolls]);
  const place = v.rank.indexOf(me.id);

  const head = (t: string, s: string, die = true) => (
    <div style={{ display: "flex", alignItems: "center", gap: 14, minHeight: 84 }}>
      <Face p={me} size={56} style={{ boxShadow: "0 0 0 4px var(--c)" }} />
      <div role="status" style={{ minWidth: 0, flex: 1 }}><h1 style={{ fontSize: 22 }}>{t}</h1><p style={{ fontSize: 17 }}>{s}</p></div>
      {die && <Die n={face} size={60} tilt={-6} rolling={!settled} />}
    </div>
  );
  const page = (body: React.ReactNode) => <div className={`gn ggp ld ${v.colour}`}>{body}</div>;

  if (v.step === "end") return page(<>{head(place === 0 ? "You win!" : `You came ${["first", "second", "third", "last"][place] ?? "close"}`, place === 0 ? "Try to be nice about it." : "The dice were clearly broken.", false)}<div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}><Die n={place === 0 ? 6 : 1} size={200} tilt={-9} /></div><p style={{ textAlign: "center" }}>Look at the TV for what's next.</p></>);

  const other = who(v.turn), got = `You got a ${["", "one", "two", "three", "four", "five", "six"][v.dice]}`, colour = `You are ${v.colour}`;
  const choices = settled ? v.choices ?? [] : [];
  const [title, text] = place >= 0 ? ["All home!", "Watch the others suffer."]
    : !v.mine ? [`${other.name}'s turn`, colour]
    : mine ? ["Your turn", colour]
    : !settled ? ["Rolling", colour]
    : v.note ? ["Bad luck", colour]
    : v.step === "show" ? ["Nice move", colour]
    : [got, v.only ? "Only one can move, so it goes" : "Tap the token to move"];
  const said = !settled ? "" : choices.length ? (unsure ? "Those two are close together. Tap right on the one you mean." : v.dice === 6 ? "A six means you roll again after this." : "")
    : v.note === "sixes" && v.mine ? "Three sixes in a row. That's your turn gone." : v.note === "stuck" && v.mine ? "Nothing can move with that." : mine ? "Give it a good shake." : v.moved?.hit.includes(me.id) ? `${other.name} sent your token back to the yard.` : "";
  return page(
    <>
      {head(title, text)}
      <Touch seats={shown} me={shown.find((s) => s.id === me.id) ?? v.seats.find((s: Seat) => s.id === me.id)} choices={choices} onPick={(token) => { buzz(30); act("move", token); }} onUnsure={() => setUnsure(true)} />
      <p role="status" style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", fontSize: 19, minHeight: 56, margin: 0 }}>{said}</p>
      {mine && <button className="gg-act" disabled={asked === v.rolls} onClick={() => { setAsked(v.rolls); buzz(30); act("roll"); }} style={{ minHeight: 76, fontSize: 34, background: "var(--c)", color: "var(--i)", border: "3px solid #fff" }}>Roll</button>}
    </>,
  );
};
export default Phone;
