"use client";

import { useEffect } from "react";
import { Clock, Face } from "./Parts";
import { buzz, Pic } from "./Front";
import { EndPhone, Gap, Head, Mid, Sheet, Star, Time, type StageProps } from "./party";
import type { PhoneGame } from "./types";

// The screens Don't say it and Act it out share: one of you has the card, the others shout.
const HOW: Record<string, [string, string]> = { got: ["Got it", "#1fae57"], skip: ["Skipped", "#7a6f8f"], slip: ["Said it!", "#e0123a"] };

export const cardStage = (verb: string, id: string) => function Stage({ room, view: v, who, next }: StageProps) {
  const p = who(v.holder), got = v.done.filter((d: any) => d.how === "got").length, last = v.done.at(-1);
  if (v.step === "ready") return <><div className="pp-mid"><Star p={p}><p style={{ fontSize: 32, margin: "8px 0 0" }}>You&rsquo;re up. Tap your phone when you&rsquo;re ready.</p>{v.watcher && <p style={{ fontSize: 25, margin: "14px 0 0" }}>{who(v.watcher).name} listens for the forbidden words.</p>}{v.twist && <div className="gg-card pp-pop" style={{ padding: "16px 30px", marginTop: 26 }}><div style={{ fontSize: 22 }}>With a twist</div><h2 style={{ fontSize: 36, marginTop: 4 }}>{v.twist}</h2></div>}</Star></div><span className="pp-tag" style={{ position: "absolute", left: 48, bottom: 44 }}>Turn {v.turn} of {v.turns}</span>{next("Start now")}</>;
  if (v.step === "recap") return (
    <><div style={{ position: "absolute", left: 60, top: 54, right: 200, display: "flex", alignItems: "center", gap: 22 }}><Face p={p} size={92} style={{ boxShadow: "0 0 0 6px var(--ring)" }} /><h1 className="gg-cut" style={{ fontSize: 50, lineHeight: 1.25 }}>{got ? `${got} for ${p.name}` : "Not a single one!"}</h1></div>
      <div style={{ position: "absolute", left: 60, right: 60, top: 182, display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>{v.done.slice(-12).map((d: any, i: number) => <div key={i} className="gg-card" style={{ display: "flex", alignItems: "center", gap: 14, padding: "8px 14px", minHeight: 58, fontSize: 23 }}><span className="gg-cut" style={{ flex: 1, fontSize: d.word.length > 30 ? 19 : undefined }}>{d.word}</span>{d.by && <Face p={who(d.by)} size={42} />}<b style={{ color: HOW[d.how][1] }}>{HOW[d.how][0]}</b></div>)}</div>
      {v.next && <span className="pp-tag" style={{ position: "absolute", left: 60, bottom: 44 }}>Next up: {who(v.next).name}</span>}{next("Next")}</>
  );
  return (
    <><Pic src={`${id}/front`} z={300} style={{ position: "absolute", left: 60, top: 60 }} />
      <div style={{ position: "absolute", left: 60, width: 300, top: 390, textAlign: "center" }}><Face p={p} size={110} style={{ boxShadow: "0 0 0 6px var(--ring)" }} /><h2 className="gg-cut" style={{ fontSize: 34, lineHeight: 1.3, marginTop: 14 }}>{p.name}</h2><div style={{ fontSize: 24 }}>{verb}</div></div>
      <div style={{ position: "absolute", left: 420, right: 60, top: 70, bottom: 120, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
        <div className="big" style={{ fontSize: 190, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}><Clock endsAt={room.endsAt} idle="…" /></div>
        <h1 style={{ fontSize: 54, marginTop: 18 }}>Shout it out!</h1>
        {v.twist && <span className="pp-tag" style={{ marginTop: 16, fontSize: 28 }}>{v.twist}</span>}
        <div role="status" className="gg-card" key={v.done.length} style={{ marginTop: 30, minWidth: 460, padding: "16px 26px", fontSize: 27, visibility: last ? "visible" : "hidden" }}>{last ? <span className="pp-pop" style={{ display: "inline-flex", alignItems: "center", gap: 14 }}>{last.by && <Face p={who(last.by)} size={46} />}{last.word}: <b style={{ color: HOW[last.how][1] }}>{HOW[last.how][0]}</b></span> : "-"}</div>
      </div>
      <span className="pp-tag" style={{ position: "absolute", left: 420, bottom: 46, fontSize: 28 }}>{got} so far</span>{next("End turn")}</>
  );
};

export const cardPhone = (id: string, cls: string, rule: string): PhoneGame => function Phone({ room, view: v, me, who, act }) {
  const up = v.mine && v.step === "ready", p = v.holder ? who(v.holder) : me;
  useEffect(() => { if (up) buzz([80, 60, 80]); }, [up]);
  if (v.step === "end") return <EndPhone {...{ id, cls, room, view: v, me, who }} />;
  const card = v.card && <div key={v.n} className="pp-card pp-pop"><div className="big">{v.card.word}</div>{v.card.ban && <div style={{ marginTop: 12, paddingTop: 10, borderTop: "3px dashed currentColor", display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "4px 14px", fontSize: 19, color: "#c4002f" }}>{v.card.ban.map((b: string) => <s key={b} style={{ textDecorationThickness: 2 }}>{b}</s>)}</div>}</div>;
  if (up) return <Sheet cls={cls}><Head p={me} t="You're up!" s={<>A minute, as many as you can. <Clock endsAt={room.endsAt} /></>} /><Mid><Pic src={`${id}/front`} z={200} /><p>{rule}</p>{v.twist && <div className="pp-card" style={{ width: "100%" }}><p>With a twist</p><div className="big" style={{ fontSize: 26 }}>{v.twist}</div></div>}</Mid><button className="gg-act" onClick={() => { buzz(40); act("go"); }}>I&rsquo;m ready</button></Sheet>;
  if (v.step === "play" && v.mine) return (
    <Sheet cls={cls}><div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14, paddingRight: 60 }}><Time room={room} /><span style={{ fontSize: 19 }}>{v.got} done{v.twist && <>. {v.twist}!</>}</span></div>{card}<Gap />
      <p style={{ textAlign: "center", marginBottom: 10 }}>{v.two ? "Did they get it?" : "Who got it?"}</p>
      <div className={v.guessers.length > 1 ? "pp-two" : "pp-list"}>{v.guessers.map((g: string) => <button key={g} className="pp-who" onClick={() => { buzz(30); act("got", { n: v.n, who: g }); }}><Face p={who(g)} size={46} /><span className="gg-cut">{who(g).name}</span></button>)}</div>
      <div className={v.two && v.card?.ban ? "pp-two" : "pp-list"} style={{ marginTop: 14 }}><button className="gg-act soft" style={{ minHeight: 54, fontSize: 20 }} disabled={!v.skips} onClick={() => act("skip", { n: v.n })}>Skip ({v.skips} left)</button>{v.two && v.card?.ban && <button className="gg-act hot" style={{ minHeight: 54, fontSize: 20 }} onClick={() => act("slip", { n: v.n })}>I said one</button>}</div></Sheet>
  );
  if (v.step === "play" && v.watch) return <Sheet cls={cls}><Head p={p} t={`Catch ${p.name} out`} s="Buzz if one of these words slips out" />{card}<Mid><button className="pp-buzz" onClick={() => { buzz(90); act("slip", { n: v.n }); }}>They<br />said it!</button></Mid></Sheet>;
  return <Sheet cls={cls}><Head p={p} t={v.step === "play" ? "Shout it out!" : v.step === "recap" ? "Time's up" : `${p.name} is up`} s={v.step === "play" ? <Clock endsAt={room.endsAt} /> : v.watch ? "You'll listen for the forbidden words" : `You have ${v.score} ${v.score === 1 ? "point" : "points"}`} /><Mid><Pic src={v.step === "play" ? "party/bubbles" : `${id}/front`} z={220} /><p style={{ fontSize: 21 }}>{v.step === "play" ? "Phone down, eyes up. Say anything that comes to mind." : v.step === "ready" ? "Get your guessing voice ready." : "Look at the TV to see what you missed."}</p></Mid></Sheet>;
};
