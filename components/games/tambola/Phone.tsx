"use client";

import { useEffect, useState } from "react";
import type { PhoneGame } from "../types";
import { buzz } from "../Front";
import { missing, PRIZE, type Prize } from "@/lib/games/tambolaPrizes";
import "./tambola.css";

const name = (p: Prize) => PRIZE[p].split(",")[0].toLowerCase();

const Phone: PhoneGame = ({ view: v, me, act }) => {
  // Shown marked at once, without waiting for the hub to say so.
  const [mine, setMine] = useState<number[]>([]);
  const [no, setNo] = useState<number | null>(null);
  const now: number | undefined = v.called.at(-1), before: number[] = v.called.slice(-4, -1).reverse();
  useEffect(() => { if (now) buzz(40); }, [now]);
  const rows: number[][] = v.ticket;
  const marks = new Set<number>([...v.marks, ...mine]);
  const prizes: Prize[] = v.prizes, open = prizes.filter((p) => !v.won[p]);
  const left = (p: Prize) => missing(rows, marks, p);
  const near = open.map((p) => ({ p, l: left(p) })).find((x) => Array.isArray(x.l) && x.l.length === 1);

  const tap = (n: number) => {
    if (!v.called.includes(n)) { setNo(n); setTimeout(() => setNo(null), 350); return; }
    setMine((m) => [...m, n]);
    act("mark", n);
  };

  const title = v.how ? (v.mine.length ? `Well played, ${me.name}!` : "So close!") : near ? `So close, ${me.name}!` : now ? "Got it on your ticket?" : `Good luck, ${me.name}`;
  const text = v.how ? (v.mine.length ? `You won ${v.mine.map((p: Prize) => name(p)).join(", ")}.` : "The numbers were against you. Again?")
    : near ? `You need ${(near.l as number[])[0]} for the ${name(near.p)}.` : now ? (before.length ? `Before that: ${before.join(", ")}` : "Tap it to mark it.") : "The first number is coming.";
  return (
    <div className="gn ggp tb" style={{ paddingTop: 80, position: "relative", paddingLeft: 12, paddingRight: 12 }}>
      <div className="tb-flowers" aria-hidden style={{ maxWidth: "none" }} />
      <div style={{ display: "flex", alignItems: "center", gap: 14, minHeight: 84 }}>
        {now && <span key={now} className="tb-ball tb-pop" style={{ width: 82, height: 82, fontSize: 30 }}><span>{now}</span></span>}
        <div role="status"><h1>{title}</h1><p>{text}</p></div>
      </div>
      <div className="tb-ticket" style={{ marginTop: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 17 }}><span>{me.name}'s ticket</span><span>Tap to mark</span></div>
        <div className="tb-grid">
          {rows.flat().map((n, i) => !n ? <span key={i} /> : marks.has(n) ? <button key={i} className="on" aria-label={`${n}, marked`}><span>{n}</span></button> : <button key={i} className={no === n ? "no" : ""} disabled={!!v.how} onClick={() => tap(n)}>{n}</button>)}
        </div>
      </div>
      {!v.how && (
        <>
          <p className={v.barred ? "" : "tb-hint"} style={{ margin: "14px auto 10px" }}>{v.barred ? `Too soon! You can claim again after ${v.barred === 1 ? "the next number" : "two more numbers"}.` : "Got one? Claim it before someone else does."}</p>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 10 }}>
            {prizes.map((p) => {
              const l = left(p), ready = Array.isArray(l) ? !l.length : !l;
              return <button key={p} className={`gg-act ${ready && !v.won[p] ? "" : "soft"}`} disabled={!!v.won[p] || !!v.barred} onClick={() => act("claim", p)} style={{ minHeight: 56, fontSize: PRIZE[p].length > 13 ? 19 : 22, ...(p === "full" && prizes.length % 2 && { gridColumn: "1 / -1" }) }}>{PRIZE[p]}{v.won[p] ? " is gone" : ""}</button>;
            })}
          </div>
        </>
      )}
    </div>
  );
};
export default Phone;
