"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { COLUMNS, DIAL, LAMPS, WIRE_TEXT, type Page } from "@/lib/games/bombManual";
import { Clock, Face, listNames } from "../Parts";
import { buzz, Pic } from "../Front";
import type { PhoneGame } from "../types";
import "./bomb.css";

const PAINT: Record<string, string> = { red: "#dc3545", blue: "#2f7fe0", yellow: "#f5c518", white: "#f2f2f2", black: "#17191a", green: "#36b44a" };
const NAME: Record<Page, string> = { wires: "Wires", pictures: "Pictures", lamp: "Lamp" };
const HOLD_MS = 700;

/** Held down for a moment, so that nothing is cut by accident. */
function Hold({ children, disabled, onDone }: { children: React.ReactNode; disabled?: boolean; onDone: () => void }) {
  const [held, setHeld] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout>>();
  const up = () => { clearTimeout(t.current); setHeld(false); };
  const down = () => { if (disabled || held) return; setHeld(true); buzz(20); t.current = setTimeout(() => { setHeld(false); buzz(70); onDone(); }, HOLD_MS); };
  useEffect(() => () => clearTimeout(t.current), []);
  return <button className={`bbp-hold ${held ? "held" : ""}`} disabled={disabled} onPointerDown={down} onPointerUp={up} onPointerLeave={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} onKeyDown={(e) => { if (!e.repeat && (e.key === "Enter" || e.key === " ")) down(); }} onKeyUp={up}><span>{children}</span></button>;
}

const Tabs = ({ list, at, solved, onPick }: { list: Page[]; at: Page; solved: Page[]; onPick: (p: Page) => void }) => (
  <div className="bbp-tabs">{list.map((p) => <button key={p} aria-pressed={p === at} onClick={() => onPick(p)}>{NAME[p]}{solved.includes(p) && <Check size={20} strokeWidth={3.5} aria-label=", solved" style={{ display: "inline", verticalAlign: "-3px", marginLeft: 5 }} />}</button>)}</div>
);

const Sheet = ({ page }: { page: Page }) => page === "wires" ? (
  <div className="bbp-sheet"><h2 style={{ fontSize: 22 }}>Ask: how many wires?</h2>{WIRE_TEXT.map(([t, d]) => <div key={t}><b>{t}.</b> {d}</div>)}</div>
) : page === "pictures" ? (
  <div className="bbp-sheet"><h2 style={{ fontSize: 22 }}>Ask: which four pictures?</h2>
    <div>Find the one column that has all four. Press them in its order, <b>top to bottom</b>.<div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 5, marginTop: 10 }}>{COLUMNS.map((c, i) => <div key={i} style={{ background: "#f4ead0", borderRadius: 8, padding: "3px 0", display: "flex", flexDirection: "column", alignItems: "center" }}>{c.map((p) => <Pic key={p} src={`bomb/${p}`} z={50} />)}</div>)}</div></div></div>
) : (
  <div className="bbp-sheet"><h2 style={{ fontSize: 22 }}>Ask: what is the lamp doing?</h2>
    <div>Set the dial to this number:<table style={{ width: "100%", marginTop: 8, borderCollapse: "collapse", textAlign: "center", fontSize: 22 }}><thead><tr><th scope="col" style={{ textAlign: "left" }}>Lamp</th><th scope="col">Steady</th><th scope="col">Blinking</th></tr></thead><tbody>{LAMPS.map((l) => <tr key={l} style={{ borderTop: "1px solid #1f5fa855", height: 46 }}><th scope="row" style={{ textAlign: "left", textTransform: "capitalize" }}><i style={{ display: "inline-block", width: 24, height: 24, borderRadius: "50%", background: PAINT[l], border: "2px solid #14315a", verticalAlign: -5, marginRight: 10 }} />{l}</th><td>{DIAL[l][0]}</td><td>{DIAL[l][1]}</td></tr>)}</tbody></table></div>
    <div><b>Then ask for the word under it.</b> If it says HOLD, add one.</div></div>
);

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const pages: Page[] = v.mine ? ["wires", "pictures", "lamp"] : v.pages;
  const [tab, setTab] = useState<Page>("wires");
  const [wire, setWire] = useState<number | null>(null);
  const [dial, setDial] = useState(1);
  const at = pages.includes(tab) ? tab : pages[0];
  useEffect(() => { if (v.hurt) buzz([200, 60, 200]); }, [v.hurt]);
  const lost = v.step === "boom", done = lost || v.step === "safe";

  if (done) {
    return <div className="gn ggp bb bbp" style={{ textAlign: "center", justifyContent: "center", gap: 18 }}><Face p={me} size={150} style={{ width: 150, margin: "0 auto", boxShadow: "0 0 0 7px #ffd23f" }} /><h1 style={{ fontSize: 42 }}>{lost ? "Ka-boom!" : "You did it!"}</h1><p style={{ fontSize: 22 }}>{lost ? (v.why === "time" ? "Out of time." : v.why === "left" ? "The squad fell apart." : "That was the third mistake.") : `With ${v.mistakes || "no"} ${v.mistakes === 1 ? "mistake" : "mistakes"}.`} Look at the TV.</p></div>;
  }
  if (!v.mine) {
    return (
      <div className="gn ggp bb bbp paper">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}><h1>{v.step === "ready" ? "Turn around!" : "The manual"}</h1>{v.step === "live" && <span className="bb-mono" style={{ fontSize: 32, color: "#ffd23f" }}><Clock endsAt={room.endsAt} /></span>}</div>
        <p style={{ marginTop: 6 }}>{v.step === "ready" ? `Don't look at the TV. You know ${listNames(pages.map((p) => NAME[p].toLowerCase()))}.` : `Ask ${who(v.defuser).name} what they see. ${v.mistakes ? `${v.mistakes} ${v.mistakes > 1 ? "mistakes" : "mistake"} so far.` : ""}`}</p>
        {pages.length > 1 && <Tabs list={pages} at={at} solved={v.solved} onPick={setTab} />}
        {v.solved.includes(at) && <p style={{ marginTop: 14, color: "#ffd23f" }}>This one is solved.</p>}
        <Sheet page={at} />
      </div>
    );
  }
  if (v.step === "ready") {
    return <div className="gn ggp bb bbp"><h1>You hold the cutters, {me.name}</h1><p style={{ marginTop: 10 }}>Face the TV. Tell the others what&rsquo;s on it: colours, order, everything. They can&rsquo;t see it.</p><div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}><Pic src="bomb/clock" z={230} /></div><button className="gg-act" style={{ minHeight: 84 }} onClick={() => act("light")}>Light the fuse</button></div>;
  }
  const solved = v.solved.includes(at);
  return (
    <div className="gn ggp bb bbp" style={{ userSelect: "none", WebkitUserSelect: "none" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}><h1 style={{ fontSize: 25 }}>Your cutters, {me.name}</h1><span className="bb-mono" style={{ fontSize: 32, color: "#ffd23f" }}><Clock endsAt={room.endsAt} /></span></div>
      <p style={{ marginTop: 4 }}>{v.mistakes ? `${v.mistakes} of 3 mistakes.` : "Say what's on the TV."} Cut only when they say so.</p>
      <Tabs list={pages} at={at} solved={v.solved} onPick={setTab} />
      <div className="bbp-box" style={solved ? { boxShadow: "0 0 0 4px #6fce5a" } : undefined}>
        {at === "wires" && v.wires.map((c: string, i: number) => <button key={i} className={`bbp-wire ${v.cut.includes(i) ? "cut" : ""}`} aria-pressed={wire === i && !v.cut.includes(i)} disabled={solved || v.cut.includes(i)} onClick={() => setWire(i)} style={{ "--w": PAINT[c] } as React.CSSProperties}><i aria-hidden /><span style={{ width: 66, textAlign: "left" }}>{c}</span></button>)}
        {at === "pictures" && <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, maxWidth: 320, margin: "0 auto" }}>{v.pictures.map((p: string) => <button key={p} aria-label={p} className={`bbp-pic ${v.pressed.includes(p) ? "on" : ""}`} disabled={solved || v.pressed.includes(p)} onClick={() => { buzz(30); act("press", p); }}><Pic src={`bomb/${p}`} z={110} /></button>)}</div>}
        {at === "lamp" && <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "26px 8px" }}><button className="gg-act soft" aria-label="Lower" style={{ width: 74 }} disabled={solved || dial < 2} onClick={() => setDial(dial - 1)}><Minus size={34} style={{ margin: "0 auto" }} /></button><span className="bb-mono" aria-live="polite" style={{ fontSize: 110, lineHeight: 1 }}>{dial}</span><button className="gg-act soft" aria-label="Higher" style={{ width: 74 }} disabled={solved || dial > 5} onClick={() => setDial(dial + 1)}><Plus size={34} style={{ margin: "0 auto" }} /></button></div>}
      </div>
      <div style={{ flex: 1, minHeight: 14 }} />
      {solved ? <p style={{ textAlign: "center", fontSize: 22 }}>Solved. On to the next.</p>
        : at === "wires" ? <Hold key={v.cut.length} disabled={wire === null || v.cut.includes(wire)} onDone={() => act("cut", wire)}>{wire === null || v.cut.includes(wire) ? "Choose a wire" : `Hold to cut ${v.wires[wire]}`}</Hold>
        : at === "lamp" ? <Hold onDone={() => act("dial", dial)}>Hold to set it to {dial}</Hold> : <p style={{ textAlign: "center" }}>Press the four pictures in the right order.</p>}
    </div>
  );
};
export default Phone;
