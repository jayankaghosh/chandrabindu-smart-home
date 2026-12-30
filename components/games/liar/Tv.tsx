"use client";
/* eslint-disable @next/next/no-img-element */

import { MessagesSquare, Sofa, Timer, Users } from "lucide-react";
import { Clock, Face, QrCode, listNames, typed } from "../Parts";
import { seats, useLevel } from "../Front";
import { Wave } from "../Wave";
import type { HostPerson, Person, TvGame } from "../types";
import "./liar.css";

const Pic = ({ n, z }: { n: string; z: number }) => <img src={`/games/liar/${n}.webp`} alt="" width={z} height={z} />;
const HEIGHTS = ["6'6\"", "6'0\"", "5'6\"", "5'0\"", "4'6\""];
const Lines = ({ ink = "#4a2f08" }) => (
  <><div className="lr-lines" />{HEIGHTS.map((h, i) => <div key={h} style={{ position: "absolute", left: 14, top: i * 92 + 62, fontSize: 22, color: ink }}>{h}</div>)}</>
);

function Suspect({ p, z, dim, extra }: { p: Person; z: number; dim?: boolean; extra?: React.ReactNode }) {
  return (
    <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", opacity: dim ? 0.6 : 1 }}>
      <Face p={p} size={z} style={{ boxShadow: "0 0 0 6px #fffdf4" }} />
      <div className="lr-tag" style={{ marginTop: 13, width: z < 90 ? 94 : Math.max(z * 0.95, 108), fontSize: z > 200 ? 30 : z < 90 ? 18 : z < 110 ? 21 : 23 }}>{p.name}</div>
      {extra}
    </div>
  );
}

const Details: TvGame["Details"] = ({ onStart, onHow }) => (
  <div className="lr lr-table">
    <div style={{ position: "absolute", left: 60, top: 44, width: 760, height: 640, background: "#ff9f43", borderRadius: 8, transform: "rotate(-1.5deg)", boxShadow: "0 14px 24px #0007" }} />
    <div style={{ position: "absolute", left: 560, top: 24, width: 220, height: 50, background: "#ff9f43", borderRadius: "10px 10px 0 0", transform: "rotate(-1.5deg)", textAlign: "center", lineHeight: "50px", fontSize: 22 }}>Case no. 42</div>
    <div style={{ position: "absolute", left: 92, top: 78, width: 700, height: 576, background: "#fffaf0", padding: "38px 44px", display: "flex", flexDirection: "column" }}>
      <h1 style={{ fontSize: 58 }}>Secret word spy</h1>
      <p style={{ margin: "16px 0 0", fontSize: 24, lineHeight: 1.4 }}>Everyone gets the same secret word, except one spy, whose word is nearly the same. The spy doesn't know it. It could be you.</p>
      <ol style={{ margin: "24px 0 0", padding: "0 0 0 34px", listStyle: "decimal", display: "grid", gap: 13, fontSize: 23, lineHeight: 1.3 }}>
        <li>Read your word. Say nothing about it.</li><li>Take turns to say one clue aloud.</li><li>Argue, then vote on your phone.</li><li>Caught? The spy can still win by naming your word.</li>
      </ol>
      <div style={{ marginTop: "auto", display: "flex", gap: 22 }}><button className="lr-btn go" data-first onClick={onStart}>Start Game</button><button className="lr-btn" onClick={onHow}>How to Play</button></div>
    </div>
    <div style={{ position: "absolute", left: 858, top: 56, width: 340, height: 400, background: "#fffdf4", transform: "rotate(4deg)", boxShadow: "0 12px 20px #0006", padding: 16 }}>
      <div style={{ height: 308, background: "#ffb81c", display: "flex", justifyContent: "center", alignItems: "center" }}><Pic n="magnifier" z={270} /></div>
      <div style={{ textAlign: "center", fontSize: 25, marginTop: 20 }}>Trust nobody</div>
    </div>
    <div style={{ position: "absolute", left: 866, top: 500, width: 370, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px 14px", color: "#fff3dc", fontSize: 21 }}>
      {([[Users, "3 to 10 players"], [Sofa, "On the couch"], [Timer, "10 minutes"], [MessagesSquare, "Talkative"]] as const).map(([I, t]) => <div key={t} style={{ display: "flex", alignItems: "center", gap: 10 }}><I size={34} aria-hidden style={{ flex: "none" }} />{t}</div>)}
    </div>
  </div>
);

const STEPS = [
  { t: "Peek", d: "Everyone's phone shows a word. One is a little different, and nobody is told whose.", bg: "#7cc4d8", pics: ["magnifier", "hat"] },
  { t: "Hint", d: "The word is football. \"I broke a window with one\" is good. \"Goal\" tells the spy too much.", bg: "#f7d774", pics: ["megaphone", "football"] },
  { t: "Accuse", d: "Two minutes to work out whose clue didn't fit. If it was yours, blame someone quickly.", bg: "#ef8a62", pics: ["mousetrap", "hammer"] },
  { t: "Unmask", d: "Most votes is out. A caught spy gets one guess at the word everyone else had.", bg: "#b9a0dc", pics: ["bust", "goblets"] },
];
const How: TvGame["How"] = ({ onStart }) => (
  <div className="lr lr-wall" style={{ padding: "36px 48px 36px", display: "flex", flexDirection: "column", gap: 22 }}>
    <h1 style={{ fontSize: 48 }}>How to Play</h1>
    <div style={{ flex: 1, display: "flex", gap: 18 }}>
      {STEPS.map((s) => (
        <div key={s.t} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", background: s.bg, border: "5px solid #22150a" }}>
          <div style={{ height: 230, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>{s.pics.map((n) => <Pic key={n} n={n} z={118} />)}</div>
          <div style={{ flex: 1, padding: 20, background: "#fffaf0", borderTop: "5px solid #22150a" }}><h2 style={{ fontSize: 27 }}>{s.t}</h2><p style={{ margin: "10px 0 0", fontSize: 21, lineHeight: 1.35 }}>{s.d}</p></div>
        </div>
      ))}
    </div>
    <div style={{ fontSize: 22 }}>Points: 2 to everyone who catches the spy. 3 to a spy who gets away, or who names the word.</div>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 23 }}>Press Back when you're ready<button className="lr-btn go" data-first onClick={onStart}>Start Game</button></div>
  </div>
);

const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap, adult, onAdult }) => {
  const pick = (is: boolean) => ({ padding: "0 22px", background: is ? "var(--wall, #ffb81c)" : "#ffffff26", color: is ? "#22150a" : "#fff3dc" });
  const { ready, note: waits } = seats(people, min, max), asked = people.some((p) => !p.out && p.asked);
  const inNow = people.filter((p) => !p.out), full = !!max && inNow.length >= max, more = min - inNow.length;
  const z = people.length > 10 ? 96 : people.length > 5 ? 112 : 146;
  const [level, setLevel] = useLevel();
  const note = asked ? waits : full ? "The line-up is full." : more > 0 ? `${inNow.length ? `${inNow.length} in.` : "Nobody yet."} ${more} more and you can start.` : `${inNow.length} are in. ${max! - inNow.length} more can still join.`;
  return (
    <div className="lr lr-wall">
      <Lines />
      <div style={{ position: "absolute", left: 96, top: 44 }}><h1 style={{ fontSize: 50 }}>{full ? "All suspects present" : "Line up, suspects"}</h1><div role="status" style={{ fontSize: 25, marginTop: 14 }}>{note}</div></div>
      <div style={{ position: "absolute", left: 84, bottom: 118, width: full ? 1110 : 810, display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "18px 24px" }}>
        {people.map((p: HostPerson) => (
          <button key={p.id} onClick={() => onTap(p)} aria-label={`${p.name}${p.out ? ", sitting out" : ""}`} style={{ padding: 0, background: "none", borderRadius: 8 }}>
            <Suspect p={p} z={z} dim={p.out || !p.on} extra={<>{p.out && <span style={{ position: "absolute", top: z / 2 - 16, background: "#22150a", color: "#fff6dd", padding: "7px 8px 2px", fontSize: 16, whiteSpace: "nowrap" }}>Sitting out</span>}<Wave p={p} /></>} />
          </button>
        ))}
        {!full && <div style={{ width: z * 0.95, textAlign: "center" }}><div style={{ width: z, height: z, marginLeft: -z * 0.025, borderRadius: "50%", border: "5px dashed #22150a" }} /><div style={{ marginTop: 13, border: "3px dashed #22150a", padding: "8px 0 4px", fontSize: 23 }}>You?</div></div>}
      </div>
      {!full && (
        <div style={{ position: "absolute", right: 40, top: 40, width: 306, background: "#fff6dd", padding: "22px 24px 18px", transform: "rotate(1.5deg)", textAlign: "center" }}>
          <h2 style={{ fontSize: 44 }}>Wanted</h2><div style={{ fontSize: 22, margin: "8px 0 14px" }}>more players</div>
          <div style={{ display: "flex", justifyContent: "center" }}><QrCode qr={qr} size={240} /></div>
          <div style={{ fontSize: 20, lineHeight: 1.3, marginTop: 12 }}>Scan with your camera, or open<br />{typed(qr)}<br />and type <b className="big">{qr?.code}</b></div>
        </div>
      )}
      <div className="dark gn-low" style={{ height: 96, padding: "0 52px 0 96px", display: "flex", justifyContent: "space-between", alignItems: "center", background: "var(--bar, #1b1b6b)", color: "#fff3dc", fontSize: 23 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>{(["easy", "hard"] as const).map((l) => <button key={l} className="lr-btn" aria-pressed={!adult && level === l} onClick={() => { setLevel(l); onAdult(false); }} style={pick(!adult && level === l)}>{l === "easy" ? "Relaxed" : "Tricky"}</button>)}<button className="lr-btn" aria-pressed={adult} onClick={() => onAdult(true)} style={pick(adult)}>18+</button><span style={{ maxWidth: 330, lineHeight: 1.25 }}>{adult ? "Secrets from the bedroom" : level === "easy" ? "Two everyday things" : "Words that are nearly the same"}</span></div>
        <button className="lr-btn go" data-first disabled={!ready} onClick={() => onStart({ level })}>Start Game</button>
      </div>
    </div>
  );
};

const row = { position: "absolute", left: 92, bottom: 70, display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "18px 22px" } as const;

const Play: TvGame["Play"] = ({ room, view: v, who, act, onAgain, onMore, onOther }) => {
  const clock = <div className="big" role="timer" style={{ position: "absolute", right: 56, top: 46, fontSize: 72 }}><Clock endsAt={room.endsAt} idle={room.paused ? "II" : ""} /></div>;
  const all: Person[] = v.order.map(who);
  const z = all.length > 8 ? 104 : all.length > 5 ? 122 : 146;

  if (v.step === "clue") {
    const now = who(v.speaker);
    const rest = all.filter((p) => p.id !== now.id), small = rest.length > 6 ? 76 : rest.length > 3 ? 112 : 146;
    return (
      <div className="lr dark" style={{ background: "var(--dim, #4a2f08)", color: "#fff6dd" }}>
        <Lines ink="#d8a94a" />
        <div className="gn-bleed" style={{ background: "var(--wall, #ffb81c)", clipPath: "polygon(calc(717px + var(--bx)) 0, calc(845px + var(--bx)) 0, calc(1088px + var(--bx)) 100%, calc(550px + var(--bx)) 100%)" }}><div className="lr-lines" /></div>
        <div style={{ position: "absolute", left: 96, top: 46, width: 560 }}><h1 style={{ fontSize: 56 }}>{now.name}, one clue please</h1><div style={{ fontSize: 25, marginTop: 16 }}>{v.about}. One sentence, out loud.</div></div>
        {clock}
        <div style={{ ...row, width: 520, ...(small < 90 && { gap: "16px 8px" }) }}>{rest.map((p) => <Suspect key={p.id} p={p} z={small} dim />)}</div>
        <div style={{ position: "absolute", left: 654, bottom: 44 }}><Suspect p={now} z={300} /></div>
        <div style={{ position: "absolute", right: 56, bottom: 60, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 18, fontSize: 23, lineHeight: 1.5, textAlign: "right" }}>
          <span>Round {v.round} of {v.rounds}<br />Next: {v.next ? who(v.next).name : "everyone"}</span>
          <button className="lr-btn go" data-first onClick={() => act("next")}>Next</button>
        </div>
      </div>
    );
  }

  if (v.step === "guess") {
    const p = who(v.caught);
    return (
      <div className="lr dark" style={{ background: "#d81f3f", color: "#fff6dd" }}>
        {clock}
        <div style={{ position: "absolute", left: 110, top: 150 }}><Suspect p={p} z={330} /></div>
        <div style={{ position: "absolute", left: 540, right: 60, top: 190 }}><h1 style={{ fontSize: 68 }}>Caught! But wait.</h1><p style={{ margin: "22px 0 0", fontSize: 28, lineHeight: 1.45 }}>{p.name} has one guess at your word. Get it right, and the spy wins after all.</p></div>
      </div>
    );
  }

  if (v.step === "end") {
    const p = who(v.caught);
    const got = Object.entries(v.got as Record<string, number>).map(([id, n]) => ({ p: who(id), n }));
    const board = Object.entries(v.scores as Record<string, number>).map(([id, n]) => ({ p: who(id), n })).filter((x) => x.p.id).sort((a, b) => b.n - a.n);
    const [title, text] = {
      caught: [`${p.name} was the spy!`, `${v.guess ? `The guess was ${v.guess}. ` : ""}The secret word was`],
      guessed: [`${p.name} was the spy, and won!`, "Caught, but named the word:"],
      away: [`${p.name} got away with it!`, "Nobody was sure enough. The secret word was"],
      ran: ["The spy has run away!", "Suspicious. The secret word was"],
    }[v.how as string] ?? ["", ""];
    return (
      <div className="lr dark" style={{ background: "#d81f3f", color: "#fff6dd" }}>
        <div className="gn-bleed" style={{ background: "repeating-conic-gradient(at calc(290px + var(--bx)) calc(330px + var(--by)), #c5362d 0 10deg, #d81f3f 10deg 20deg)" }} />
        <div style={{ position: "absolute", left: 90, top: 110, transform: "rotate(-3deg)", background: "#fffdf4", padding: "20px 20px 26px", color: "#22150a", textAlign: "center" }}>
          <div style={{ width: 360, height: 360, background: "#ffb81c", display: "flex", alignItems: "center", justifyContent: "center" }}>{p.id ? <Face p={p} size={330} /> : <Pic n="hat" z={260} />}</div>
          <div className="big" style={{ fontSize: 40, marginTop: 20 }}>{p.id ? p.name : "Gone"}</div>
        </div>
        <div style={{ position: "absolute", left: 560, right: 48, top: 70 }}>
          <h1 style={{ fontSize: 62 }}>{title}</h1>
          <p style={{ margin: "20px 0 0", fontSize: 26, lineHeight: 1.4 }}>{text}</p>
          <div className="big" style={{ fontSize: 50, marginTop: 6, color: "#ffd76a" }}>{v.word}</div>
          <p style={{ margin: "4px 0 0", fontSize: 26 }}>{p.name || "The spy"} had <b>{v.twin}</b>.</p>
          {got.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 22 }}>{got.map(({ p: q, n }) => <div key={q.id} style={{ display: "flex", alignItems: "center", gap: 10, background: "#7d1710", padding: "8px 16px 8px 10px", fontSize: 25 }}><Face p={q} size={50} />+{n}</div>)}</div>}
          {board.length > 0 && <p style={{ margin: "20px 0 0", fontSize: 23, lineHeight: 1.5 }}>Tonight: {board.slice(0, 6).map((b) => `${b.p.name} ${b.n}`).join(", ")}</p>}
          <div style={{ display: "flex", gap: 18, marginTop: 30 }}><button className="lr-btn" data-first onClick={onAgain} style={{ background: "#fff6dd", color: "#22150a" }}>Play again</button><button className="lr-btn" onClick={onMore}>Add players</button><button className="lr-btn" onClick={onOther}>Another game</button></div>
        </div>
      </div>
    );
  }

  const done: string[] = v.step === "peek" ? v.seen : v.voted;
  const waiting = all.filter((p) => !done.includes(p.id)).map((p) => p.name);
  const [title, text] =
    v.step === "peek" ? ["Check your phone", `${v.about}. One of you has a slightly different word, and doesn't know it.`]
    : v.step === "argue" ? ["Now argue", "Whose clue didn't quite fit? Was it yours?"]
    : ["Who is the spy?", "Vote on your phone. If you think it's you, look innocent."];
  return (
    <div className="lr lr-wall">
      <Lines />
      {clock}
      <div style={{ position: "absolute", left: 96, top: 46, width: 820 }}>
        <h1 style={{ fontSize: 64 }}>{title}</h1>
        <p style={{ margin: "16px 0 0", fontSize: 27 }}>{text}</p>
        {v.step !== "argue" && waiting.length > 0 && <p role="status" style={{ margin: "14px 0 0", fontSize: 23 }}>{waiting.length > 4 ? `Waiting for ${waiting.length} people` : `Waiting for ${listNames(waiting)}`}</p>}
      </div>
      <div style={{ ...row, width: 1100 }}>{all.map((p) => <Suspect key={p.id} p={p} z={z} extra={v.step !== "argue" && done.includes(p.id) ? <span style={{ position: "absolute", top: z - 26, background: "#d81f3f", color: "#fff", padding: "6px 10px 1px", fontSize: 18 }}>{v.step === "peek" ? "Ready" : "Voted"}</span> : null} />)}</div>
      {v.step === "argue" && <button className="lr-btn go" data-first onClick={() => act("vote")} style={{ position: "absolute", right: 56, bottom: 70 }}>Vote now</button>}
    </div>
  );
};

const game: TvGame = { Details, How, Lobby, Play };
export default game;
