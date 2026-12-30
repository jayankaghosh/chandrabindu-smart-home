"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Minus, Plus } from "lucide-react";
import type { Manual, Page } from "@/lib/games/bombManual";
import { Clock, Face, listNames } from "../Parts";
import { buzz, Pic } from "../Front";
import type { PhoneGame } from "../types";
import "./bomb.css";

const PAINT: Record<string, string> = { red: "#dc3545", blue: "#2f7fe0", yellow: "#f5c518", white: "#f2f2f2", black: "#17191a", green: "#36b44a" };
const NAME: Record<Page, string> = { wires: "Wires", pictures: "Pictures", lamp: "Lamp", maze: "Maze", button: "Button", words: "Words", colours: "Colours" };
const ASK: Partial<Record<Page, string>> = {
  pictures: "Press the four pictures in the right order.", maze: "Say where you are and where the flag is. The walls are there, you just can't see them.",
  button: "Say its colour and its word. Then press at the right second.", words: "Say the word on the TV, and the ones here. Spelling helps.", colours: "Say the lights from the left, then press what the experts say.",
};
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

const Dot = ({ c }: { c: string }) => <i className="bbp-dot" aria-hidden style={{ "--w": PAINT[c] } as React.CSSProperties} />;
const TWIST = { add: "add one", less: "take one away", other: "read the other column" };

/** The manual of this bomb. The hub made it up, and sends an expert only their own pages. */
function Sheet({ page, m }: { page: Page; m: Partial<Manual> }) {
  if (page === "wires") {
    return <div className="bbp-sheet"><h2 style={{ fontSize: 22 }}>Ask: how many wires?</h2>{Object.entries(m.wires!).map(([n, rules]) => <div key={n}><b>{["Three", "Four", "Five"][Number(n) - 3]} wires.</b>{rules.length > 2 && " The first line that fits counts."}{rules.map((r, i) => <div key={i} style={{ marginTop: 5 }}>{r.say[0]} <b>{r.say[1]}</b></div>)}</div>)}</div>;
  }
  if (page === "pictures") {
    return <div className="bbp-sheet"><h2 style={{ fontSize: 22 }}>Ask: which four pictures?</h2><div>Find the one column that has all four. Press them in its order, <b>top to bottom</b>.<div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 5, marginTop: 10 }}>{m.pictures!.map((c, i) => <div key={i} style={{ background: "#f4ead0", borderRadius: 8, padding: "3px 0", display: "flex", flexDirection: "column", alignItems: "center" }}>{c.map((p) => <Pic key={p} src={`bomb/${p}`} z={50} />)}</div>)}</div></div></div>;
  }
  if (page === "lamp") {
    return (
      <div className="bbp-sheet"><h2 style={{ fontSize: 22 }}>Ask: what is the lamp doing?</h2>
        <div>Set the dial to this number:<table><thead><tr><th scope="col">Lamp</th><th scope="col">Steady</th><th scope="col">Blinking</th></tr></thead><tbody>{Object.entries(m.lamp!.dial).map(([l, n]) => <tr key={l}><th scope="row"><Dot c={l} /> {l}</th><td>{n[0]}</td><td>{n[1]}</td></tr>)}</tbody></table></div>
        <div><b>Then ask for the word under it.</b>{Object.entries(m.lamp!.twist).map(([w, t]) => <div key={w} style={{ marginTop: 4 }}><span className="bb-mono">{w}</span>: {TWIST[t]}.</div>)}<div style={{ marginTop: 4 }}>Any other word changes nothing.</div></div></div>
    );
  }
  if (page === "maze") {
    const { size: n, open } = m.maze!, c = 240 / n;
    return (
      <div className="bbp-sheet"><h2 style={{ fontSize: 22 }}>Ask: where are you, and where is the flag?</h2><div>Only you can see the walls. Guide them, square by square. A wall is a mistake.
        <svg viewBox="0 0 280 280" role="img" aria-label="The maze" style={{ width: "100%", maxWidth: 330, display: "block", margin: "8px auto 0" }}>
          {Array.from({ length: n }, (_, i) => <g key={i} fontSize="20" fontWeight="700" fill="#14315a" textAnchor="middle"><text x={34 + i * c + c / 2} y="22">{"ABCDE"[i]}</text><text x="14" y={34 + i * c + c / 2 + 7}>{i + 1}</text></g>)}
          {open.map((o, i) => { const x = 34 + (i % n) * c, y = 34 + Math.floor(i / n) * c; return <g key={i} stroke="#14315a" strokeWidth="6" strokeLinecap="round"><circle cx={x + c / 2} cy={y + c / 2} r="3" stroke="none" fill="#1f5fa8" />{!(o & 1) && <path d={`M${x} ${y}h${c}`} />}{!(o & 8) && <path d={`M${x} ${y}v${c}`} />}{!(o & 2) && <path d={`M${x + c} ${y}v${c}`} />}{!(o & 4) && <path d={`M${x} ${y + c}h${c}`} />}</g>; })}
        </svg></div></div>
    );
  }
  if (page === "button") {
    return <div className="bbp-sheet"><h2 style={{ fontSize: 22 }}>Ask: what colour is it, and what does it say?</h2><div>Press it when the <b>last number of the clock</b> is this:<table><thead><tr><th scope="col">Button</th>{m.button!.says.map((w) => <th key={w} scope="col" className="bb-mono">{w}</th>)}</tr></thead><tbody>{Object.entries(m.button!.digit).map(([p, n]) => <tr key={p}><th scope="row"><Dot c={p} /> {p}</th><td>{n[0]}</td><td>{n[1]}</td></tr>)}</tbody></table></div></div>;
  }
  if (page === "words") {
    return <div className="bbp-sheet"><h2 style={{ fontSize: 22 }}>Ask: which word is on the bomb?</h2><div>Careful, they sound alike. Find it on the left, then read its line aloud. <b>The first word they have on their phone</b> is the one to press.</div>{Object.entries(m.words!).map(([w, line]) => <div key={w} style={{ display: "flex", gap: 12, alignItems: "baseline" }}><b className="bb-mono" style={{ width: 86, flex: "none" }}>{w}</b><span className="bb-mono" style={{ fontSize: 17 }}>{line.join(" · ")}</span></div>)}</div>;
  }
  return (
    <div className="bbp-sheet"><h2 style={{ fontSize: 22 }}>Ask: which colours, from the left?</h2><div>Each one stands for another. It <b>changes with every mistake</b>, on any puzzle, and then they start again from the left.<table><thead><tr><th scope="col">They see</th><th scope="col">No mistakes</th><th scope="col">One</th><th scope="col">Two</th></tr></thead><tbody>{Object.keys(m.colours![0]).map((c) => <tr key={c}><th scope="row"><Dot c={c} /> {c}</th>{m.colours!.map((line, i) => { const to = line[c as keyof typeof line]; return <td key={i} style={{ fontSize: 18 }}><Dot c={to} /> {to}</td>; })}</tr>)}</tbody></table></div></div>
  );
}

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const pages: Page[] = v.pages;
  const [tab, setTab] = useState<Page>(() => pages.find((p) => !v.solved.includes(p)) ?? pages[0]);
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
        <Sheet page={at} m={v.manual} />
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
        {at === "wires" && v.wires.map((c: string, i: number) => <button key={i} className={`bbp-wire ${v.cut.includes(i) ? "cut" : ""} ${v.wires.length > 4 ? "thin" : ""}`} aria-pressed={wire === i && !v.cut.includes(i)} disabled={solved || v.cut.includes(i)} onClick={() => setWire(i)} style={{ "--w": PAINT[c] } as React.CSSProperties}><i aria-hidden /><span style={{ width: 66, textAlign: "left" }}>{c}</span></button>)}
        {at === "pictures" && <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, maxWidth: 320, margin: "0 auto" }}>{v.pictures.map((p: string) => <button key={p} aria-label={p} className={`bbp-pic ${v.pressed.includes(p) ? "on" : ""}`} disabled={solved || v.pressed.includes(p)} onClick={() => { buzz(30); act("pictures", p); }}><Pic src={`bomb/${p}`} z={110} /></button>)}</div>}
        {at === "lamp" && <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "26px 8px" }}><button className="gg-act soft" aria-label="Lower" style={{ width: 74 }} disabled={solved || dial < 2} onClick={() => setDial(dial - 1)}><Minus size={34} style={{ margin: "0 auto" }} /></button><span className="bb-mono" aria-live="polite" style={{ fontSize: 110, lineHeight: 1 }}>{dial}</span><button className="gg-act soft" aria-label="Higher" style={{ width: 74 }} disabled={solved || dial > 5} onClick={() => setDial(dial + 1)}><Plus size={34} style={{ margin: "0 auto" }} /></button></div>}
        {at === "maze" && <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, maxWidth: 320, margin: "0 auto" }}>{([["up", ArrowUp, 2, 1], ["left", ArrowLeft, 1, 2], ["down", ArrowDown, 2, 2], ["right", ArrowRight, 3, 2]] as const).map(([way, Icon, x, y]) => <button key={way} className="gg-act soft" aria-label={way} disabled={solved} onClick={() => { buzz(20); act("maze", way); }} style={{ gridColumn: x, gridRow: y, minHeight: 84 }}><Icon size={40} strokeWidth={3} style={{ margin: "0 auto" }} /></button>)}</div>}
        {at === "button" && <button className="gg-act" disabled={solved} onPointerDown={() => { buzz(60); act("button"); }} onClick={(e) => { if (!e.detail) act("button"); }} style={{ display: "block", width: 210, height: 210, margin: "10px auto", borderRadius: "50%", boxShadow: "inset 0 -12px 0 #0004, 0 0 0 12px #c9cbd6" }}>Press</button>}
        {at === "words" && <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>{v.words.map((w: string) => <button key={w} className="bbp-word" disabled={solved} onClick={() => { buzz(30); act("words", w); }}>{w}</button>)}</div>}
        {at === "colours" && <><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>{["red", "blue", "yellow", "green"].map((c) => <button key={c} className="bbp-paint" disabled={solved} onClick={() => { buzz(30); act("colours", c); }} style={{ "--w": PAINT[c], color: c === "yellow" ? "#191b16" : "#fff" } as React.CSSProperties}>{c}</button>)}</div><p role="status" style={{ textAlign: "center", marginTop: 12 }}>{v.lit} of {v.lights} done</p></>}
      </div>
      <div style={{ flex: 1, minHeight: 14 }} />
      {solved ? <p style={{ textAlign: "center", fontSize: 22 }}>Solved. On to the next.</p>
        : at === "wires" ? <Hold key={v.cut.length} disabled={wire === null || v.cut.includes(wire)} onDone={() => act("wires", wire)}>{wire === null || v.cut.includes(wire) ? "Choose a wire" : `Hold to cut ${v.wires[wire]}`}</Hold>
        : at === "lamp" ? <Hold onDone={() => act("lamp", dial)}>Hold to set it to {dial}</Hold> : <p style={{ textAlign: "center" }}>{ASK[at]}</p>}
    </div>
  );
};
export default Phone;
