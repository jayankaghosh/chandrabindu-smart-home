"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Clock, Face } from "../Parts";
import { buzz, Pic } from "../Front";
import type { PhoneGame } from "../types";
import { Card, cardName, cards, COLOUR, Mark, told, type Seat, type Taking } from "./Cards";
import "./uno.css";

const Colours = ({ onPick }: { onPick: (c: string) => void }) => (
  <div className="un-pick">{Object.entries(COLOUR).map(([c, name]) => <button key={c} className={`un-${c}`} onClick={() => { buzz(30); onPick(c); }}><Mark c={c} z={60} />{name}</button>)}</div>
);

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const t: Taking | null = v.taking, mine = v.turn === me.id && v.step !== "end" && !t, hand: string[] = v.hand, all: Seat[] = v.players;
  const [wild, setWild] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (mine) buzz([80, 60, 80]); }, [mine]);
  useEffect(() => {
    setWild(null);
    box.current?.querySelector(".can")?.scrollIntoView({ block: "nearest" });
  }, [v.turns, v.step]);

  // Every card that comes in is felt, and seen: the hand scrolls to it.
  const drew = v.drew?.id === me.id ? v.drew.n : 0;
  useEffect(() => {
    if (!drew) return;
    buzz(30);
    box.current?.querySelector(".new")?.scrollIntoView({ block: "nearest" });
  }, [drew]);

  const name = (id: string) => (id === me.id ? "You" : who(id).name);
  const page = (body: ReactNode) => <div className="gn ggp un" style={{ gap: 10 }}>{body}</div>;
  const head = (t: string, s: ReactNode) => (
    <div style={{ display: "flex", alignItems: "center", gap: 12, flex: "none" }}><Face p={me} size={52} style={{ boxShadow: "0 0 0 4px #fff8e4" }} />
      <div role="status" style={{ minWidth: 0, flex: 1 }}><h1 style={{ fontSize: t.length > 18 ? 19 : 25, lineHeight: 1.1, paddingRight: 62, overflowWrap: "anywhere" }}>{t}</h1><p className="gg-cut" style={{ fontSize: 16 }}>{s}</p></div></div>
  );

  if (v.step === "end") {
    const won = v.winner === me.id, by = who(v.winner).name;
    return page(
      <>
        {head(won ? "You win!" : `${by} wins`, won ? "Nothing left. Well played." : `You still had ${cards(hand.length)}.`)}
        <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center" }}><Pic src={won ? "uno/win" : "uno/front"} z={250} /></div>
        <div className="gg-card" style={{ padding: "12px 18px", overflowY: "auto", maxHeight: "36vh" }}>
          {[...all].sort((a, b) => b.wins - a.wins).map((p) => <div key={p.id} style={{ display: "flex", gap: 12, fontSize: 18, lineHeight: 1.6 }}><span className="gg-cut" style={{ flex: 1 }}>{name(p.id)}</span><b>{p.wins} won</b></div>)}
        </div>
        <p style={{ textAlign: "center", fontSize: 17 }}>Another round? It starts from the TV.</p>
      </>,
    );
  }

  const clock = <Clock endsAt={room.endsAt} />, [title, after] = told(v.last, name);
  if (mine && (wild || v.step === "colour")) {
    return page(
      <>
        {head("Pick a colour", <>{clock}&ensp;{wild ? `For ${cardName(wild)}` : "The first card is a Wild"}</>)}
        <Colours onPick={(c) => (wild ? act("play", { card: wild, colour: c, turns: v.turns }) : act("colour", c))} />
        {wild && <button className="gg-act soft" onClick={() => setWild(null)}>Play something else</button>}
      </>,
    );
  }

  // Whoever plays next comes first.
  const at = all.findIndex((p) => p.id === me.id), others = all.slice(1).map((_, i) => all[(at + v.dir * (i + 1) + all.length) % all.length]);
  const fits = v.step === "drawn" && mine, say = v.open === me.id || (mine && hand.length === 2 && !all[at]?.uno);
  const catching = v.open && v.open !== me.id;
  const across = hand.length > 15 ? 6 : hand.length > 8 ? 5 : 4;
  return page(
    <>
      {t ? head(`${t.id === me.id ? "You draw" : `${who(t.id).name} draws`} ${cards(t.of)}`, t.left === t.of ? title : `${t.of - t.left} of ${t.of}`) : head(mine ? "Your turn!" : `${who(v.turn).name}'s turn`, mine ? <>{clock}&ensp;{fits ? "That one fits. Play it?" : v.can.length ? "Play a marked card, or draw" : "Nothing fits. Draw a card"}</> : v.step === "colour" ? "Picking the first colour" : title)}
      <div className="un-seats">{others.map((p) => <span key={p.id} className={p.id === (t?.id ?? v.turn) ? "on" : ""}><span className="gg-cut">{who(p.id).name}</span><b className={p.uno ? "uno" : ""} aria-label={cards(p.n)}>{p.uno ? "Uno!" : p.n}</b></span>)}</div>
      <div className={v.colour ? `un-${v.colour}` : ""} style={{ display: "flex", alignItems: "center", gap: 18, flex: "none" }}>
        <Card card={v.top} w={72} />
        <div style={{ minWidth: 0 }}>{v.colour && <span className="un-pill" style={{ fontSize: 22, margin: 5 }}><Mark c={v.colour} z={26} className="un-mark" />{COLOUR[v.colour]}</span>}
          <p style={{ fontSize: 16, lineHeight: 1.25, marginTop: 6, maxHeight: 40, overflow: "hidden" }}>{mine ? `${title}. ${after}` : after}</p></div>
      </div>
      <div ref={box} className={`un-hand ${mine ? "mine" : ""}`} style={{ gridTemplateColumns: `repeat(${across}, minmax(0, 1fr))` }}>
        {hand.map((c, i) => {
          // The same card twice: only the last of them is the new one. Its key changes with every draw, so it drops in again.
          const can = v.can.includes(c), isNew = c === v.fresh && hand[i + 1] !== c;
          return <button key={isNew ? `n${drew}` : i} className={`${can ? "can" : ""} ${isNew ? "new" : ""}`} disabled={!can} aria-label={cardName(c)} onClick={() => { if (c[0] === "w") return setWild(c); buzz(30); act("play", { card: c, turns: v.turns }); }}><Card card={c} /></button>;
        })}
      </div>
      <div className="un-acts">
        {fits ? <button className="gg-act soft" onClick={() => act("keep")}>Keep it</button> : <button className="gg-act soft" disabled={!mine} onClick={() => act("draw")}>Draw a card</button>}
        {catching ? <button className="gg-act" style={{ fontSize: who(v.open).name.length > 9 ? 17 : 22, overflowWrap: "anywhere" }} onClick={() => { buzz(30); act("catch"); }}>Catch {who(v.open).name}!</button> : <button className="gg-act" disabled={!say} onClick={() => { buzz(30); act("uno"); }}>{all[at]?.uno ? "Uno said" : "Uno!"}</button>}
      </div>
    </>,
  );
};
export default Phone;
