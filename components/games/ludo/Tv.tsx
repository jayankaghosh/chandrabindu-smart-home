"use client";

import { useEffect, useRef, useState } from "react";
import { Face, listNames } from "../Parts";
import { EndButtons, Facts, HowTo, JoinCard, Pic, StartButtons, seats } from "../Front";
import type { Person, TvGame } from "../types";
import { Wave } from "../Wave";
import { Die, useDie } from "./Die";
import "./ludo.css";

type Colour = "red" | "green" | "yellow" | "blue";
type Place = number | null;
interface Seat { id: string; colour: Colour; at: Place[] }
const COLOURS: Colour[] = ["red", "green", "yellow", "blue"];
const NUM = ["", "a one", "a two", "a three", "a four", "a five", "a six"];

// The board is 15 squares of 42 inside an 18 frame.
const line = (n: number, f: (i: number) => [number, number]) => Array.from({ length: n }, (_, i) => f(i));
const TRACK: [number, number][] = [
  ...line(5, (i) => [i + 1, 6]), ...line(6, (i) => [6, 5 - i]), [7, 0], ...line(6, (i) => [8, i]), ...line(6, (i) => [9 + i, 6]), [14, 7],
  ...line(6, (i) => [14 - i, 8]), ...line(6, (i) => [8, 9 + i]), [7, 14], ...line(6, (i) => [6, 14 - i]), ...line(6, (i) => [5 - i, 8]), [0, 7], [0, 6],
];
const HOMEWARD: Record<Colour, [number, number][]> = { red: line(5, (i) => [i + 1, 7]), green: line(5, (i) => [7, i + 1]), yellow: line(5, (i) => [13 - i, 7]), blue: line(5, (i) => [7, 13 - i]) };
const YARD: Record<Colour, [number, number]> = { red: [0, 0], green: [9, 0], yellow: [9, 9], blue: [0, 9] };
const MIDDLE: Record<Colour, [number, number]> = { red: [276, 315], green: [315, 276], yellow: [354, 315], blue: [315, 354] };
function spot(colour: Colour, token: number, at: Place): [number, number] {
  if (at === null) return [(YARD[colour][0] + (token % 2 ? 4.25 : 1.75)) * 42, (YARD[colour][1] + (token > 1 ? 4.25 : 1.75)) * 42];
  if (at === 56) return [MIDDLE[colour][0] + (token % 2 ? 9 : -9), MIDDLE[colour][1] + (token > 1 ? 9 : -9)];
  const [x, y] = at > 50 ? HOMEWARD[colour][at - 51] : TRACK[(COLOURS.indexOf(colour) * 13 + at) % 52];
  return [x * 42 + 21, y * 42 + 21];
}

/** Where to draw every token: the one that moved walks there square by square, and only then does the captured one go. */
function useWalk(now: Seat[], rolls: number, moved: { id: string; token: number; from: Place; to: number } | null): Seat[] {
  const [shown, setShown] = useState(now);
  const done = useRef(moved ? rolls : 0);
  const latest = useRef(now);
  latest.current = now;
  const key = moved ? rolls : 0;
  useEffect(() => {
    if (!moved || done.current === key) { setShown(latest.current); return; }
    let at = moved.from === null ? 0 : moved.from + 1;
    const step = () => {
      if (at >= moved.to) { done.current = key; setShown(latest.current); clearInterval(t); return; }
      const here = at++;
      setShown((all) => all.map((s) => (s.id === moved.id ? { ...s, at: s.at.map((x, i) => (i === moved.token ? here : x)) } : s)));
    };
    const t = setInterval(step, 140);
    step();
    return () => clearInterval(t);
    // `moved` is a new object in every message; `key` says when it is a new move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, now.length]);
  return shown;
}

function Board({ all, can, turn }: { all: Seat[]; can: number[]; turn: string }) {
  const crowd: Record<string, number> = {}, order: Record<string, number> = {};
  const tokens = all.flatMap((s) => s.at.map((at, i) => ({ s, i, at, p: spot(s.colour, i, at) })));
  for (const t of tokens) crowd[String(t.p)] = (crowd[String(t.p)] ?? 0) + 1;
  return (
    <div style={{ position: "absolute", left: 36, top: 27, width: 666, height: 666 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/games/ludo/board.webp" alt="The Ludo board" width={666} height={666} style={{ position: "absolute" }} />
      {tokens.map(({ s, i, at, p }) => {
        const k = String(p), n = crowd[k], me = (order[k] = (order[k] ?? 0) + 1) - 1, on = s.id === turn && can.includes(i);
        const x = p[0] + 18 - 22 + (n > 1 ? (me - (n - 1) / 2) * Math.min(14, 30 / n) : 0), y = p[1] + 18 - 30;
        return (
          <div key={s.colour + i} className={`ld-token ${on ? "can" : ""} ${at === null ? "far" : ""}`} style={{ transform: `translate(${x}px, ${y}px) scale(${n > 1 || at === 56 ? 0.8 : 1})`, zIndex: Math.round(p[1]) + (on ? 700 : 0) }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/games/ludo/${s.colour}.webp`} alt="" />{on && <b>{"ABCD"[i]}</b>}
          </div>
        );
      })}
    </div>
  );
}

const Details: TvGame["Details"] = ({ onStart, onHow }) => (
  <div className="gg ld">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/games/ludo/front.webp" alt="" width={700} height={680} style={{ position: "absolute", left: 8, top: 20 }} />
    <div style={{ position: "absolute", left: 730, right: 48, top: 40 }}>
      <h1 style={{ fontSize: 108 }}>Ludo</h1>
      <p style={{ fontSize: 27, fontWeight: 500, lineHeight: 1.4, margin: "14px 0 0" }}>The one that ends friendships. The board is on the TV, the dice are in your hand.</p>
      <div className="gg-card" style={{ margin: "28px 0 34px", padding: "20px 26px", fontSize: 23, lineHeight: 1.5 }}>Roll a six to leave your yard.<br />Six, capture or home: roll again.<br />Land on someone to send them back.<br />Stars are safe. Three sixes, turn lost.</div>
      <StartButtons onStart={onStart} onHow={onHow} />
      <Facts id="ludo" style={{ marginTop: 36 }} />
    </div>
  </div>
);

const Img = ({ c, x = 0 }: { c: Colour; x?: number }) => <Pic src={`ludo/${c}`} z={110} style={{ height: 130, marginLeft: x }} />;
const How: TvGame["How"] = ({ onStart }) => (
  <HowTo className="ld" onStart={onStart} foot="Two in a row on one square? They can still be captured. Only stars, starts and the home stretch are safe." steps={[
    { t: "Out", d: "A six brings a token out of the yard, and you roll again.", pic: <Die n={6} size={120} tilt={-8} /> },
    { t: "Round", d: "Roll on your phone, then choose which token moves: A, B, C or D.", pic: <><Img c="green" /><Img c="blue" /></> },
    { t: "Capture", d: "Land on someone and they go back to their yard. You roll again.", pic: <><Img c="red" /><Img c="yellow" x={-60} /></> },
    { t: "Home", d: "You need the exact number to get in. All four home first wins.", pic: <Die n={3} size={120} tilt={9} /> },
  ]} />
);

const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap }) => {
  const s = seats(people, min, max);
  const inNow = people.filter((p) => !p.out), out = people.filter((p) => p.out);
  const colours: Colour[] = inNow.length === 2 ? ["red", "yellow", "green", "blue"] : COLOURS;
  return (
    <div className="gg ld">
      <div style={{ position: "absolute", left: 56, top: 46 }}><h1 style={{ fontSize: 54 }}>{s.full ? "Table's full" : "Take a seat"}</h1><div role="status" style={{ fontSize: 26, marginTop: 10 }}>{s.n === 3 ? "3 are in. You can start, or wait for one more." : s.note}</div></div>
      <div style={{ position: "absolute", left: 56, top: 168, width: 760, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
        {COLOURS.map((c) => {
          const p = inNow[colours.indexOf(c)];
          const text = <span style={{ minWidth: 0 }}><span className="big gg-cut" style={{ fontSize: 28 }}>{p?.name ?? "Free seat"}</span><span style={{ fontSize: 22, textTransform: "capitalize" }}>{c}</span></span>;
          return p ? <button key={c} className={`ld-seat ${c}`} onClick={() => onTap(p)}><span style={{ position: "relative" }}><Face p={p} size={128} style={{ boxShadow: "0 0 0 6px #fffaf0" }} /><Wave p={p} /></span>{text}</button>
            : <div key={c} className={`ld-seat ${c}`}><span className="gg-free" style={{ width: 128, height: 128, flex: "none" }} />{text}</div>;
        })}
      </div>
      {(out.length > 0 || inNow.length > 4) && (
        <div className="gg-row" style={{ position: "absolute", left: 60, top: 536, alignItems: "center", fontSize: 22 }}>{inNow.length > 4 ? "Too many: " : "Sitting out: "}
          {[...inNow.slice(4), ...out].map((p) => <button key={p.id} className="gg-seat" aria-label={`${p.name}, waiting`} onClick={() => onTap(p)}><Face p={p} size={56} style={{ boxShadow: "0 0 0 3px #fffaf0" }} /></button>)}
        </div>
      )}
      <JoinCard qr={qr} size={280} style={{ position: "absolute", right: 56, top: 96, width: 360 }} />
      <button className="gg-btn go" data-first disabled={!s.ready} onClick={() => onStart()} style={{ position: "absolute", left: 62, bottom: 42 }}>Start Game</button>
    </div>
  );
};

const tally = (at: Place[]) => {
  const home = at.filter((x) => x === 56).length, yard = at.filter((x) => x === null).length;
  return `${home} home, ${4 - home - yard} on the way, ${yard} in the yard`;
};
function Row({ s, p, on, place }: { s: Seat; p: Person; on?: boolean; place?: number }) {
  return (
    <div className={`gg-line ${on ? "on" : ""} ${s.colour}`} style={{ borderLeft: "14px solid var(--c)", padding: place === undefined ? "10px 14px" : "4px 14px" }}>
      <Face p={p} size={place === undefined ? 64 : 54} style={{ boxShadow: "0 0 0 4px var(--c)" }} />
      <span style={{ minWidth: 0, flex: 1 }}><span className="gg-cut" style={{ fontSize: 25, fontWeight: 700 }}>{p.name}</span><span className="gg-cut" style={{ fontSize: 20, fontWeight: 500 }}>{tally(s.at)}</span></span>
      {place !== undefined && place >= 0 && <span className="big" style={{ fontSize: 26 }}>{["1st", "2nd", "3rd", "4th"][place]}</span>}
    </div>
  );
}

const Play: TvGame["Play"] = ({ view: v, who, act, onAgain, onMore, onOther }) => {
  const all: Seat[] = v.seats, on = all[v.turn], me = who(on?.id ?? v.rank[0]);
  const shown = useWalk(all, v.rolls, v.moved);
  const { face, settled } = useDie(v.dice, v.rolls);
  if (v.step === "end") {
    const first = who(v.rank[0]);
    const wins = Object.entries(v.wins as Record<string, number>).map(([id, n]) => ({ p: who(id), n })).filter((x) => x.p.id).sort((a, b) => b.n - a.n);
    return (
      <div className="gg ld">
        <Board all={shown} can={[]} turn="" />
        <div style={{ position: "absolute", left: 744, right: 44, top: 34 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}><Face p={first} size={104} style={{ boxShadow: "0 0 0 6px #fffaf0" }} /><h1 style={{ fontSize: 42 }}>{first.name} wins!</h1></div>
          <p style={{ margin: "10px 0", fontSize: 23, lineHeight: 1.35 }}>{all.length < 2 ? "Everyone else has left the table." : "Somebody please hide the board."}</p>
          <div style={{ display: "grid", gap: 7 }}>{v.rank.map((id: string, i: number) => { const s = all.find((x) => x.id === id); return s && <Row key={id} s={s} p={who(id)} on={!i} place={i} />; })}</div>
          {wins.some((w) => w.n > 1) && <p style={{ margin: "12px 0 0", fontSize: 22 }}>Tonight: {wins.map((w) => `${w.p.name} ${w.n}`).join(", ")}</p>}
        </div>
        <EndButtons onAgain={onAgain} onMore={onMore} onOther={onOther} style={{ position: "absolute", left: 744, bottom: 30, gap: 10, flexWrap: "wrap", width: 500 }} />
      </div>
    );
  }
  const m = v.moved, busy = v.step !== "roll" && !settled;
  const line = (n: number) => <>{me.name} rolled {NUM[n]}</>;
  const title = busy ? <>{me.name} is rolling</> : v.step === "roll" ? <>{me.name}&rsquo;s turn</> : m?.hit.length ? <>{me.name} sent {listNames(m.hit.map((id: string) => who(id).name))} home</> : m?.home ? <>{me.name} got one home</> : line(v.dice);
  const text = busy ? "Fingers crossed." : v.step === "roll" ? (v.again ? "Roll again." : "Roll the dice on your phone.")
    : v.step === "move" ? `Choosing a token: ${listNames(v.can.map((i: number) => "ABCD"[i])).replace(" and ", " or ")}`
    : m?.hit.length ? "Not the good home. The yard. And another roll for it." : m?.home ? "That earns another roll."
    : v.note === "sixes" ? "Three sixes in a row. Turn lost." : v.note === "stuck" ? (v.again ? "Nothing can use it, but a six rolls again." : "Nothing can move.") : v.again ? "A six, so roll again." : "";
  let nx = v.turn;
  do nx = (nx + 1) % all.length; while (v.rank.includes(all[nx].id) && nx !== v.turn);
  return (
    <div className="gg ld">
      <Board all={shown} can={settled ? v.can : []} turn={on.id} />
      <div style={{ position: "absolute", left: 744, right: 40, top: 36 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24, minHeight: 150 }}>
          <Die n={face} size={128} tilt={-8} rolling={busy} />
          <div role="status" style={{ minWidth: 0, flex: 1 }}><h2 style={{ fontSize: 33 }}>{title}</h2><div style={{ fontSize: 23, marginTop: 8, lineHeight: 1.25 }}>{text}</div></div>
        </div>
        <div style={{ marginTop: 18, display: "grid", gap: 11 }}>{all.map((s, i) => <Row key={s.id} s={s} p={who(s.id)} on={i === v.turn} place={v.rank.indexOf(s.id)} />)}</div>
        <div style={{ marginTop: 16, fontSize: 23 }}>Next up: {who(all[nx].id).name}</div>
      </div>
      <button className="gg-btn" data-first onClick={() => act("next")} style={{ position: "absolute", left: 744, bottom: 27, minHeight: 54, fontSize: 20 }}>{v.step === "roll" ? `Roll for ${me.name}` : v.step === "move" ? "Move for them" : "Go on"}</button>
    </div>
  );
};

const game: TvGame = { Details, How, Lobby, Play };
export default game;
