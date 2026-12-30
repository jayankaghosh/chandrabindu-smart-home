"use client";

import { useState, type CSSProperties } from "react";
import { Clock, Face, listNames, QrCode, typed } from "../Parts";
import { Crowd, EndButtons, Facts, HowTo, JoinCard, LevelPick, Lines, Pic, StartButtons, seats, useLevel } from "../Front";
import type { TvGame } from "../types";
import type { Hit } from "@/lib/games/six";
import { Dots, runs } from "./Bits";
import { Ground } from "./Ground";
import "./six.css";

const Details: TvGame["Details"] = ({ onStart, onHow }) => (
  <div className="gg sx side">
    <Pic src="six/front" z={560} style={{ position: "absolute", left: 60, top: 80 }} />
    <div style={{ position: "absolute", left: 700, right: 50, top: 48 }}>
      <h1 style={{ fontSize: 96 }}>Six<br />hitter</h1>
      <p style={{ fontSize: 26, lineHeight: 1.4, margin: "14px 0 20px" }}>Six balls, one tap each. Everyone on the sofa is suddenly a batting coach.</p>
      <div className="gg-line" style={{ display: "block", padding: "16px 24px", fontSize: 23, lineHeight: 1.5, marginBottom: 28 }}>Watch the ball on the TV.<br />Tap left, straight or right as it reaches the bat.<br />Perfect timing clears the ropes, fielder or not.</div>
      <StartButtons onStart={onStart} onHow={onHow} />
      <Facts id="six" style={{ marginTop: 34 }} />
    </div>
  </div>
);

const How: TvGame["How"] = ({ onStart }) => (
  <HowTo className="sx dark" onStart={onStart} foot="The gold ball counts double. Two wickets and you're out. Best score wins, and a tie means a super over." steps={[
    { t: "Watch the TV", d: "Fast, slow, bouncing, turning. No two bowlers are alike.", pic: <Pic src="six/ball" z={150} /> },
    { t: "Tap in time", d: "Where you tap is where it goes. When you tap is how far.", pic: <Pic src="six/front" z={200} /> },
    { t: "Mind the gap", d: "Only a perfect hit beats a fielder. A poor one gets caught.", pic: <img src="/games/six/up.webp" alt="" width={150} height={200} /> },
    { t: "Or leave it", d: "Too wide to reach? Don't touch it, and you get a run.", pic: <img src="/games/six/stumps.webp" alt="" width={170} height={191} /> },
  ]} />
);

const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap }) => {
  const [turns, setTurns] = useState<1 | 3>(1), [level, setLevel] = useLevel();
  const s = seats(people, min, max), z = people.length > 21 ? 56 : people.length > 10 ? 68 : people.length > 5 ? 84 : 104;
  return (
    <div className="gg sx dark">
      <div style={{ position: "absolute", left: 56, top: 40 }}><h1 style={{ fontSize: 58 }}>Who is batting?</h1><div role="status" style={{ fontSize: 25, marginTop: 6 }}>{s.n ? `${s.n} ${s.n === 1 ? "is" : "are"} in. ` : ""}One is enough, and there is no limit.</div></div>
      <Crowd people={people} onTap={onTap} size={z} room={people.length < 28} style={{ position: "absolute", left: 62, top: 160, width: 740, gap: z < 80 ? "12px 14px" : undefined }} />
      <LevelPick level={level} onPick={setLevel} say={{ easy: "Slower balls, three wickets.", hard: "Quick, two wickets, for the record." }} style={{ position: "absolute", left: 60, top: 484 }} />
      <div className="gg-row" style={{ position: "absolute", left: 400, top: 484, gap: 12 }}>
        {([1, 3] as const).map((n) => <button key={n} className="gg-btn pick" aria-pressed={turns === n} onClick={() => setTurns(n)} style={{ minHeight: 54, padding: "0 20px" }}>{n === 1 ? "One over" : "Three, best counts"}</button>)}
      </div>
      <button className="gg-btn go" data-first disabled={!s.ready} onClick={() => onStart({ turns, level })} style={{ position: "absolute", left: 60, bottom: 38 }}>Start Game</button>
      <JoinCard qr={qr} size={290} foot="Join late if you like" style={{ position: "absolute", right: 56, top: 92, width: 380 }} />
    </div>
  );
};

const WORDS: Record<Hit["how"], string[]> = {
  six: ["SIX!"], four: ["FOUR!"], two: ["Two"], one: ["Just one"], stopped: ["Straight to the fielder"], edge: ["Off the edge"], missed: ["Missed it"], left: ["Left alone"], wide: ["Wide!"],
};
const SIX_LINES = ["That one needs a passport", "Someone is not getting their ball back", "Row Z sends its regards", "The neighbours have been informed", "Middled. Absolutely middled"];
/** What happened, in big letters, and why. */
function told(h: Hit, kind: string): [string, string] {
  const late = Math.abs(h.off) < 12 ? "" : h.off < 0 ? "early" : "late";
  if (h.out === "bowled") return ["Bowled!", h.swung ? `${kind}, and you were ${late}` : "It helps to swing"];
  if (h.out === "caught") return ["Caught!", `A bit ${late}, and straight to a fielder`];
  if (h.how === "six") return ["SIX!", SIX_LINES[(h.at >> 4) % SIX_LINES.length]];
  if (h.how === "wide") return ["Wide", "Well left. A free run"];
  if (h.how === "left") return [WORDS.left[0], "It was going past anyway"];
  if (h.how === "missed") return [WORDS.missed[0], `${kind}. ${late ? `Too ${late}` : "Nowhere near it"}`];
  return [WORDS[h.how][0], h.how === "four" ? `A touch ${late || "off"} from a six` : h.how === "one" ? "Well hit, but there was a fielder" : late ? `A bit ${late}` : kind];
}
const Bits = () => <div className="sx-bits" aria-hidden>{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ "--c": ["#ffd21f", "#ff3d2e", "#fff", "#1fa8ff"][i % 4], "--x": `${Math.round(Math.cos(i * 1.7) * (260 + (i % 5) * 80))}px`, "--y": `${-120 + ((i * 97) % 420)}px` } as CSSProperties} />)}</div>;
const Play: TvGame["Play"] = ({ room, view: v, qr, who, act, onAgain, onMore, onOther }) => {
  const list: string[] = v.ranked, lead = list[0], queue: string[] = v.queue;
  if (v.step === "end") {
    const shown = list.filter((id) => who(id).id).slice(0, 7), win = shown[0], same = shown.filter((id) => v.best[id] === v.best[win] && (v.tie?.[id] ?? 0) === (v.tie?.[win] ?? 0));
    const names = listNames(same.map((id) => who(id).name)), solo = list.length === 1, best = v.best[win] ?? 0;
    return (
      <div className="gg sx dark">
        <div style={{ position: "absolute", left: 56, top: 44, width: 600 }}>
          <Lines size={56} rows={shown.map((id, i) => ({ p: who(id), n: v.best[id], on: i === 0, sub: v.tie && id in v.tie ? `${runs(v.tie[id])} in the super over` : undefined }))} />
          {list.length > 7 && <p style={{ fontSize: 22 }}>{list.length - 7} more played.</p>}
        </div>
        <div style={{ position: "absolute", left: 720, right: 50, top: 48 }}>
          <h1 style={{ fontSize: names.length > 9 ? 48 : 62 }}>{!best ? "Nobody troubled the scorer" : solo ? runs(best) : `${names} ${same.length > 1 ? "win" : "wins"}!`}</h1>
          <p style={{ fontSize: 25, lineHeight: 1.35, margin: "8px 0 24px" }}>{!best ? "The bowlers would like to thank you all." : v.broke ? "And that's a new house record." : solo ? (v.record ? `The house record is ${v.record.score}.` : "Not bad for a sofa.") : `${runs(best)}, and already asking for a trophy.`}</p>
          {v.record && <div className="gg-line" style={{ padding: "14px 22px", gap: 20 }}><span className="big" style={{ fontSize: 54 }}>{v.record.score}</span><span style={{ fontSize: 22, lineHeight: 1.35 }}>House record<br />{v.record.name}, {new Date(v.record.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span></div>}
          <EndButtons onAgain={onAgain} onMore={onMore} onOther={onOther} style={{ marginTop: 32, flexDirection: "column", alignItems: "flex-start", gap: 24 }} />
        </div>
      </div>
    );
  }
  const up = queue[0] ? who(queue[0]) : null;
  if (v.step === "next") {
    const e = v.ended, done = e && who(e.id), short = e && lead && lead !== e.id ? v.best[lead] - e.runs : 0;
    const need = v.tie ? "Three balls, winner takes it" : up && lead && lead !== up.id ? `Needs ${v.best[lead] + 1} to take the lead` : "Sets the first score";
    return (
      <div className="gg sx side">
        <Ground ball={null} hit={null} look={v.bowler.look} moving={false} skew={room.skew} />
        <div style={{ position: "absolute", left: 740, right: 50, top: done ? 48 : 110 }}>
          {done ? <><h1 style={{ fontSize: 72 }}>{e.runs ? runs(e.runs) : "A duck!"}</h1>
            <div style={{ display: "flex", alignItems: "center", gap: 20, margin: "12px 0 22px" }}><Face p={done} size={88} style={{ boxShadow: "0 0 0 6px #fff" }} /><div style={{ fontSize: 25, lineHeight: 1.35 }}>{done.name}{e.sixes ? `, with ${e.sixes} ${e.sixes === 1 ? "six" : "sixes"}` : ""}.<br />{v.broke && v.record?.score === e.runs ? "A new house record!" : short > 0 ? `${short} short of ${who(lead).name}.` : list.length > 1 ? "That's the one to beat." : e.out ? "Out, but not forgotten." : "Saw out the whole over."}</div></div></>
            : <h1 style={{ fontSize: 66, marginBottom: 22 }}>Pads on!</h1>}
          {up && <>
            {v.tie && <p style={{ fontSize: 25, margin: "0 0 14px" }}>It&rsquo;s a tie! {listNames(Object.keys(v.tie).map((id) => who(id).name))} play a super over.</p>}
            <div className="gg-line" style={{ display: "block", padding: "16px 22px" }}><div style={{ fontSize: 22 }}>Next up in <Clock endsAt={room.endsAt} /></div>
              <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 10 }}><Face p={up} size={80} style={{ boxShadow: "0 0 0 5px #ffd21f" }} /><div style={{ minWidth: 0 }}><h2 className="gg-cut" style={{ fontSize: 38 }}>{up.name}</h2><div style={{ fontSize: 22, marginTop: 2 }}>{need}</div></div></div></div>
            <p style={{ fontSize: 23, lineHeight: 1.35, margin: "16px 4px 0" }}>Bowling: <b>{v.bowler.name}</b><br />{v.bowler.say}</p>
            <div className="gg-row" style={{ marginTop: 24, gap: 24 }}><button className="gg-btn go" data-first onClick={() => act("go")}>{up.name}, go</button>{v.left > 1 && <button className="gg-btn" onClick={() => act("skip")}>Skip {up.name}</button>}</div>
          </>}
        </div>
      </div>
    );
  }
  const n = v.now, me = who(n.id), rival = list.find((id) => id !== n.id), beat = rival ? v.best[rival] - n.runs + 1 : 0, h: Hit | null = v.hit;
  const words = h && told(h, v.kind), wait = !h ? 0 : h.out === "caught" ? 1.4 : h.how === "six" ? 0.55 : h.how === "four" ? 0.6 : 0.35;
  return (
    <div className="gg sx">
      <Ground ball={v.ball} hit={h} look={v.bowler.look} moving={!room.paused} skew={room.skew} />
      {v.ball.gold && !h && <div className="sx-gold">Gold ball: counts double</div>}
      {h && words && <div key={v.ball.n} className="sx-say" role="status" style={{ "--wait": `${wait}s` } as CSSProperties}><div className={`big ${h.how === "six" ? "six" : h.out ? "w" : ""}`} style={h.how === "six" || h.how === "four" || h.out ? undefined : { fontSize: 100 }}>{words[0]}{v.ball.gold && h.runs > 1 ? ` ×2` : ""}</div><span>{words[1]}</span></div>}
      {h?.how === "six" && <Bits key={`b${v.ball.n}`} />}
      <div className="gn-low sx-bar">
        <div style={{ background: "#ff3d2e" }}><Face p={me} size={64} style={{ boxShadow: "0 0 0 4px #fff" }} /><h2 className="gg-cut" style={{ fontSize: 34, maxWidth: 190 }}>{me.name}</h2></div>
        <div><span className="big" style={{ fontSize: 66 }}>{n.runs}</span><span style={{ fontSize: 21, lineHeight: 1.2 }}>{n.runs === 1 ? "run" : "runs"}<br />{v.lives - n.outs} {v.lives - n.outs === 1 ? "wicket" : "wickets"} left</span></div>
        <div style={{ gap: 8, padding: "0 8px" }}><Dots marks={n.marks.slice(-8)} togo={v.balls - n.bowled} gold={v.ball.gold && !h} /></div>
        <div style={{ flex: 1, minWidth: 0, justifyContent: "flex-end", textAlign: "right", fontSize: 21, lineHeight: 1.25 }}><span className="gg-cut">{v.bowler.name} bowling<br />{v.tie ? "Super over" : !rival ? (v.record ? `House record: ${v.record.score}` : "Nobody to beat yet") : beat > 0 ? `${beat} to beat ${who(rival).name}` : "In the lead!"}</span></div>
      </div>
      {qr && <div style={{ position: "absolute", right: 22, bottom: 128, display: "flex", alignItems: "center", gap: 12, padding: 8, borderRadius: 12, background: "#0b2a66", fontSize: 17, lineHeight: 1.3 }}><div style={{ background: "#fff", padding: 4 }}><QrCode qr={qr} size={84} /></div><div style={{ whiteSpace: "nowrap", paddingRight: 8 }}>Still room.<br />{typed(qr)}<br /><b>{qr.code}</b></div></div>}
    </div>
  );
};

const game: TvGame = { Details, How, Lobby, Play };
export default game;
