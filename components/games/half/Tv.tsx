"use client";

import { makeFood, type Line } from "@/lib/games/halfShapes";
import { Clock, Face, listNames, QrCode, typed } from "../Parts";
import { Crowd, EndButtons, Facts, HowTo, JoinCard, LevelPick, Lines, Pic, StartButtons, seats, useLevel } from "../Front";
import type { TvGame } from "../types";
import { ASK, Bite, Cut, praise, split } from "./Food";
import "./half.css";

const Details: TvGame["Details"] = ({ onStart, onHow }) => (
  <div className="gg hf">
    <div className="hf-board" style={{ position: "absolute", left: 50, top: 80, width: 560, height: 560 }}><Pic src="half/front" z={480} /></div>
    <div style={{ position: "absolute", left: 670, right: 50, top: 52 }}>
      <h1 style={{ fontSize: 76 }}>Cut<br />in half</h1>
      <p style={{ fontSize: 26, lineHeight: 1.4, margin: "18px 0" }}>One straight cut. It&rsquo;s easy with a square. You won&rsquo;t be getting a square.</p>
      <div className="gg-line" style={{ display: "block", padding: "16px 24px", fontSize: 23, lineHeight: 1.5, marginBottom: 28 }}>Everyone gets the same piece of food.<br />Draw your cut on your phone.<br />The hub weighs both sides, to the crumb.</div>
      <StartButtons onStart={onStart} onHow={onHow} />
      <Facts id="half" style={{ marginTop: 36 }} />
    </div>
  </div>
);

const flat = () => 0.42;
const EG = makeFood("croissant", flat), CUT: Line = [-8, -90, 6, 90];
const How: TvGame["How"] = ({ onStart }) => (
  <HowTo className="hf" onStart={onStart} foot="A perfect cut is 100 points. Every one percent you're off costs you 8. Later rounds get mean." steps={[
    { t: "Look", d: "The same piece of food on the TV and on every phone.", pic: <Cut foods={[EG]} line={null} z={205} /> },
    { t: "Draw", d: "Drag a line across it. Move the ends until you're happy.", pic: <svg width="205" height="205" viewBox="-112 -112 224 224"><Bite food={EG} /><line x1={-9} y1={-104} x2={7} y2={104} className="hf-knife" /></svg> },
    { t: "Cut", d: "One go. No crumbs back.", pic: <Cut foods={[EG]} line={CUT} gap={12} z={205} /> },
    { t: "Argue", d: "Thirds, quarters, two at once, and one from memory.", pic: <span className="big" style={{ fontSize: 40 }}>49.6 / 50.4</span> },
  ]} />
);

const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap }) => {
  const [level, setLevel] = useLevel(), s = seats(people, min, max);
  return (
    <div className="gg hf">
      <div style={{ position: "absolute", left: 56, top: 44 }}><h1 style={{ fontSize: 46 }}>Who has a steady hand?</h1><div role="status" style={{ fontSize: 25, marginTop: 12 }}>{s.note}</div></div>
      <Crowd people={people} onTap={onTap} size={people.length > 8 ? 76 : people.length > 3 ? 92 : 124} room={!s.full} style={{ position: "absolute", left: 62, top: 172, width: 740 }} />
      <LevelPick level={level} onPick={setLevel} say={{ easy: "Five rounds, mostly halves, and time to think.", hard: "Eight rounds: thirds, two at once, from memory." }} style={{ position: "absolute", left: 60, top: 490 }} />
      <button className="gg-btn go" data-first disabled={!s.ready} onClick={() => onStart({ level })} style={{ position: "absolute", left: 60, bottom: 38 }}>Start Game</button>
      <JoinCard qr={qr} size={280} foot="Join late if you like" style={{ position: "absolute", right: 56, top: 92, width: 380 }} />
    </div>
  );
};

const PERFECT: Record<string, string> = { third: "33.3 / 66.7", quarter: "25 / 75", both: "50% and 50%" };
const Play: TvGame["Play"] = ({ room, view: v, qr, who, act, onAgain, onMore, onOther }) => {
  const list: string[] = v.ranked, solo = list.length === 1;
  if (v.step === "end") {
    const shown = list.filter((id) => who(id).id), win = shown[0], top = v.average[win] ?? 0, same = shown.filter((id) => v.average[id] === top), names = listNames(same.map((id) => who(id).name));
    return (
      <div className="gg hf">
        <Lines size={shown.length > 8 ? 40 : 54} rows={shown.map((id) => ({ p: who(id), n: v.average[id], on: v.average[id] === top }))} style={{ position: "absolute", left: 56, top: 48, width: 580, gap: shown.length > 8 ? 4 : 8 }} />
        <div style={{ position: "absolute", left: 700, right: 50, top: 48 }}>
          <h1 style={{ fontSize: names.length > 9 ? 40 : 50 }}>{!top ? "Order a takeaway" : solo ? `${top} out of 100` : `${names} ${same.length > 1 ? "win" : "wins"}!`}</h1>
          <p style={{ fontSize: 25, lineHeight: 1.35, margin: "14px 0 24px" }}>{!top ? "Nobody here should be given a knife." : v.broke ? "A new house record, too." : solo ? (v.record ? `The house record is ${v.record.score}.` : "The cake is safe with you.") : `${top} out of 100. You're cutting the next birthday cake.`}</p>
          {v.record && <div className="gg-line" style={{ padding: "14px 22px", gap: 20 }}><span className="big" style={{ fontSize: 46 }}>{v.record.score}</span><span style={{ fontSize: 22, lineHeight: 1.35 }}>House record<br />{v.record.name}, {new Date(v.record.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span></div>}
          <EndButtons onAgain={onAgain} onMore={onMore} onOther={onOther} style={{ marginTop: 32, flexDirection: "column", alignItems: "flex-start", gap: 24 }} />
        </div>
      </div>
    );
  }
  const [title, text] = ASK[v.ask];
  if (v.step === "show") {
    const ids = list.filter((id) => who(id).id).sort((a, b) => (v.cuts[a]?.off ?? 999) - (v.cuts[b]?.off ?? 999)), n = ids.length;
    const [w, z] = n > 8 ? [186, 126] : n > 4 ? [280, 158] : n > 2 ? [280, 250] : [440, 340], small = n > 8;
    return (
      <div className="gg hf">
        <div style={{ position: "absolute", left: 56, right: 130, top: 22, display: "flex", alignItems: "center", gap: 28 }}><div role="status"><h1 style={{ fontSize: 36 }}>{v.cuts[ids[0]] ? (n > 1 ? `${who(ids[0]).name}: ${praise(v.cuts[ids[0]].off).toLowerCase()}` : praise(v.cuts[ids[0]].off)) : "Nobody cut anything"}</h1><p style={{ fontSize: 22, margin: "8px 0 0" }}>{title}. Perfect was {PERFECT[v.ask] ?? "50 / 50"}.</p></div><button className="gg-btn go" data-first onClick={() => act("next")} style={{ marginLeft: "auto", minHeight: 54 }}>{v.n === v.of ? "Results" : "Next"}</button></div>
        <div className="hf-cards">
          {ids.map((id, i) => { const c = v.cuts[id]; return (
            <div key={id} className={`hf-one ${i === 0 && c ? "top" : ""}`} style={{ width: w }}>
              {c ? <span className="hf-part"><Cut foods={v.foods} line={c.line} gap={10} z={z} /></span> : <span style={{ height: z, display: "flex", alignItems: "center", fontSize: 21 }}>Never cut it</span>}
              <div className="big" style={{ fontSize: small ? 18 : c?.parts.length > 1 ? 21 : 26, whiteSpace: "nowrap" }}>{c ? split(c.parts) : "–"}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 9, fontSize: small ? 18 : 22, marginTop: 6, maxWidth: "100%" }}><Face p={who(id)} size={small ? 30 : 40} /><span className="gg-cut">{who(id).name}</span><b>+{c?.pts ?? 0}</b></div>
            </div>); })}
        </div>
      </div>
    );
  }
  return (
    <div className="gg hf">
      <div className="hf-board" style={{ position: "absolute", left: 44, top: 44, width: 632, height: 632 }}>
        {v.foods ? <Cut foods={v.foods} line={null} z={560} /> : <h2 style={{ fontSize: 60, color: "#4a0f1c", textAlign: "center" }}>All gone.<br />Cut it!</h2>}
      </div>
      <div style={{ position: "absolute", left: 730, right: 50, top: 44 }}>
        <div style={{ fontSize: 24 }}>Round {v.n} of {v.of}</div>
        <h1 style={{ fontSize: 52, margin: "10px 0 14px" }}>{title}</h1>
        <p style={{ fontSize: 25, lineHeight: 1.35, margin: 0 }}>{text}</p>
        <div className="big" style={{ fontSize: 84, margin: "18px 0" }}><Clock endsAt={room.endsAt} /></div>
        {v.step === "cut" && <><div style={{ fontSize: 22, marginBottom: 12 }}>{v.in.length ? `${v.in.length} of ${list.length} cut` : "Draw your cut on your phone"}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>{list.map((id) => <Face key={id} p={who(id)} size={64} style={{ boxShadow: `0 0 0 5px ${v.in.includes(id) ? "#ffd43a" : "#fff6e6"}`, opacity: v.in.includes(id) ? 1 : 0.5 }} />)}</div></>}
        {v.record && solo && <p style={{ fontSize: 22 }}>House record: {v.record.score} out of 100</p>}
      </div>
      {qr && <div style={{ position: "absolute", left: 730, bottom: 40, display: "flex", alignItems: "center", gap: 14, fontSize: 20, lineHeight: 1.35 }}><div style={{ background: "#fff", padding: 6, borderRadius: 6 }}><QrCode qr={qr} size={96} /></div><div>Still room. Scan to join,<br />or open {typed(qr)} and type <b>{qr.code}</b></div></div>}
    </div>
  );
};

const game: TvGame = { Details, How, Lobby, Play };
export default game;
