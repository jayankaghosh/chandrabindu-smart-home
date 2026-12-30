"use client";

import { useEffect, useState } from "react";
import { banned, OPS, sum, work, type Op, type Step } from "@/lib/games/numberMath";
import { Clock, Face } from "../Parts";
import { buzz } from "../Front";
import type { PhoneGame } from "../types";
import { away, RULES } from "./Bits";
import "./number.css";

const NAME: Record<Op, string> = { "+": "plus", "-": "minus", "×": "times", "÷": "divided by" };

const Phone: PhoneGame = ({ room, view: v, me, act }) => {
  const [steps, setSteps] = useState<Step[]>([]), [a, setA] = useState<number | null>(null), [op, setOp] = useState<Op | null>(null), [no, setNo] = useState("");
  const p = v.puzzle, clear = () => { setA(null); setOp(null); };
  useEffect(() => { setSteps([]); clear(); setNo(""); }, [v.n]);
  useEffect(() => { if (v.step === "play" && v.best?.off === 0) buzz([60, 40, 160]); }, [v.best?.off, v.step]);

  if (v.step === "end") return (
    <div className="gn ggp nm" style={{ justifyContent: "center", textAlign: "center" }}>
      <Face p={me} size={130} style={{ flex: "none", width: 130, height: 130, boxShadow: "0 0 0 6px #ffe14a" }} />
      <h1 style={{ marginTop: 24 }}>{!v.solo && v.place === 0 && v.points ? "Top of the class!" : `${v.points} points`}</h1><p style={{ marginTop: 10 }}>Look at the TV for the scores.</p>
    </div>
  );
  const [title, text] = RULES[p.rule as keyof typeof RULES];
  const top = (t: string, s: string) => <div role="status" style={{ display: "flex", alignItems: "center", gap: 14, paddingRight: 50 }}><Face p={me} size={54} style={{ boxShadow: "0 0 0 4px #ffe14a" }} /><div style={{ minWidth: 0 }}><h1 style={{ fontSize: 25 }}>{t}</h1><p style={{ fontSize: 16, marginTop: 3 }}>{s}</p></div></div>;
  if (v.step === "show" || v.done) {
    const over = v.step === "show";
    return (
      <div className="gn ggp nm">
        {top(v.best ? (v.best.off === 0 ? "You got it!" : `${v.best.value}, ${away(v.best.off)}`) : "No answer this time", over ? `+${v.got ?? 0} points, ${v.points} so far` : "Waiting for the others to finish")}
        {over && <div className="nm-way" style={{ background: "#ffe14a", marginTop: 26 }}><p style={{ marginBottom: 8 }}>One way to make {p.target}</p><div className="nm-sums" style={{ fontSize: 24 }}>{v.answer.map((l: string, i: number) => <div key={i}>{l}</div>)}</div></div>}
        <div style={{ flex: 1 }} />
        {over && v.solo && <button className="gg-act" onClick={() => act("next")}>{v.n === v.of ? "Results" : "Next one"}</button>}
      </div>
    );
  }

  const w = work(p, steps), list: (number | null)[] = w?.list ?? p.numbers;
  // A made number is gold too when the gold one went into it.
  const gold = new Set<number>(p.gold >= 0 ? [p.gold] : []);
  steps.forEach(([i, , j], k) => { if (gold.has(i) || gold.has(j)) gold.add(p.numbers.length + k); });
  const tile = (i: number) => {
    setNo("");
    if (a === i) return clear();
    if (a === null || !op) return setA(i);
    if (sum(list[a]!, op, list[i]!) === null) { setNo(op === "÷" ? "That doesn't divide evenly" : op === "-" ? "That leaves nothing" : "That's too big"); setA(null); setOp(null); return buzz([40, 40, 40]); }
    const next: Step[] = [...steps, [a, op, i]];
    setSteps(next);
    // Not picked for you: that reads as one long sum, when 25 × 4 and 5 × 20 can each be made first and then added.
    clear();
    buzz(20);
    act("try", next);
  };
  return (
    <div className="gn ggp nm nm-work">
      {top(title, text)}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "14px auto" }}>
        <div><span style={{ fontSize: 18 }}>Make</span><div className="big" style={{ fontSize: 58, color: "#ffe14a" }}>{p.target}</div></div>
        <div style={{ textAlign: "right" }}><div className="big" style={{ fontSize: 34 }}><Clock endsAt={room.endsAt} /></div><span style={{ fontSize: 18 }}>{v.best ? `Best: ${v.best.value}, ${away(v.best.off)}` : "Nothing yet"}</span></div>
      </div>
      <div className="nm-grid">
        {list.map((n, i) => <button key={`${i} ${n}`} className={`${n === null ? "gone" : ""} ${gold.has(i) ? "gold" : ""} ${i >= p.numbers.length ? "made" : ""}`} disabled={n === null} aria-pressed={a === i} onClick={() => tile(i)}>{n}</button>).filter((_, i) => i < p.numbers.length || list[i] !== null)}
      </div>
      <div className="nm-ops">{OPS.filter((o) => !banned(p.rule, o)).map((o) => <button key={o} aria-label={NAME[o]} aria-pressed={op === o} disabled={a === null} onClick={() => setOp(o)}>{o === "-" ? "−" : o}</button>)}</div>
      <p key={no} role="status" className={no ? "nm-no" : ""} style={{ textAlign: "center", minHeight: 27, margin: "12px auto" }}>{no || (a === null ? (steps.length ? "Any two. The rest can wait." : "Tap a number") : !op ? "Now a sign" : "And another number")}</p>
      <div style={{ flex: 1 }} />
      <div style={{ display: "flex", gap: 12 }}>
        <button className="gg-act soft" disabled={!steps.length} onClick={() => { setSteps(steps.slice(0, -1)); clear(); setNo(""); }}>Undo</button>
        <button className="gg-act" disabled={!v.best} onClick={() => act("done")}>Done</button>
      </div>
    </div>
  );
};
export default Phone;
