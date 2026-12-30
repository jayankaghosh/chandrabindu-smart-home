"use client";

import { Clock, Face, listNames, QrCode, typed } from "../Parts";
import { Crowd, EndButtons, Facts, HowTo, JoinCard, LevelPick, Lines, Pic, StartButtons, seats, useLevel } from "../Front";
import type { TvGame } from "../types";
import { away, RULES, Tile } from "./Bits";
import "./number.css";

const Details: TvGame["Details"] = ({ onStart, onHow }) => (
  <div className="gg nm">
    <Pic src="number/front" z={560} style={{ position: "absolute", left: 50, top: 80 }} />
    <div style={{ position: "absolute", left: 670, right: 50, top: 48 }}>
      <h1 style={{ fontSize: 84 }}>Make<br />the number</h1>
      <p style={{ fontSize: 26, lineHeight: 1.4, margin: "18px 0" }}>A few numbers, one target, and whatever you remember from school.</p>
      <div className="gg-line" style={{ display: "block", padding: "16px 24px", fontSize: 23, lineHeight: 1.5, marginBottom: 28 }}>Plus, minus, times and divide.<br />Each number once, and you needn&rsquo;t use them all.<br />Closest gets points, and so does quickest.</div>
      <StartButtons onStart={onStart} onHow={onHow} />
      <Facts id="number" style={{ marginTop: 36 }} />
    </div>
  </div>
);

const Row = ({ children }: { children: React.ReactNode }) => <span style={{ display: "flex", alignItems: "center", gap: 10, color: "#14206e", font: '400 40px "Paytone One"' }}>{children}</span>;
const How: TvGame["How"] = ({ onStart }) => (
  <HowTo className="nm" onStart={onStart} foot="Hit it: 10 points, and up to 5 more for speed. Within 5: 6 points. Within 10: 4. Within 25: 2." steps={[
    { t: "See the target", d: "The same numbers and target for everyone, at the same time.", pic: <span className="nm-goal big" style={{ width: 170, height: 170, fontSize: 44 }}>132</span> },
    { t: "Put two together", d: "Tap a number, a sign, another number. The answer is a new number.", pic: <Row><Tile n={25} z={62} />×<Tile n={5} z={62} /></Row> },
    { t: "Keep going", d: "What you make can wait while you make another, then put them together. Your closest answer is kept.", pic: <Row><Tile n={125} z={66} />+<Tile n={7} z={62} /></Row> },
    { t: "Watch the rule", d: "Every round has its own: a gold number, no multiplying, and worse.", pic: <Tile n={9} gold z={110} /> },
  ]} />
);

const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap }) => {
  const [level, setLevel] = useLevel(), s = seats(people, min, max);
  return (
    <div className="gg nm">
      <div style={{ position: "absolute", left: 56, top: 44 }}><h1 style={{ fontSize: 54 }}>Who can count?</h1><div role="status" style={{ fontSize: 25, marginTop: 12 }}>{s.note}</div></div>
      <Crowd people={people} onTap={onTap} size={people.length > 8 ? 76 : people.length > 3 ? 92 : 124} room={!s.full} style={{ position: "absolute", left: 62, top: 172, width: 740 }} />
      <LevelPick level={level} onPick={setLevel} say={{ easy: "Small targets, and more time.", hard: "Three-figure targets, and a new rule every round." }} style={{ position: "absolute", left: 60, top: 490 }} />
      <button className="gg-btn go" data-first disabled={!s.ready} onClick={() => onStart({ level })} style={{ position: "absolute", left: 60, bottom: 38 }}>Start Game</button>
      <JoinCard qr={qr} size={280} foot="Join late if you like" style={{ position: "absolute", right: 56, top: 92, width: 380 }} />
    </div>
  );
};

const Play: TvGame["Play"] = ({ room, view: v, qr, who, act, onAgain, onMore, onOther }) => {
  const list: string[] = v.ranked.filter((id: string) => who(id).id), solo = list.length === 1, p = v.puzzle, [title, text] = RULES[v.puzzle.rule as keyof typeof RULES];
  if (v.step === "end") {
    const win = list[0], top = v.points[win] ?? 0, same = list.filter((id) => v.points[id] === top), names = listNames(same.map((id) => who(id).name));
    return (
      <div className="gg nm">
        <Lines size={list.length > 8 ? 40 : 54} rows={list.map((id) => ({ p: who(id), n: v.points[id], on: v.points[id] === top }))} style={{ position: "absolute", left: 56, top: 48, width: 580, gap: list.length > 8 ? 4 : 8 }} />
        <div style={{ position: "absolute", left: 700, right: 50, top: 48 }}>
          <h1 style={{ fontSize: names.length > 9 ? 44 : 56 }}>{!top ? "That didn't add up" : solo ? `${top} points` : `${names} ${same.length > 1 ? "win" : "wins"}!`}</h1>
          <p style={{ fontSize: 25, lineHeight: 1.35, margin: "14px 0 24px" }}>{!top ? "The calculator will be in the kitchen drawer." : v.broke ? "A new house record, too." : solo ? (v.record ? `The house record is ${v.record.score}.` : "Your maths teacher would like a word. A nice one.") : `${top} points, and in charge of splitting the bill from now on.`}</p>
          {v.record && <div className="gg-line" style={{ padding: "14px 22px", gap: 20 }}><span className="big" style={{ fontSize: 50 }}>{v.record.score}</span><span style={{ fontSize: 22, lineHeight: 1.35 }}>House record<br />{v.record.name}, {new Date(v.record.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span></div>}
          <EndButtons onAgain={onAgain} onMore={onMore} onOther={onOther} style={{ marginTop: 32, flexDirection: "column", alignItems: "flex-start", gap: 24 }} />
        </div>
      </div>
    );
  }
  const tiles = (z: number) => <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>{p.numbers.map((n: number, i: number) => <Tile key={i} n={n} gold={i === p.gold} z={z} />)}</div>;
  if (v.step === "show") {
    const ids = [...list].sort((a, b) => (v.got[b] ?? 0) - (v.got[a] ?? 0)), best = ids.filter((id) => v.ways[id]).slice(0, 2), hit = ids.filter((id) => v.ways[id]?.off === 0).length;
    return (
      <div className="gg nm">
        <div style={{ position: "absolute", left: 56, right: 130, top: 36, display: "flex", alignItems: "center", gap: 28 }}><h1 style={{ fontSize: 48 }} role="status">{hit ? `${p.target}! ${hit === 1 ? who(ids[0]).name : hit} got it` : `Nobody made ${p.target}`}</h1><button className="gg-btn go" data-first onClick={() => act("next")} style={{ marginLeft: "auto", minHeight: 54 }}>{v.n === v.of ? "Results" : "Next"}</button></div>
        <div style={{ position: "absolute", left: 56, top: 122 }}>{tiles(66)}</div>
        <Lines size={ids.length > 7 ? 42 : 46} rows={ids.map((id) => ({ p: who(id), n: `+${v.got[id] ?? 0}`, on: v.ways[id]?.off === 0, sub: v.ways[id] ? `${v.ways[id].value}, ${away(v.ways[id].off).toLowerCase()}` : "No answer" }))} style={{ position: "absolute", left: 56, top: 222, width: ids.length > 7 ? 540 : 520, ...(ids.length > 7 && { gridTemplateColumns: "1fr 1fr" }) }} />
        <div style={{ position: "absolute", left: 620, right: 50, top: 222, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
          {best.map((id) => <div key={id} className="nm-way"><div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 22, marginBottom: 8 }}><Face p={who(id)} size={36} /><span className="gg-cut">{who(id).name}</span></div><div className="nm-sums">{v.ways[id].lines.map((l: string, i: number) => <div key={i}>{l}</div>)}</div></div>)}
          <div className="nm-way" style={{ background: "#ffe14a" }}><div style={{ fontSize: 22, marginBottom: 8, lineHeight: "36px" }}>One way to do it</div><div className="nm-sums">{v.answer.map((l: string, i: number) => <div key={i}>{l}</div>)}</div></div>
        </div>
      </div>
    );
  }
  return (
    <div className="gg nm">
      <div className="nm-goal" style={{ position: "absolute", left: 56, top: 56, width: 440, height: 440 }}><span style={{ fontSize: 24 }}>Make</span><span className="big" style={{ fontSize: 100 }}>{p.target}</span></div>
      <div style={{ position: "absolute", left: 560, right: 50, top: 44 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 20 }}><div><div style={{ fontSize: 24 }}>Round {v.n} of {v.of}</div><h1 style={{ fontSize: 50, margin: "8px 0" }}>{title}</h1></div><div className="big" style={{ fontSize: 72, paddingTop: 14 }}><Clock endsAt={room.endsAt} /></div></div>
        <p style={{ fontSize: 24, lineHeight: 1.35, margin: "0 0 24px" }}>{text}</p>
        {tiles(92)}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 12px", marginTop: 34 }}>
          {list.map((id) => { const n = v.near[id]; return <div key={id} className={`gg-line ${n?.off === 0 ? "on" : ""}`} style={{ width: 316, fontSize: 21, padding: "6px 14px 6px 8px" }}><Face p={who(id)} size={38} style={{ boxShadow: "0 0 0 3px #fff" }} /><span className="gg-cut" style={{ flex: 1 }}>{who(id).name}</span><b style={{ whiteSpace: "nowrap" }}>{n?.off == null ? "Thinking" : away(n.off)}</b></div>; })}
        </div>
      </div>
      {qr && <div style={{ position: "absolute", left: 56, bottom: 44, display: "flex", alignItems: "center", gap: 14, fontSize: 20, lineHeight: 1.35 }}><div style={{ background: "#fff", padding: 6, borderRadius: 6 }}><QrCode qr={qr} size={96} /></div><div>Still room. Scan to join,<br />or open {typed(qr)}<br />and type <b>{qr.code}</b></div></div>}
    </div>
  );
};

const game: TvGame = { Details, How, Lobby, Play };
export default game;
