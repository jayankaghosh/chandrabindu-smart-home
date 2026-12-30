"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Delete, Eye, EyeOff } from "lucide-react";
import { Clock, Face } from "../Parts";
import { buzz, Pic } from "../Front";
import type { PhoneGame } from "../types";
import { Chips, num } from "./Bits";
import "./mind.css";

/** Your own number, shown only for a moment: the other player sits right beside you. */
function Peek({ n }: { n: number }) {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!seen) return;
    const t = setTimeout(() => setSeen(false), 2_500);
    return () => clearTimeout(t);
  }, [seen]);
  return <button className="mr-peek" onClick={() => setSeen(!seen)}>{seen ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}{seen ? <>You hid <b>{num(n)}</b></> : "Peek at your number"}</button>;
}

/** Big keys, so the phone's own keyboard never covers the page. */
function Pad({ from, to, range, verb, wrong, onGo }: { from: number; to: number; range: number; verb: string; wrong: string; onGo: (n: number) => void }) {
  const [text, setText] = useState("");
  const n = Number(text), ok = !!text && n >= from && n <= to;
  const add = (d: string) => setText((t) => (t + d).replace(/^0+/, "").slice(0, String(range).length));
  return (
    <>
      <div className="mr-screen" role="status" aria-label={text ? num(n) : "No number yet"}>{text ? num(n) : <span style={{ opacity: 0.45 }}>?</span>}</div>
      <p role="status" style={{ minHeight: 24, margin: "6px auto", fontSize: 17, textAlign: "center" }}>{text && !ok ? wrong : ""}</p>
      <div className="mr-keys">
        {"123456789".split("").map((d) => <button key={d} onClick={() => add(d)}>{d}</button>)}
        <button className="soft" onClick={() => setText("")}>Clear</button>
        <button onClick={() => add("0")}>0</button>
        <button className="soft" aria-label="Delete the last digit" onClick={() => setText(text.slice(0, -1))}><Delete size={28} aria-hidden /></button>
      </div>
      <button className="gg-act" style={{ marginTop: 16 }} disabled={!ok} onClick={() => { buzz(30); onGo(n); }}>{ok ? `${verb} ${num(n)}` : verb}</button>
    </>
  );
}

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const them = who(v.them), mine = v.step === "guess" && v.turn === me.id;
  useEffect(() => { if (mine) buzz([80, 60, 80]); }, [mine]);
  const head = (t: string, s: ReactNode) => (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}><Face p={me} size={58} style={{ boxShadow: "0 0 0 4px #ff2d95" }} /><div role="status" style={{ minWidth: 0, paddingRight: 56 }}><h1 style={{ fontSize: 24 }}>{t}</h1><p style={{ fontSize: 17 }}>{s}</p></div></div>
  );
  const gap = <div style={{ flex: 1, minHeight: 12 }} />;
  const page = (body: ReactNode) => <div className="gn ggp mr">{body}</div>;

  if (v.step === "end") {
    const won = v.winner === me.id;
    return page(
      <>
        {head(won ? "You read their mind!" : `${them.name} got there first`, won ? "Try to look humble." : "They were lucky. Obviously.")}
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: "12px 0" }}><Pic src={won ? "mind/win" : "mind/front"} z={230} /></div>
        <div style={{ display: "flex", gap: 12, marginBottom: 18 }}>
          {[["You hid", me.id], [`${them.name} hid`, v.them]].map(([t, id]) => <div key={id} className="gg-card" style={{ flex: 1, minWidth: 0, padding: 12, textAlign: "center" }}><div className="gg-cut" style={{ fontSize: 18 }}>{t}</div><div className="big" style={{ fontSize: 34, color: "#d6006f" }}>{num(v.numbers[id])}</div></div>)}
        </div>
        <p style={{ textAlign: "center" }}>Another round? It starts from the TV.</p>
      </>,
    );
  }
  if (v.step === "pick" && v.mine === null) {
    return page(<>{head("Hide a number", <>From 1 to {num(v.range)}. Keep it secret. <Clock endsAt={room.endsAt} /></>)}{gap}<Pad key="pick" from={1} to={v.range} range={v.range} verb="Hide" wrong={`It has to be from 1 to ${num(v.range)}`} onGo={(n) => act("pick", n)} /></>);
  }
  if (mine) {
    return page(
      <>
        {head("Your turn!", <>What is {them.name} hiding? <Clock endsAt={room.endsAt} /></>)}
        {gap}
        <div style={{ textAlign: "center", marginBottom: 10 }}><div className="big" style={{ fontSize: 28 }}>{v.odd ? "Somebody lied to you" : v.from === v.to ? `It ${v.tricky ? "looks like" : "can only be"} ${num(v.from)}` : `${num(v.from)} to ${num(v.to)}`}</div>
          {v.last.length > 0 && <div style={{ display: "flex", justifyContent: "center", gap: 6, marginTop: 8 }}><Chips list={v.last} most={3} /></div>}</div>
        <Pad key={v.count} from={v.tricky ? 1 : v.from} to={v.tricky ? v.range : v.to} range={v.range} verb="Guess" wrong={v.tries && !v.tricky ? `Already ruled out. Try ${num(v.from)} to ${num(v.to)}` : `It has to be from 1 to ${num(v.range)}`} onGo={(n) => act("guess", n)} />
      </>,
    );
  }
  const said = v.said?.by === me.id ? v.last.at(-1) : null;
  return page(
    <>
      {v.step === "pick" ? head("Locked in", `Waiting for ${them.name} to hide one`) : head(`${them.name} is guessing`, v.slept === me.id ? "You ran out of time, so your turn went by" : "Keep a straight face")}
      <div key={v.count} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "14px 0" }}>
        {said ? <><p style={{ fontSize: 20 }}>It isn&rsquo;t {num(said.n)}. Go</p><div className={`mr-${said.say}`}><Pic src={said.say === "higher" ? "mind/up" : "mind/down"} z={170} style={{ margin: "10px 0 4px" }} /></div><div className={`big shout ${said.say}`} style={{ fontSize: 52 }}>{said.say === "higher" ? "Higher!" : "Lower!"}</div></>
          : <Pic src={v.step === "pick" ? "mind/secret" : "mind/front"} z={210} />}
      </div>
      {v.tries > 0 && <div className="gg-line" style={{ display: "block", padding: "12px 14px", textAlign: "center", marginBottom: 14 }}><div style={{ fontSize: 17 }}>{v.odd ? "The answers can't all be true" : <>{them.name}&rsquo;s number is from</>}</div><div className="big" style={{ fontSize: 26, margin: "4px 0 10px" }}>{num(v.from)} to {num(v.to)}</div><div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 6 }}><Chips list={v.last} most={6} /></div></div>}
      {v.step === "guess" && v.lie && <button className="gg-act soft" style={{ minHeight: 54, fontSize: 19, marginBottom: 12 }} aria-pressed={v.lie === "next"} disabled={v.lie === "told"} onClick={() => { buzz(20); act("lie"); }}>{v.lie === "told" ? "You have told your one lie" : v.lie === "next" ? "Lying about the next guess. Take it back?" : "Lie about their next guess"}</button>}
      <Peek n={v.mine} />
    </>,
  );
};
export default Phone;
