"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Brush, Pencil } from "lucide-react";
import { Clock, Face } from "../Parts";
import { buzz } from "../Front";
import type { PhoneGame } from "../types";
import { HIGH, INKS, INK_NAMES, Paper, WIDE, type PaperHandle, type Piece } from "./Paper";
import "./draw.css";

const SEND_MS = 70;

function Easel({ feed, word, name, endsAt, act }: { feed: { id: string; items: Piece[] } | null; word: string; name: string; endsAt: number | null; act: (type: string, data?: unknown) => void }) {
  const [ink, setInk] = useState(0);
  const [thick, setThick] = useState(0);
  const paper = useRef<PaperHandle>(null);
  const now = useRef<{ pen: number; piece: Piece; timer?: ReturnType<typeof setTimeout> } | null>(null);
  // Numbered on from what the hub has, so a reloaded page doesn't add to an old line.
  const count = useRef(0);

  const flush = () => {
    const n = now.current;
    if (!n) return;
    clearTimeout(n.timer);
    n.timer = undefined;
    if (n.piece.length < 5) return;
    act("draw", [n.piece]);
    // The next piece starts where this one ended.
    n.piece = [...n.piece.slice(0, 3), ...n.piece.slice(-2)];
  };
  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = paper.current!.canvas!.getBoundingClientRect();
    const to = (v: number, most: number) => Math.max(0, Math.min(most, Math.round(v * most)));
    return [to((e.clientX - r.left - 3) / (r.width - 6), WIDE), to((e.clientY - r.top - 3) / (r.height - 6), HIGH)];
  };
  const down = (e: PointerEvent) => {
    if (now.current) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    count.current = Math.max(count.current, ...(feed?.items.slice(-1).map((p) => p[0]) ?? [0])) + 1;
    const piece = [count.current, ink, thick, ...at(e)];
    now.current = { pen: e.pointerId, piece };
    paper.current!.add(piece);
    now.current.timer = setTimeout(flush, SEND_MS);
  };
  const move = (e: PointerEvent) => {
    const n = now.current;
    if (!n || n.pen !== e.pointerId) return;
    for (const ev of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) {
      const [x, y] = at(ev), [px, py] = n.piece.slice(-2);
      if (Math.hypot(x - px, y - py) < 5) continue;
      n.piece.push(x, y);
      paper.current!.add([...n.piece.slice(0, 3), px, py, x, y]);
    }
    n.timer ??= setTimeout(flush, SEND_MS);
  };
  const up = (e: PointerEvent) => {
    const n = now.current;
    if (!n || n.pen !== e.pointerId) return;
    if (n.timer) flush();
    now.current = null;
  };
  return (
    <div className="gn ggp dg dgp" style={{ paddingLeft: 12, paddingRight: 12, userSelect: "none" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 12 }}><div><p style={{ fontSize: 17 }}>Draw this, {name}. No letters!</p><h1 style={{ fontSize: 30 }}>{word}</h1></div><span className="big" style={{ fontSize: 34 }}><Clock endsAt={endsAt} /></span></div>
      <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><Paper ref={paper} feed={feed} width={700} label="Your drawing" /></div>
      <div className="dgp-ink">{INKS.map((c, i) => <button key={c} aria-label={INK_NAMES[i]} aria-pressed={i === ink} style={{ background: c }} onClick={() => setInk(i)} />)}</div>
      <div className="dgp-tools">
        <button aria-label="Thin brush" aria-pressed={!thick} onClick={() => setThick(0)}><Pencil size={24} aria-hidden /></button>
        <button aria-label="Thick brush" aria-pressed={!!thick} onClick={() => setThick(1)}><Brush size={28} aria-hidden /></button>
        <button className="do" onClick={() => act("undo")}>Undo</button>
        <button className="do" onClick={() => act("clear")}>Clear</button>
      </div>
    </div>
  );
}

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const [text, setText] = useState("");
  const mine = v.drawing && v.step === "pick";
  useEffect(() => { if (mine) buzz([150, 80, 150]); }, [mine]);
  useEffect(() => { if (v.got) buzz([40, 40, 120]); }, [v.got]);
  useEffect(() => setText(""), [v.turn]);
  const artist = who(v.drawer);

  if (v.drawing && v.step === "draw") return <Easel key={v.turn} feed={room.feed} word={v.word} name={me.name} endsAt={room.endsAt} act={act} />;
  const middle = (body: React.ReactNode) => <div className="gn ggp dg">{body}</div>;
  const big = (t: string, s: string, face = me) => middle(<div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", gap: 18 }}><span className="dg-round"><Face p={face} size={150} /></span><h1 role="status">{t}</h1><p>{s}</p></div>);

  if (mine) {
    return middle(
      <>
        <h1>Your turn, {me.name}</h1><p style={{ marginTop: 8 }}>Pick one to draw. Don&rsquo;t say it out loud.</p>
        <div style={{ display: "grid", gap: 14, margin: "28px auto 0" }}>{v.words.map((w: string, i: number) => <button key={w} className="gg-act" style={{ minHeight: 88, fontSize: 28 }} onClick={() => act("word", i)}>{w}{v.extras[i] > 0 && <span style={{ display: "block", font: "700 17px Karla" }}>{v.extras[i]} extra points each time</span>}</button>)}</div>
        <p style={{ marginTop: 24 }}>Choosing for you in <Clock endsAt={room.endsAt} /></p>
      </>,
    );
  }
  if (v.step === "end") return big(v.place === 1 ? "You win!" : `${v.score} points`, v.place === 1 ? `With ${v.score} points. Frame that.` : "Look at the TV for the scores.");
  if (v.step === "pick") return big(`${artist.name} is choosing`, "Get your thumbs ready.", artist);
  if (v.step === "shown") return big(v.word ? `It was "${v.word}"` : "On to the next", v.gained ? `You got ${v.gained} points. ${v.score} in all.` : v.next ? "Nothing this time. And you're drawing next." : "Nothing this time.");
  if (v.got) return big(v.first ? "First!" : "You got it!", `Plus ${v.gained}. Now not a word.`);

  const send = () => { const t = text.trim(); if (t) { act("guess", t); setText(""); } };
  return middle(
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}><div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}><Face p={artist} size={54} style={{ boxShadow: "0 0 0 4px #c99a3c" }} /><h1 style={{ fontSize: 24 }}>What is {artist.name} drawing?</h1></div><span className="big" style={{ fontSize: 34 }}><Clock endsAt={room.endsAt} /></span></div>
      <form onSubmit={(e) => { e.preventDefault(); send(); }} style={{ marginTop: 22 }}>
        <label style={{ fontSize: 18 }}>Your guess<input type="text" value={text} maxLength={40} autoComplete="off" autoCapitalize="sentences" enterKeyHint="send" onChange={(e) => setText(e.target.value)} style={{ marginTop: 6 }} /></label>
        <button className="gg-act" style={{ marginTop: 12 }} disabled={!text.trim()}>Guess</button>
      </form>
      <div role="status" style={{ marginTop: 18 }}>{v.last && <div className={`gg-line ${v.last.close ? "on" : ""}`} style={{ padding: "12px 16px", display: "block" }}><b style={{ fontSize: 20 }}>{v.last.text}</b><div style={{ fontSize: 17 }}>{v.last.close ? "Ooh, so close!" : "Nope. Try again."}</div></div>}</div>
    </>,
  );
};
export default Phone;
