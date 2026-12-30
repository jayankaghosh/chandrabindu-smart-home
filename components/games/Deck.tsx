"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Clock, Face } from "./Parts";
import { buzz, Pic } from "./Front";
import { Done, EndPhone, Gap, Head, Mid, Sheet, Time, type StageProps } from "./party";
import type { PhoneGame } from "./types";
import "./deck.css";

// The screens Fill in the blank and Worst advice share (their rules are lib/games/deck.ts).

const up = (t: string) => t[0].toUpperCase() + t.slice(1);
/** The sentence, with the hole or what went into it. */
const Said = ({ prompt, card }: { prompt: string; card?: string }) => {
  const [a, b] = prompt.split("____");
  return b === undefined ? <>{prompt}</> : <>{a}{card ? <span className="dk-in">{a && !/[.?!:"] $/.test(a) ? card : up(card)}</span> : <span className="dk-hole" role="img" aria-label="blank" />}{b}</>;
};
const HEAT: Record<string, string> = { mild: "Mild", spicy: "Spicy", wild: "Wild, 18+" };

export function deckStage({ ask, vote, heat }: { /** Under the sentence while they choose. */ ask: string; vote: (judge: string) => string; heat?: boolean }) {
  return function Stage({ room, view: v, who, next }: StageProps) {
    const judge = v.judge && who(v.judge), many = v.options.length > 6, best = v.options.filter((o: any) => o.won);
    return (
      <>
        <div style={{ position: "absolute", left: 48, top: 32, display: "flex", gap: 14 }}><span className="pp-tag">{heat && `${HEAT[v.heat]}, `}{v.n} of {v.of}</span>{v.step !== "show" && <Time room={room} size={24} />}</div>
        {judge && <div style={{ position: "absolute", right: 122, top: 26, display: "flex", alignItems: "center", gap: 14, fontSize: 24 }}><span className="gg-cut" style={{ maxWidth: 420, lineHeight: 1.3 }}>{judge.name} judges</span><Face p={judge} size={62} style={{ boxShadow: "0 0 0 5px var(--ring)" }} /></div>}
        {v.step === "play" ? (
          <>
            <div key={v.n} className="dk-black pp-pop" style={{ position: "absolute", left: 60, right: 60, top: 116, height: 330 }}><h1 style={{ fontSize: v.prompt.length > 60 ? 54 : 64, lineHeight: 1.25 }}><Said prompt={v.prompt} /></h1></div>
            <div style={{ position: "absolute", left: 60, right: 330, top: 480 }}><p style={{ fontSize: 27, margin: "0 0 20px" }}>{ask}</p><div style={{ display: "flex" }}><Done ids={v.makers} done={v.played} who={who} /></div></div>
          </>
        ) : (
          <>
            <div className="dk-black" style={{ position: "absolute", left: 60, right: 60, top: 108, height: 124 }}><h1 style={{ fontSize: v.prompt.length > 60 ? 34 : 40, lineHeight: 1.22 }}><Said prompt={v.prompt} card={best.length === 1 ? best[0].text : undefined} /></h1></div>
            <div className="dk-grid" style={{ gridTemplateColumns: `repeat(${v.options.length > 4 || !many && v.options.length === 3 ? 3 : 2}, 1fr)`, gridAutoRows: many ? 112 : v.options.length > 4 ? 172 : v.options.length === 3 ? 220 : 172 }}>
              {v.options.map((o: any, i: number) => (
                <div key={i} className={`dk-card ${o.won ? "on" : ""} ${v.step === "show" && !o.won ? "off" : ""}`}>
                  <span style={{ fontSize: many ? (o.by && o.text.length > 44 ? 18 : 23) : 28 }}>{up(o.text)}</span>
                  {o.by && <span className="dk-by"><Face p={who(o.by)} size={34} /><span className="gg-cut">{who(o.by).name}</span>{o.n > 0 && <b>+{o.n}</b>}</span>}
                </div>
              ))}
            </div>
            <div style={{ position: "absolute", left: 60, right: 330, bottom: 34, fontSize: 25, display: "flex", alignItems: "center", gap: 20 }}>{v.step === "vote" ? <>{vote(judge?.name ?? "")}{!judge && <span className="pp-tag">{v.voted.length} of {room.players.length}</span>}</> : best.length ? null : "Nobody was chosen. Harsh."}</div>
          </>
        )}
        {next(v.step === "play" ? "Show them" : v.step === "vote" ? "Move on" : "Next")}
      </>
    );
  };
}

/** Their hand. One tap picks a card up, the button plays it: a card played by accident can't be taken back. */
function Hand({ v, act }: { v: any; act: (type: string, data?: unknown) => void }) {
  const [pick, set] = useState(""), [text, write] = useState<string | null>(null);
  if (text !== null) return <form className="pp-list" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { buzz(30); act("own", text); } }}><input type="text" aria-label="Your own" placeholder="Keep it short" maxLength={70} autoFocus autoComplete="off" value={text} onChange={(e) => write(e.target.value)} /><button className="gg-act" disabled={!text.trim()}>Play this</button><button type="button" className="gg-act soft" onClick={() => write(null)}>Back to my cards</button></form>;
  return (
    <>
      <div className="dk-hand">{v.hand.map((c: string) => <button key={c} aria-pressed={pick === c} onClick={() => { buzz(15); set(c); }}>{up(c)}</button>)}</div>
      <div className="dk-foot">
        {(v.own || v.swap) && !pick && <div style={{ display: "flex", gap: 10 }}>{v.own && <button className="gg-act soft" onClick={() => write("")}>Write my own</button>}{v.swap && <button className="gg-act soft" onClick={() => { buzz(30); act("swap"); }}>{v.own ? "New cards" : "New cards (once)"}</button>}</div>}
        {pick && <button className="gg-act" onClick={() => { buzz([30, 40, 30]); act("play", pick); }}>Play this card</button>}
      </div>
    </>
  );
}
function Choose({ v, act, label }: { v: any; act: (type: string, data?: unknown) => void; label: string }) {
  const [pick, set] = useState<number | null>(null), now = pick ?? v.vote;
  return <><div className="dk-hand">{v.options.map((o: any, i: number) => <button key={i} aria-pressed={now === i} disabled={o.mine} onClick={() => { buzz(15); set(i); }}>{up(o.text)}{o.mine && " (yours)"}</button>)}</div><div className="dk-foot"><button className="gg-act" disabled={now === null || now === v.vote} onClick={() => { buzz(30); act("vote", now); }}>{now !== null && now === v.vote ? "Voted" : label}</button></div></>;
}
export function deckPhone({ id, cls, judging, hand, choose, label }: { id: string; cls: string; judging?: string; hand: string; choose: string; label: string }): PhoneGame {
  return function Phone({ room, view: v, me, who, act }) {
    const mine = v.judge === me.id, time = <Clock endsAt={room.endsAt} />;
    useEffect(() => { if (mine && v.step === "vote") buzz([80, 60, 80]); }, [mine, v.step]);
    if (v.step === "end") return <EndPhone {...{ id, cls, room, view: v, me, who }} />;
    const q = <div className="dk-black"><Said prompt={v.prompt} /></div>, page = (t: ReactNode, s: ReactNode, rest: ReactNode) => <Sheet cls={cls}><Head p={me} t={t} s={s} />{rest}</Sheet>;
    if (v.step === "show") return page(v.got ? `+${v.got}` : mine ? "You have spoken" : "Not this time", `You have ${v.score} ${v.score === 1 ? "point" : "points"}`, <Mid><Pic src={v.got ? "party/stars" : `${id}/front`} z={190} />{v.played && <><p>You played</p><div className="big" style={{ fontSize: 26 }}>{up(v.played)}</div></>}</Mid>);
    if (v.options) return page(choose, time, <>{q}<Choose key={v.prompt} v={v} act={act} label={label} /></>);
    if (mine) return page("You are the judge", time, <>{q}<Mid><Pic src="party/eyes" z={170} /><p>{judging}</p></Mid></>);
    if (v.step === "play" && !v.played) return page(hand, time, <>{q}<Hand key={v.prompt} v={v} act={act} /></>);
    return page("Card played", v.step === "play" ? time : "Look at the TV", <>{q}<Gap /><Mid><p>You played</p><div className="big" style={{ fontSize: 28 }}>{up(v.played ?? "")}</div><p>{v.step === "play" ? "Now wait for the slow ones." : "Keep a straight face."}</p></Mid><Gap /></>);
  };
}
