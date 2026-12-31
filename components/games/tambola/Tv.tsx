"use client";

import { useEffect } from "react";
import { Face } from "../Parts";
import { Crowd, EndButtons, Facts, HowTo, JoinCard, LevelPick, Pic, seats, StartButtons, useLevel } from "../Front";
import { soundOn } from "../sound";
import type { TvGame } from "../types";
import { PRIZE, type Prize } from "@/lib/games/tambolaPrizes";
import "./tambola.css";

const Flowers = () => <div className="tb-flowers" aria-hidden />;
const Ball = ({ n, z }: { n: number; z: number }) => <span key={n} className="tb-ball tb-pop" style={{ width: z, height: z, fontSize: z * 0.36 }}><span>{n}</span></span>;

const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const TEENS = ["ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
/** The way a caller says it: the digits, then the number. */
function said(n: number): string {
  const t = Math.floor(n / 10), o = n % 10;
  if (!t) return `Only number ${ONES[o]}!`;
  const whole = t === 1 ? TEENS[o] : o ? `${TENS[t]}-${ONES[o]}` : TENS[t];
  return o === 0 ? `${cap(ONES[t])} and blank, ${whole}!` : t === o ? `Double ${ONES[o]}, ${whole}!` : `${cap(ONES[t])} and ${ONES[o]}, ${whole}!`;
}

const Details: TvGame["Details"] = ({ onStart, onHow }) => (
  <div className="gg tb">
    <Flowers />
    <Pic src="tambola/chest" z={300} style={{ position: "absolute", left: 36, top: 128 }} />
    <Pic src="tambola/elephant" z={290} style={{ position: "absolute", right: 14, top: 118 }} />
    <div style={{ position: "absolute", left: 330, right: 330, top: 82, textAlign: "center" }}>
      <h1 style={{ fontSize: 150, lineHeight: 0.95 }}>Tambola</h1>
      <h2 style={{ fontSize: 42, color: "#fff" }}>Housie, as some of you call it</h2>
      <p style={{ margin: "14px 0 0", fontSize: 26, lineHeight: 1.35 }}>The TV calls the numbers. Mark your ticket, spot your line, and shout before anyone else does.</p>
    </div>
    <div style={{ position: "absolute", left: 56, right: 56, top: 450, display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16 }}>
      {["Your ticket is on your phone", "Tap each number as it's called", "Claim a line, the corners or a full house", "A wrong claim costs you the next number"].map((t) => <div key={t} className="gg-card" style={{ padding: "16px 22px 12px", fontSize: 23, lineHeight: 1.25, textAlign: "center" }}>{t}</div>)}
    </div>
    <div style={{ position: "absolute", left: 56, right: 56, bottom: 44, display: "flex", justifyContent: "space-between", alignItems: "center" }}><StartButtons onStart={onStart} onHow={onHow} /><Facts id="tambola" /></div>
  </div>
);

const How: TvGame["How"] = ({ onStart }) => (
  <HowTo className="tb" onStart={onStart} foot="The first to claim a prize gets it. On Tricky, the prizes change every game." steps={[
    { t: "Listen", d: "A new number every seven seconds, on the TV and on your phone.", pic: <Ball n={47} z={140} /> },
    { t: "Mark", d: "Tap it on your ticket. A number you forget to mark doesn't count.", pic: <div className="tb-ticket" style={{ width: 190 }}><div className="tb-grid" style={{ gridTemplateColumns: "repeat(3, 1fr)", marginTop: 0 }}><span className="on"><span>4</span></span><span /><span style={{ background: "#fff" }}>35</span></div></div> },
    { t: "Claim", d: "A whole line, the four corners, or all fifteen. Press the button before the others do.", pic: <Pic src="tambola/chest" z={170} /> },
    { t: "Careful", d: "Claim something you don't have and you sit out the next number.", pic: <Pic src="tambola/elephant" z={170} /> },
  ]} />
);

const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap }) => {
  const s = seats(people, min, max), [level, setLevel] = useLevel();
  const z = people.length > 9 ? 84 : people.length > 7 ? 100 : 114;
  return (
    <div className="gg tb">
      <Flowers />
      <div style={{ position: "absolute", left: 56, top: 84 }}><h1 style={{ fontSize: 70 }}>{s.full ? "Tickets sold out" : "Get your tickets here"}</h1><div role="status" style={{ fontSize: 26, marginTop: 4 }}>{s.note}</div></div>
      <Crowd people={people} onTap={onTap} size={z} room={!s.full} style={{ position: "absolute", left: 64, top: 222, width: s.full ? 1150 : 740 }} />
      {!s.full && <JoinCard qr={qr} size={280} style={{ position: "absolute", right: 56, top: 92, width: 380 }} />}
      <button className="gg-btn go" data-first disabled={!s.ready} onClick={() => onStart({ level })} style={{ position: "absolute", left: 60, bottom: 40 }}>Start Game</button>
      <LevelPick level={level} onPick={setLevel} say={{ easy: "The five usual prizes.", hard: "Other prizes every game." }} style={{ position: "absolute", left: 370, bottom: 40, display: "flex", alignItems: "center", gap: 18, fontSize: 24 }} />
    </div>
  );
};

const Play: TvGame["Play"] = ({ view: v, who, act, onAgain, onMore, onOther }) => {
  const now: number | undefined = v.called.at(-1);
  useEffect(() => {
    if (!now || v.how || !soundOn() || !("speechSynthesis" in window)) return;
    speechSynthesis.cancel();
    speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(said(now)), { lang: "en-IN", rate: 0.9 }));
  }, [now, v.how]);
  const won = v.won as Partial<Record<Prize, string>>;
  const prizes: Prize[] = v.prizes;
  const claim = v.claim as { id: string; what: Prize; ok: boolean; n: number } | null;

  if (v.how) {
    const board = Object.entries(v.scores as Record<string, number>).map(([id, n]) => ({ p: who(id), n })).filter((x) => x.p.id).sort((a, b) => b.n - a.n);
    const best = won.full ? who(won.full) : null;
    return (
      <div className="gg tb">
        <Flowers />
        <div style={{ position: "absolute", left: 64, top: 96, width: 560 }}>
          {best?.id ? <Face p={best} size={210} style={{ boxShadow: "0 0 0 8px #ffc107" }} /> : <Pic src="tambola/chest" z={230} />}
          <h1 style={{ fontSize: 76, marginTop: 24 }}>{best ? `Full house, ${best.name}!` : v.how === "out" ? "All 90 are out" : "Nobody left to play"}</h1>
          <p style={{ margin: "10px 0 0", fontSize: 27, lineHeight: 1.35 }}>{best ? `It took ${v.called.length} numbers.` : "The full house stays with the house."}</p>
        </div>
        <div style={{ position: "absolute", right: 56, top: 96, width: 540, display: "grid", gap: 8 }}>
          {prizes.map((p) => <div key={p} className="gg-line" style={{ fontSize: 25, padding: "9px 20px" }}><span style={{ flex: 1 }}>{PRIZE[p]}</span>{won[p] ? <><Face p={who(won[p]!)} size={36} /><b className="gold">{who(won[p]!).name}</b></> : "Unclaimed"}</div>)}
          {board.length > 0 && <p style={{ margin: "10px 0 0", fontSize: 25, lineHeight: 1.45 }}>Tonight: {board.slice(0, 6).map((b) => `${b.p.name} ${b.n}`).join(", ")}</p>}
        </div>
        <EndButtons onAgain={onAgain} onMore={onMore} onOther={onOther} style={{ position: "absolute", left: 64, bottom: 44 }} />
      </div>
    );
  }

  const out = new Set<number>(v.called);
  return (
    <div className="gg tb">
      <Flowers />
      <div style={{ position: "absolute", left: 48, top: 84, width: 700, height: 588, background: "linear-gradient(#ffb43d, #ff8a1f)", borderRadius: 18, padding: 20, boxShadow: "inset 0 0 0 6px #e09b3d", display: "grid", gridTemplateColumns: "repeat(10, minmax(0, 1fr))", gridTemplateRows: "repeat(9, minmax(0, 1fr))", gap: 7 }}>
        {Array.from({ length: 90 }, (_, i) => i + 1).map((n) => <div key={n} style={{ display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 7, fontSize: 27, lineHeight: 1, paddingTop: 4, ...(n === now ? { background: "#c2185b", color: "#fff", fontWeight: 800, boxShadow: "0 0 0 4px #ffc107" } : out.has(n) ? { background: "#ffc107", color: "#4a0a28", fontWeight: 800 } : { background: "#fff6d6", color: "#7a5a63" }) }}>{n}</div>)}
      </div>
      <div style={{ position: "absolute", left: 786, right: 44, top: 84 }}>
        <div style={{ height: 170, display: "flex", alignItems: "center", gap: 22 }}>
          {now ? <Ball key={now} n={now} z={170} /> : <Pic src="tambola/elephant" z={165} />}
          <h2 style={{ fontSize: 35, lineHeight: 1.05 }}>{now ? said(now) : "Eyes on your ticket. First number coming."}</h2>
        </div>
        <div style={{ height: 48, marginTop: 10, display: "flex", alignItems: "center", gap: 9, fontSize: 22 }}>{v.called.length > 1 && <>Before that {v.called.slice(-6, -1).reverse().map((n: number) => <span key={n} style={{ width: 46, height: 46, borderRadius: "50%", background: "#fff", color: "#4a0a28", display: "flex", alignItems: "center", justifyContent: "center", paddingTop: 4, fontWeight: 800 }}>{n}</span>)}</>}</div>
        <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
          {prizes.map((p) => <div key={p} className="gg-line" style={{ fontSize: 23, height: 270 / prizes.length - 6, padding: "3px 18px" }}><span style={{ flex: 1 }}>{PRIZE[p]}</span>{won[p] ? <><Face p={who(won[p]!)} size={prizes.length > 5 ? 30 : 34} /><b className="gold">{who(won[p]!).name}</b></> : "Open"}</div>)}
        </div>
        <div role="status" style={{ marginTop: 8, fontSize: 21, fontWeight: 700 }}>{claim && (claim.ok ? `${who(claim.id).name} got the ${PRIZE[claim.what].split(",")[0].toLowerCase()}!` : `${who(claim.id).name} claimed too soon. Sit out the next one.`)}</div>
      </div>
      <button className="gg-btn" data-first onClick={() => act("next")} style={{ position: "absolute", right: 44, bottom: 28, minHeight: 56, fontSize: 26 }}>Next number</button>
    </div>
  );
};

const game: TvGame = { Details, How, Lobby, Play };
export default game;
