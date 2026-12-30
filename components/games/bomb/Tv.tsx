"use client";

import { Clock, Face, listNames } from "../Parts";
import { Crowd, EndButtons, Facts, HowTo, JoinCard, Pic, StartButtons, seats } from "../Front";
import type { TvGame } from "../types";
import "./bomb.css";

const PAINT: Record<string, string> = { red: "#dc3545", blue: "#2f7fe0", yellow: "#f5c518", white: "#f2f2f2", black: "#17191a", green: "#36b44a" };
const PAGE: Record<string, string> = { wires: "the wires", pictures: "the pictures", lamp: "the lamp" };
const Tape = ({ low }: { low?: boolean }) => <div className="bb-tape" style={{ [low ? "bottom" : "top"]: "calc(0px - var(--by))" }} />;

const Details: TvGame["Details"] = ({ onStart, onHow }) => (
  <div className="gg bb">
    <Tape /><Tape low />
    <Pic src="bomb/clock" z={470} style={{ position: "absolute", left: 30, top: 116 }} />
    <div style={{ position: "absolute", left: 516, right: 50, top: 74 }}>
      <h1 style={{ fontSize: 74, whiteSpace: "nowrap" }}>Defuse the bomb</h1>
      <p style={{ fontSize: 31, margin: "14px 0 26px", lineHeight: 1.25 }}>One of you can see it. The others know how to stop it. Shout nicely.</p>
      <div className="bb-blue" style={{ padding: "24px 30px", fontSize: 29, lineHeight: 1.4, marginBottom: 32 }}>The defuser faces the TV and holds the cutters.<br />The experts turn their backs. No peeking!<br />Experts read the manual on their phones.<br />Three mistakes, or zero seconds, and it&rsquo;s over.</div>
      <StartButtons onStart={onStart} onHow={onHow} />
      <Facts id="bomb" style={{ marginTop: 34, fontSize: 27 }} />
    </div>
  </div>
);

const How: TvGame["How"] = ({ onStart }) => (
  <HowTo className="bb" onStart={onStart} foot="Beat one and the next is quicker, with someone else at the cutters." steps={[
    { t: "Look", d: "The defuser says what's on the TV: wires, pictures, a lamp, the serial number.", pic: <Pic src="bomb/clock" z={180} /> },
    { t: "Look up", d: "The experts can't see any of it. They ask, and find the answer in their pages.", pic: <div className="bb-blue" style={{ padding: "18px 22px", fontSize: 24 }}>No red? Cut<br />the second.</div> },
    { t: "Cut", d: "The defuser cuts, presses and dials on the phone. Hold the button, so you're sure.", pic: <div style={{ width: 190, display: "grid", gap: 16 }}>{["red", "blue", "yellow"].map((c) => <div key={c} style={{ height: 15, borderRadius: 8, background: PAINT[c] }} />)}</div> },
    { t: "Survive", d: "Solve all three before the clock runs out. Three mistakes and it goes off.", pic: <div className="bb-mono" style={{ background: "#1a0505", color: "#ff4b3e", fontSize: 66, padding: "4px 18px", borderRadius: 8 }}>0:07</div> },
  ]} />
);

const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap }) => {
  const s = seats(people, min, max);
  const z = people.length > 3 ? 104 : 140;
  return (
    <div className="gg bb">
      <Tape />
      <div style={{ position: "absolute", left: 56, top: 74 }}><h1 style={{ fontSize: 60 }}>{s.full ? "The squad is full" : "Bomb squad wanted"}</h1><div role="status" style={{ fontSize: 30, marginTop: 10 }}>{s.note}</div></div>
      <Crowd people={people} onTap={onTap} size={z} room={!s.full} style={{ position: "absolute", left: 60, top: 212, width: 760, fontSize: 26 }} />
      {!s.full && <JoinCard qr={qr} size={290} style={{ position: "absolute", right: 56, top: 80, width: 370, fontSize: 26 }} />}
      <button className="gg-btn go" data-first disabled={!s.ready} onClick={() => onStart()} style={{ position: "absolute", left: 60, bottom: 44 }}>Start Game</button>
    </div>
  );
};

function Wires({ wires, cut }: { wires: string[]; cut: number[] }) {
  const gap = 330 / (wires.length - 1 || 1);
  return (
    <svg width="430" height="430" viewBox="0 0 430 430" role="img" aria-label={`Wires from the top: ${wires.join(", ")}`}>
      {wires.map((c, i) => {
        const y = 60 + i * gap, d = `M40 ${y}C150 ${y - 26 + i * 11} 280 ${y + 28 - i * 11} 390 ${y}`, gone = cut.includes(i);
        const dash = gone ? { strokeDasharray: "120 110 400" } : {};
        return (
          <g key={i} fill="none">
            <path d={d} stroke="#0006" strokeWidth="17" transform="translate(0 7)" {...dash} />
            <path d={d} stroke={PAINT[c]} strokeWidth="17" {...dash} />
            <path d={d} stroke="#fff" strokeOpacity={c === "black" ? 0.25 : 0.5} strokeWidth="4" transform="translate(0 -4)" {...dash} />
            {[36, 394].map((x) => <g key={x}><circle cx={x} cy={y} r="17" fill="#c9b27a" /><circle cx={x} cy={y} r="7" fill="#5c4d25" /></g>)}
          </g>
        );
      })}
    </svg>
  );
}

const Play: TvGame["Play"] = ({ room, view: v, who, act, onAgain, onMore, onOther }) => {
  const me = who(v.defuser), experts: string[] = v.experts, ok = (p: string) => (v.solved.includes(p) ? "ok" : "");
  if (v.step === "boom" || v.step === "safe") {
    const boom = v.step === "boom", left = 3 - v.solved.length, all = [v.defuser, ...experts].map(who).filter((p) => p.id);
    const todo = ["wires", "pictures", "lamp"].filter((p) => !v.solved.includes(p));
    const text = !boom ? `${Math.floor(v.took / 60000)}:${String(Math.floor(v.took / 1000) % 60).padStart(2, "0")}, with ${v.mistakes === 0 ? "no mistakes at all" : v.mistakes === 1 ? "one mistake" : "two mistakes"}.`
      : v.why === "left" ? "Someone walked out. Very understandable." : left === 1 ? `So close. You only had ${PAGE[todo[0]]} left.` : v.why === "time" ? "The clock ran out. Talk faster." : "Three mistakes. Somebody read the wrong line.";
    return (
      <div className={`gg bb ${boom ? "night bb-boom" : ""}`}>
        {!boom && <Tape />}
        <h1 style={{ position: "absolute", left: 0, right: 0, top: boom ? 100 : 90, textAlign: "center", fontSize: boom ? 150 : 110, ...(boom && { WebkitTextStroke: "5px #191b16", color: "#fff" }) }}>{boom ? "Ka-boom!" : "Still in one piece"}</h1>
        <div style={{ position: "absolute", left: 0, right: 0, top: 330, display: "flex", justifyContent: "center", gap: 56 }}>
          {all.map((p, i) => <div key={p.id} className={boom ? "bb-toss" : ""} style={{ textAlign: "center", width: 170, animationDelay: `${i * 0.08}s` }}><Face p={p} size={150} style={{ boxShadow: "0 0 0 6px #ffd23f", transform: `translateY(${boom ? [-20, 24, -8, 16, -26, 10][i] : 0}px) rotate(${boom ? [-16, 12, 24, -9, 14, -20][i] : 0}deg)` }} /></div>)}
        </div>
        <div className="gn-low" style={{ height: 124, background: "#191b16", color: "#fff", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 50px", gap: 20 }}>
          <div style={{ fontSize: 30, lineHeight: 1.2 }}>{text}<div style={{ color: "#ffd23f", fontSize: 25 }}>{boom && room.lights ? "The lights just blinked. That was us." : v.beaten > 0 ? `${v.beaten} defused tonight.` : ""}</div></div>
          <div className="night bb" style={{ background: "none" }}><EndButtons onAgain={onAgain} onMore={onMore} onOther={onOther} style={{ gap: 14 }} /></div>
        </div>
      </div>
    );
  }
  if (v.step === "ready") {
    return (
      <div className="gg bb">
        <Tape />
        <div style={{ position: "absolute", left: 60, top: 90, width: 560 }}><Face p={me} size={190} style={{ boxShadow: "0 0 0 9px #ffd23f" }} /><h1 style={{ fontSize: 58, marginTop: 22 }}>{me.name}, face the TV</h1><p style={{ fontSize: 31, lineHeight: 1.25 }}>You have the cutters. Say what you see, and cut only when they say so.</p></div>
        <div className="bb-blue" style={{ position: "absolute", right: 56, top: 90, width: 560, padding: "26px 30px" }}>
          <h2 style={{ fontSize: 38 }}>Experts, turn around!</h2><p style={{ margin: "8px 0 18px", fontSize: 27 }}>Your page of the manual is on your phone.</p>
          {experts.map((id) => <div key={id} style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 27, marginBottom: 10 }}><Face p={who(id)} size={56} style={{ boxShadow: "0 0 0 4px #fff" }} /><span className={experts.length < 4 ? undefined : "gg-cut"} style={{ minWidth: 0, lineHeight: 1.2 }}>{who(id).name} knows {listNames(v.pages[id].map((p: string) => PAGE[p]))}</span></div>)}
        </div>
        <div style={{ position: "absolute", left: 60, bottom: 44, display: "flex", alignItems: "center", gap: 26, fontSize: 28 }}><button className="gg-btn go" data-first onClick={() => act("light")}>Light the fuse</button>By itself in <Clock endsAt={room.endsAt} /></div>
      </div>
    );
  }
  return (
    <div className="gg bb night">
      <div style={{ position: "absolute", left: 66, right: 66, top: 34, display: "flex", justifyContent: "space-between", alignItems: "center" }}><h2 style={{ fontSize: 38 }}>{me.name}, describe what you see</h2><span style={{ fontSize: 30 }}>Experts, eyes off the TV!</span></div>
      <div key={v.hurt} className={`bb-case ${v.hurt ? "bb-shake" : ""}`}>
        {[[18, 18], [1116, 18], [18, 456], [1116, 456]].map(([x, y]) => <span key={`${x}${y}`} className="bb-screw" style={{ left: x, top: y }} />)}
        <div className={`bb-hole ${ok("wires")}`} style={{ left: 60, top: 34, width: 430, height: 432 }}><Wires wires={v.wires} cut={v.cut} /></div>
        <div className="bb-hole" style={{ left: 520, top: 34, width: 312, height: 164, background: "#1a0505", display: "flex", alignItems: "center", justifyContent: "center" }}><span className="bb-mono" style={{ fontSize: 112, color: "#ff4b3e", lineHeight: 1 }}><Clock endsAt={room.endsAt} /></span></div>
        <div className={`bb-hole ${ok("pictures")}`} style={{ left: 520, top: 220, width: 312, height: 246, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, padding: 14 }}>
          {v.pictures.map((p: string) => <div key={p} style={{ background: "#f4ead0", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: v.pressed.includes(p) ? "0 0 0 5px #6fce5a" : undefined }}><Pic src={`bomb/${p}`} z={92} /></div>)}
        </div>
        <div className="bb-hole" style={{ left: 862, top: 34, width: 238, height: 190, textAlign: "center", padding: "14px 10px", fontSize: 23 }}>Serial number<div className="bb-mono" style={{ background: "#f4ead0", color: "#191b16", fontSize: 34, margin: "8px 24px 14px" }}>{v.serial}</div>
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 10 }}>Mistakes{[0, 1, 2].map((i) => <span key={i} style={{ width: 28, height: 28, borderRadius: "50%", background: i < v.mistakes ? "#ff4b3e" : "#191b16" }} />)}</div></div>
        <div className={`bb-hole ${ok("lamp")}`} style={{ left: 862, top: 246, width: 238, height: 220, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16 }}>
          <span className={`bb-lamp ${v.lamp.blinks ? "blinks" : ""}`} role="img" aria-label={`${v.lamp.lamp} lamp, ${v.lamp.blinks ? "blinking" : "steady"}`} style={{ "--l": PAINT[v.lamp.lamp] } as React.CSSProperties} /><span className="bb-mono" style={{ background: "#191b16", color: "#ffd23f", fontSize: 32, padding: "2px 18px" }}>{v.lamp.label}</span>
        </div>
      </div>
      <div style={{ position: "absolute", left: 66, right: 66, bottom: 30, display: "flex", alignItems: "center", gap: 14, fontSize: 28 }}>{experts.slice(0, 5).map((id) => <Face key={id} p={who(id)} size={56} style={{ boxShadow: "0 0 0 4px #ffd23f" }} />)}<span style={{ flex: 1 }}>{listNames(experts.map((id) => who(id).name))} {experts.length > 1 ? "have" : "has"} the manual</span><span className="big" style={{ fontSize: 30 }}>Solved {v.solved.length} of 3</span></div>
    </div>
  );
};

const game: TvGame = { Details, How, Lobby, Play };
export default game;
