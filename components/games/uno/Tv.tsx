"use client";

import { MoveDown, MoveUp } from "lucide-react";
import { Clock, Face } from "../Parts";
import { Crowd, EndButtons, Facts, HowTo, JoinCard, Lines, Pic, StartButtons, seats } from "../Front";
import type { TvGame } from "../types";
import { Card, cards, COLOUR, Mark, told, wanted, type Seat, type Taking } from "./Cards";
import "./uno.css";

const Details: TvGame["Details"] = ({ onStart, onHow }) => (
  <div className="gg un">
    <Pic src="uno/front" z={600} style={{ position: "absolute", left: 34, top: 62 }} />
    <div style={{ position: "absolute", left: 690, right: 50, top: 78 }}>
      <h1 style={{ fontSize: 150, lineHeight: 0.9 }}>Uno</h1>
      <div className="gg-card" style={{ padding: "20px 26px", fontSize: 25, lineHeight: 1.45, margin: "28px 0 36px" }}>Match the colour, the number or the sign. Get rid of all your cards first. And when you&rsquo;re down to one, say it before somebody catches you.</div>
      <StartButtons onStart={onStart} onHow={onHow} />
      <Facts id="uno" style={{ marginTop: 42 }} />
    </div>
  </div>
);

const Fan = ({ list, w = 96 }: { list: string[]; w?: number }) => <>{list.map((c, i) => <Card key={c} card={c} w={w} style={{ marginLeft: i ? -26 : 0, transform: `rotate(${(i - (list.length - 1) / 2) * 11}deg)` }} />)}</>;
const How: TvGame["How"] = ({ onStart }) => (
  <HowTo className="un" onStart={onStart} foot="With two players, Reverse works like Skip. A Wild draw four is only for when you hold nothing of the colour. Thirty seconds a turn." steps={[
    { t: "Match it", d: "Play a card of the same colour, number or sign as the one on top.", pic: <Fan list={["r7", "b7"]} w={112} /> },
    { t: "Or draw one", d: "If it fits you can play it at once. If not, the turn moves on.", pic: <Fan list={["back", "g4"]} w={112} /> },
    { t: "Be mean", d: "Skip, Reverse and Draw two hit whoever is next. A Wild picks the colour.", pic: <Fan list={["ys", "rd", "wf"]} /> },
    { t: "Say Uno!", d: "Press it with two cards left, before you play. Get caught without it: draw two.", pic: <Pic src="uno/win" z={196} /> },
  ]} />
);

const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap }) => {
  const s = seats(people, min, max);
  return (
    <div className="gg un">
      <div style={{ position: "absolute", left: 60, top: 44 }}><h1 style={{ fontSize: 56 }}>Who&rsquo;s in for a round?</h1><div role="status" style={{ fontSize: 25, marginTop: 10 }}>{s.note}</div></div>
      <Crowd people={people} onTap={onTap} size={people.length > 8 ? 84 : people.length > 4 ? 100 : 140} room={!s.full} style={{ position: "absolute", left: 66, top: 172, width: 740 }} />
      <button className="gg-btn go" data-first disabled={!s.ready} onClick={() => onStart()} style={{ position: "absolute", left: 60, bottom: 38 }}>Start Game</button>
      <JoinCard qr={qr} size={290} style={{ position: "absolute", right: 56, top: 92, width: 380 }} />
    </div>
  );
};

/** Two arrows round the mat, the way play is going. */
const Way = ({ dir }: { dir: number }) => (
  <svg className="un-way" viewBox="-100 -100 200 200" aria-hidden style={{ transform: dir > 0 ? undefined : "scaleX(-1)" }}>
    {[45, 225].map((a) => <g key={a} transform={`rotate(${a})`} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"><path d="M-22 -92.6A95 95 0 0 1 22 -92.6M12 -100L22 -92.6L14 -84" /></g>)}
  </svg>
);

const Play: TvGame["Play"] = ({ room, view: v, who, onAgain, onMore, onOther }) => {
  const all: Seat[] = v.players, name = (id: string) => who(id).name;
  if (v.step === "end") {
    const win = name(v.winner), rows = [...all].sort((a, b) => b.wins - a.wins || a.n - b.n), many = rows.length > 5;
    return (
      <div className="gg un">
        <Pic src="uno/win" z={many ? 420 : 520} style={{ position: "absolute", left: many ? 24 : 40, top: many ? 130 : 90 }} />
        <div style={{ position: "absolute", left: many ? 470 : 610, right: 50, top: 48 }}>
          <h1 style={{ fontSize: win.length > 11 ? 40 : 72, lineHeight: 1.2, overflowWrap: "anywhere" }}>{win} wins!</h1>
          <p style={{ fontSize: 26, margin: "4px 0 16px" }}>Not a card left. The rest of you, count and weep.</p>
          <Lines size={54} style={{ gridTemplateColumns: many ? "minmax(0, 1fr) minmax(0, 1fr)" : "minmax(0, 1fr)" }} rows={rows.map((p) => ({ p: who(p.id), n: `${p.wins} won`, on: p.id === v.winner, sub: p.n ? `${cards(p.n)} left` : "All gone" }))} />
        </div>
        <EndButtons onAgain={onAgain} onMore={onMore} onOther={onOther} style={{ position: "absolute", left: many ? 470 : 610, bottom: 40, gap: 14 }} />
      </div>
    );
  }
  const t: Taking | null = v.taking, acts = t?.id ?? v.turn, by = name(acts), got = t ? t.of - t.left : 0;
  const [title, after] = v.open ? [`${name(v.open)} didn't say Uno!`, "Catch them, quick. The button is on your phone."] : told(v.last, name);
  const [now, how] = t ? [`${by} draws ${cards(t.of)}`, got ? `${got} of ${t.of}` : "Here they come"]
    : v.step === "colour" ? [`${by} picks a colour`, "The first card is a Wild"]
    : v.step === "drawn" ? [`${by}'s turn`, "The drawn card fits. Play it, or keep it?"]
    : [`${by}'s turn`, `Needs ${wanted(v.top, v.colour)}`];
  const h = Math.min(118, (628 - 9 * (all.length - 1)) / all.length), Down = v.dir > 0 ? MoveDown : MoveUp;
  const row = (id: string) => all.findIndex((p) => p.id === id), then = t ? v.turn : all[(row(v.turn) + v.dir + all.length) % all.length].id;
  const skipped = v.last?.hit && v.last.what !== "catch" ? v.last.hit : null, to = v.drew ? row(v.drew.id) : -1;
  return (
    <div className="gg un">
      <div role="status" className="un-now">
        <Face p={who(acts)} size={82} />
        <span style={{ flex: 1, minWidth: 0 }}><span className="big gg-cut" style={{ display: "block", fontSize: now.length > 22 ? 28 : 36, lineHeight: 1.2 }}>{now}</span><span className="gg-cut" style={{ display: "block", fontSize: 24 }}>{how}</span></span>
        {!t && <span className="big" style={{ fontSize: 30 }}><Clock endsAt={room.endsAt} /></span>}
      </div>
      <Way dir={v.dir} />
      <div className={`un-mat ${v.colour ? `un-${v.colour}` : "un-w"}`}>
        <Card card="back" w={106} style={{ position: "absolute", left: 42, top: 101, transform: "rotate(-9deg)" }} />
        <Card key={v.laid} card={v.top} w={164} className="un-drop" style={{ position: "absolute", left: 149, top: 58 }} />
        {v.colour && <span className="un-pill" style={{ position: "absolute", left: "50%", bottom: 10, transform: "translateX(-50%)", fontSize: 26 }}><Mark c={v.colour} z={30} className="un-mark" />{COLOUR[v.colour]}</span>}
      </div>
      <div role="status" style={{ position: "absolute", left: 40, width: 600, top: 586, textAlign: "center" }}>
        <h2 style={{ fontSize: title.length > 34 ? 27 : 33 }}>{title}</h2><div style={{ fontSize: after.length > 42 ? 21 : 24, marginTop: 2 }}>{after}</div>
        {v.before && <div className="gg-cut" style={{ fontSize: 20, marginTop: 6, opacity: 0.75 }}>Before that: {told(v.before, name)[0]}</div>}
      </div>
      <div style={{ position: "absolute", left: 684, top: 16, display: "flex", alignItems: "center", gap: 8, fontSize: 21 }}><Down size={24} strokeWidth={3} aria-hidden />Play goes {v.dir > 0 ? "down" : "up"} the list</div>
      <div style={{ position: "absolute", left: 684, right: 46, top: 58, display: "grid", gap: 9 }}>
        {all.map((p) => {
          const tag = p.id === t?.id ? `+${t.of}` : p.id === acts ? null : p.id === then ? "Next" : p.id === skipped ? "Skipped" : null;
          return (
            <div key={p.id} className={`un-row ${p.id === acts ? "on" : ""}`} style={{ height: h }}>
              <Face p={who(p.id)} size={Math.min(90, h - 12)} />
              <span className="big gg-cut" style={{ flex: 1, minWidth: 0, fontSize: h > 70 ? 30 : 25, lineHeight: 1.25 }}>{name(p.id)}</span>
              {p.uno && <span className="un-uno">Uno!</span>}
              {tag && <span className={`un-tag ${tag[0] === "+" ? "hot" : ""}`}>{tag}</span>}
              <span className="un-n" aria-label={cards(p.n)} style={{ width: h > 70 ? 46 : 38, height: Math.min(62, h - 12), fontSize: h > 70 ? 28 : 23 }}>{p.n}</span>
            </div>
          );
        })}
      </div>
      {/* Every drawn card flies from the pile to whoever drew it. */}
      {to >= 0 && <Card key={`d${v.drew.n}`} card="back" w={90} className="un-fly" style={{ position: "absolute", left: 1148, top: 58 + to * (h + 9) + h / 2 - 63, "--x": "-940px", "--y": `${Math.round(285 - to * (h + 9) - h / 2)}px` } as React.CSSProperties} />}
    </div>
  );
};

const game: TvGame = { Details, How, Lobby, Play };
export default game;
