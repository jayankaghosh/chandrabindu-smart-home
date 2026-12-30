"use client";

import { Clock, Face, listNames } from "../Parts";
import type { Parts, Page } from "@/lib/games/bombManual";
import { Crowd, EndButtons, Facts, HowTo, JoinCard, LevelPick, Pic, StartButtons, seats, useLevel } from "../Front";
import type { TvGame } from "../types";
import "./bomb.css";

const PAINT: Record<string, string> = { red: "#dc3545", blue: "#2f7fe0", yellow: "#f5c518", white: "#f2f2f2", black: "#17191a", green: "#36b44a" };
const PAGE: Record<string, string> = { wires: "the wires", pictures: "the pictures", lamp: "the lamp", maze: "the maze", button: "the button", words: "the words", colours: "the colours" };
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
  <HowTo className="bb" onStart={onStart} foot="Every bomb is different, and so is its manual. Beat one and the next is harder, with someone else at the cutters." steps={[
    { t: "Look", d: "The defuser says what's on the TV: wires, a maze, a lamp, a word, the serial number.", pic: <Pic src="bomb/clock" z={180} /> },
    { t: "Look up", d: "The experts can't see any of it. They ask, and find the answer in their pages, new every time.", pic: <div className="bb-blue" style={{ padding: "18px 22px", fontSize: 24 }}>No red? Cut<br />the second.</div> },
    { t: "Cut", d: "The defuser cuts, presses and dials on the phone. Hold the button, so you're sure.", pic: <div style={{ width: 190, display: "grid", gap: 16 }}>{["red", "blue", "yellow"].map((c) => <div key={c} style={{ height: 15, borderRadius: 8, background: PAINT[c] }} />)}</div> },
    { t: "Survive", d: "Solve everything before the clock runs out. Three mistakes and it goes off.", pic: <div className="bb-mono" style={{ background: "#1a0505", color: "#ff4b3e", fontSize: 66, padding: "4px 18px", borderRadius: 8 }}>0:07</div> },
  ]} />
);

const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap }) => {
  const s = seats(people, min, max), [level, setLevel] = useLevel();
  const z = people.length > 3 ? 96 : 120;
  return (
    <div className="gg bb">
      <Tape />
      <div style={{ position: "absolute", left: 56, top: 74 }}><h1 style={{ fontSize: 60 }}>{s.full ? "The squad is full" : "Bomb squad wanted"}</h1><div role="status" style={{ fontSize: 30, marginTop: 10 }}>{s.note}</div></div>
      <Crowd people={people} onTap={onTap} size={z} room={!s.full} style={{ position: "absolute", left: 60, top: 196, width: 760, fontSize: 26 }} />
      {!s.full && <JoinCard qr={qr} size={290} style={{ position: "absolute", right: 56, top: 80, width: 370, fontSize: 26 }} />}
      <LevelPick level={level} onPick={setLevel} say={{ easy: "Short rules and more time.", hard: "All seven puzzles, and rules with a catch." }} style={{ position: "absolute", left: 340, bottom: 44, display: "flex", alignItems: "center", gap: 20, fontSize: 24 }} />
      <button className="gg-btn go" data-first disabled={!s.ready} onClick={() => onStart({ level })} style={{ position: "absolute", left: 60, bottom: 44 }}>Start Game</button>
    </div>
  );
};

/** Every puzzle is drawn on a square of 300, so any number of them fits the case. */
function Art({ page, parts, v }: { page: Page; parts: Partial<Parts>; v: { cut: number[]; pressed: string[]; lit: number; at: number } }) {
  const box = (label: string, inside: React.ReactNode) => <svg viewBox="0 0 300 300" role="img" aria-label={label}>{inside}</svg>;
  const word = (t: string, y: number, z: number, fill = "#ffd23f") => <text x="150" y={y} fontSize={z} fill={fill} textAnchor="middle" className="bb-mono">{t}</text>;
  if (page === "wires") {
    const wires = parts.wires!, gap = 230 / (wires.length - 1);
    return box(`Wires from the top: ${wires.join(", ")}`, wires.map((c, i) => {
      const y = 35 + i * gap, d = `M28 ${y}C105 ${y - 18 + i * 8} 195 ${y + 20 - i * 8} 272 ${y}`, dash = v.cut.includes(i) ? { strokeDasharray: "84 76 300" } : {};
      return (
        <g key={i} fill="none">
          <path d={d} stroke="#0006" strokeWidth="14" transform="translate(0 5)" {...dash} />
          <path d={d} stroke={PAINT[c]} strokeWidth="14" {...dash} />
          <path d={d} stroke="#fff" strokeOpacity={c === "black" ? 0.25 : 0.5} strokeWidth="3" transform="translate(0 -3)" {...dash} />
          {[26, 274].map((x) => <g key={x}><circle cx={x} cy={y} r="14" fill="#c9b27a" /><circle cx={x} cy={y} r="6" fill="#5c4d25" /></g>)}
        </g>
      );
    }));
  }
  if (page === "pictures") {
    return box(`Pictures: ${parts.pictures!.join(", ")}`, parts.pictures!.map((p, i) => {
      const x = 12 + (i % 2) * 142, y = 12 + Math.floor(i / 2) * 142;
      return <g key={p}><rect x={x} y={y} width="134" height="134" rx="12" fill="#f4ead0" stroke="#6fce5a" strokeWidth={v.pressed.includes(p) ? 7 : 0} /><image href={`/games/bomb/${p}.webp`} x={x + 9} y={y + 9} width="116" height="116" /></g>;
    }));
  }
  if (page === "lamp") {
    const { lamp, blinks, label } = parts.lamp!;
    return box(`${lamp} lamp, ${blinks ? "blinking" : "steady"}, with the word ${label}`, <><circle cx="150" cy="112" r="80" fill="#1a1c52" /><circle cx="150" cy="112" r="66" fill={PAINT[lamp]} className={blinks ? "bb-blinks" : ""} /><rect x="60" y="214" width="180" height="62" rx="6" fill="#191b16" />{word(label, 260, 48)}</>);
  }
  if (page === "maze") {
    const { size: n, goal } = parts.maze!, c = 240 / n, mid = (i: number) => ({ x: 48 + (i % n) * c + c / 2, y: 48 + Math.floor(i / n) * c + c / 2 }), me = mid(v.at), to = mid(goal);
    const name = (i: number) => `${"ABCDE"[i % n]}${Math.floor(i / n) + 1}`;
    return box(`You are at ${name(v.at)}, the flag is at ${name(goal)}`, <>
      {Array.from({ length: n * n }, (_, i) => { const p = mid(i); return <circle key={i} cx={p.x} cy={p.y} r="5" fill="#8f93e8" />; })}
      {Array.from({ length: n }, (_, i) => <g key={i} fontSize="28" fill="#ffd23f" textAnchor="middle" className="bb-mono"><text x={48 + i * c + c / 2} y="34">{"ABCDE"[i]}</text><text x="24" y={48 + i * c + c / 2 + 10}>{i + 1}</text></g>)}
      <path d={`M${to.x - 9} ${to.y + 17}v-34l26 9l-20 9`} fill="#ff4b3e" stroke="#fff" strokeWidth="4" strokeLinejoin="round" /><circle cx={me.x} cy={me.y} r="15" fill="#6fce5a" stroke="#fff" strokeWidth="4" />
    </>);
  }
  if (page === "button") {
    const { paint, says } = parts.button!;
    return box(`A ${paint} button that says ${says}`, <><circle cx="150" cy="158" r="126" fill="#0006" /><circle cx="150" cy="150" r="126" fill="#c9cbd6" /><circle cx="150" cy="150" r="106" fill={PAINT[paint]} /><ellipse cx="150" cy="92" rx="66" ry="26" fill="#fff" fillOpacity="0.3" />{word(says, 168, 52, paint === "yellow" ? "#191b16" : "#fff")}</>);
  }
  if (page === "words") return box(`The word ${parts.words!.shown}`, <><rect x="14" y="84" width="272" height="132" rx="12" fill="#191b16" />{word(parts.words!.shown, 172, parts.words!.shown.length > 6 ? 58 : 70)}</>);
  const lights = parts.colours!, w = 276 / lights.length;
  return box(`Lights from the left: ${lights.join(", ")}`, <>{lights.map((c, i) => <g key={i}><circle cx={12 + w * i + w / 2} cy="130" r={w / 2 - 4} fill={PAINT[c]} stroke="#1a1c52" strokeWidth="6" />{i < v.lit && <path d={`M${12 + w * i + w / 2 - 11} 130l8 9l15-18`} fill="none" stroke="#191b16" strokeWidth="7" strokeLinecap="round" />}</g>)}{word("left to right", 228, 30, "#c9cbf5")}</>);
}

const Play: TvGame["Play"] = ({ room, view: v, who, act, onAgain, onMore, onOther }) => {
  const me = who(v.defuser), experts: string[] = v.experts, ok = (p: string) => (v.solved.includes(p) ? "ok" : "");
  if (v.step === "boom" || v.step === "safe") {
    const boom = v.step === "boom", left = v.pages.length - v.solved.length, all = [v.defuser, ...experts].map(who).filter((p) => p.id);
    const todo = (v.pages as string[]).filter((p) => !v.solved.includes(p));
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
          <h2 style={{ fontSize: 38 }}>Experts, turn around!</h2><p style={{ margin: "8px 0 18px", fontSize: 27 }}>The manual of this bomb is on your phones.</p>
          {experts.map((id) => <div key={id} style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 27, marginBottom: 10 }}><Face p={who(id)} size={56} style={{ boxShadow: "0 0 0 4px #fff" }} /><span className={experts.length < 4 ? undefined : "gg-cut"} style={{ minWidth: 0, lineHeight: 1.2 }}>{who(id).name} knows {listNames(v.manualOf[id].map((p: string) => PAGE[p]))}</span></div>)}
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
        <div className="bb-strip">
          <span className="bb-mono" style={{ fontSize: 92, color: "#ff4b3e", lineHeight: 1 }}><Clock endsAt={room.endsAt} /></span>
          <span>Serial number <b className="bb-mono" style={{ background: "#f4ead0", color: "#191b16", fontSize: 40, padding: "2px 18px", marginLeft: 12 }}>{v.serial}</b></span>
          <span style={{ display: "flex", alignItems: "center", gap: 12 }}>Mistakes{[0, 1, 2].map((i) => <i key={i} style={{ width: 34, height: 34, borderRadius: "50%", background: i < v.mistakes ? "#ff4b3e" : "#191b16" }} />)}</span>
        </div>
        <div className="bb-mods">
          {(v.pages as Page[]).map((p) => <div key={p} className={`bb-hole ${ok(p)}`} style={{ "--n": v.pages.length } as React.CSSProperties}><Art page={p} parts={v.parts} v={v} /></div>)}
        </div>
      </div>
      <div style={{ position: "absolute", left: 66, right: 66, bottom: 30, display: "flex", alignItems: "center", gap: 14, fontSize: 28 }}>{experts.slice(0, 5).map((id) => <Face key={id} p={who(id)} size={56} style={{ boxShadow: "0 0 0 4px #ffd23f" }} />)}<span style={{ flex: 1 }}>{listNames(experts.map((id) => who(id).name))} {experts.length > 1 ? "have" : "has"} the manual</span><span className="big" style={{ fontSize: 30 }}>Solved {v.solved.length} of {v.pages.length}</span></div>
    </div>
  );
};

const game: TvGame = { Details, How, Lobby, Play };
export default game;
