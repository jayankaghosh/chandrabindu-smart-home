"use client";

import { Clock, Face, listNames } from "../Parts";
import { Crowd, EndButtons, Facts, HowTo, JoinCard, Lines, Pic, StartButtons, seats } from "../Front";
import type { TvGame } from "../types";
import { Lens } from "./Lens";
import "./close.css";

const HINTS = ["no hints", "only one hint", "two hints", "all three hints"];

const Details: TvGame["Details"] = ({ onStart, onHow }) => (
  <div className="gg cl red">
    <Pic src="close/front" z={620} style={{ position: "absolute", left: 40, top: 50 }} />
    <div style={{ position: "absolute", left: 706, right: 40, top: 66 }}>
      <h1 style={{ fontSize: 100, lineHeight: 0.95 }}>Too close</h1>
      <p style={{ fontSize: 27, lineHeight: 1.35, margin: "24px 0 0" }}>A tiny piece of something you know very well. Name the whole thing. The longer you wait, the more you see, and the less it&rsquo;s worth.</p>
      <Facts id="close" style={{ margin: "34px 0 40px" }} />
      <StartButtons onStart={onStart} onHow={onHow} />
    </div>
  </div>
);

const How: TvGame["How"] = ({ onStart }) => (
  <HowTo className="cl red" onStart={onStart} foot="Ten pictures. Spelling is forgiven, and wrong guesses cost nothing but dignity." steps={[
    { t: "Look", d: "The TV says what kind of thing it is, then shows a tiny piece of it.", pic: <Pic src="close/front" z={190} /> },
    { t: "Guess", d: "Type it on your phone. Right away is worth 4 points, and whoever is first gets 1 more.", pic: <span className="big" style={{ fontSize: 110 }}>4</span> },
    { t: "Give up", d: "When everyone skips, it zooms out and gives a hint. Then it's worth 3, 2 and 1.", pic: <span className="big" style={{ fontSize: 70 }}>3 2 1</span> },
    { t: "Groan", d: "The whole picture. It was obvious all along, wasn't it?", pic: <Pic src="close/p/0" z={215} /> },
  ]} />
);

const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap }) => {
  const s = seats(people, min, max);
  return (
    <div className="gg cl">
      <div style={{ position: "absolute", left: 56, top: 46, width: 780 }}><h1 style={{ fontSize: 46 }}>{s.full ? "No more appointments" : "The doctor will see you now"}</h1><div role="status" style={{ fontSize: 25, marginTop: 12 }}>{s.note}</div></div>
      <Crowd people={people} onTap={onTap} size={people.length > 7 ? 104 : people.length > 3 ? 126 : 180} room={!s.full} style={{ position: "absolute", left: 60, top: 176, width: s.full ? 1150 : 750 }} />
      {!s.full && <JoinCard qr={qr} size={290} style={{ position: "absolute", right: 56, top: 56, width: 370 }} />}
      <button className="gg-btn go" data-first disabled={!s.ready} onClick={() => onStart()} style={{ position: "absolute", left: 60, bottom: 40 }}>Start Game</button>
    </div>
  );
};

const Play: TvGame["Play"] = ({ room, view: v, who, act, onAgain, onMore, onOther }) => {
  const board = Object.entries(v.scores as Record<string, number>).map(([id, n]) => ({ id, p: who(id), n })).filter((x) => x.p.id).sort((a, b) => b.n - a.n);
  if (v.step === "end") {
    const win = board.filter((b) => b.n === board[0]?.n);
    return (
      <div className="gg cl red">
        <div style={{ position: "absolute", left: 60, top: 70, width: board.length > 6 ? 500 : 560 }}>
          <div className="gg-row">{win.slice(0, 3).map((b) => <Face key={b.id} p={b.p} size={win.length > 2 ? 130 : 210} style={{ boxShadow: "0 0 0 9px #fff" }} />)}</div>
          <h1 style={{ fontSize: 58, marginTop: 34 }}>{!board[0]?.n ? "Nobody wins" : `${listNames(win.map((b) => b.p.name))} ${win.length > 1 ? "win" : "wins"}!`}</h1>
          <p style={{ fontSize: 26, lineHeight: 1.35, margin: "14px 0 0" }}>{board[0]?.n ? "Eyes like a hawk. A very nosy hawk." : "Time for an eye test, everyone."}</p>
        </div>
        <Lines rows={board.map((b) => ({ p: b.p, n: b.n, on: b.n > 0 && b.n === board[0].n }))} size={board.length > 6 ? 50 : 58} style={{ position: "absolute", right: 60, top: 60, width: board.length > 6 ? 640 : 540, gridTemplateColumns: board.length > 6 ? "minmax(0, 1fr) minmax(0, 1fr)" : undefined }} />
        <EndButtons onAgain={onAgain} onMore={onMore} onOther={onOther} style={{ position: "absolute", left: 60, bottom: 44 }} />
      </div>
    );
  }
  const got: { id: string; level: number; points: number }[] = v.got;
  if (v.step === "shown") {
    const [x, y, r] = v.at as number[], first = got[0];
    return (
      <div className="gg cl red">
        <div style={{ position: "absolute", left: 56, top: 46, width: 628, height: 628, border: "12px solid #fff", background: `#14181a url("/games/close/p/${v.photo}.webp") center / cover`, boxShadow: "0 18px 30px #0006" }}>
          <span aria-hidden style={{ position: "absolute", left: `${(x - r) * 100}%`, top: `${(y - r) * 100}%`, width: `${r * 200}%`, height: `${r * 200}%`, borderRadius: "50%", border: "7px solid #fff", boxShadow: "0 0 0 4px #14181a, inset 0 0 0 4px #14181a" }} />
        </div>
        <div style={{ position: "absolute", left: 734, right: 50, top: 46 }}>
          <div style={{ fontSize: 28 }}>It was</div><h1 style={{ fontSize: v.name.length > 13 ? 46 : 60 }}>{v.name}!</h1>
          {first ? <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 18, fontSize: 25, lineHeight: 1.3 }}><Face p={who(first.id)} size={86} style={{ boxShadow: "0 0 0 4px #fff" }} /><span>{who(first.id).name} got it first,<br />with {HINTS[first.level]}</span></div> : <div style={{ fontSize: 25, marginTop: 16 }}>Nobody got it. It was right there.</div>}
          {v.unused && <div style={{ fontSize: 21, lineHeight: 1.3, marginTop: 16 }}>Hint {v.unused.n} was going to be &ldquo;{v.unused.text}&rdquo;</div>}
          <Lines rows={board.slice(0, 6).map((b) => { const g = got.find((x) => x.id === b.id); return { p: b.p, n: b.n, on: b.id === first?.id, sub: g && `+${g.points}` }; })} size={board.length > 4 ? 42 : 46} style={{ marginTop: 18, gridTemplateColumns: board.length > 4 ? "minmax(0, 1fr) minmax(0, 1fr)" : undefined }} />
        </div>
        <button className="gg-btn go" data-first onClick={() => act("next")} style={{ position: "absolute", left: 734, bottom: 40 }}>{v.n < v.of ? "Next picture" : "The scores"}</button>
      </div>
    );
  }
  if (v.step === "cat") return (
    <div className="gg cl red cl-cat">
      <div style={{ fontSize: 28 }}>Picture {v.n} of {v.of}</div><h1 role="status" style={{ fontSize: 96, lineHeight: 1 }}>{v.cat}</h1>
      <button className="gg-btn go" data-first onClick={() => act("next")}>Show the picture</button>
      {/* The piece loads meanwhile, so it is there at once. */}
      <link rel="preload" as="image" href={`/games/close/p/${v.photo}-0.webp`} />
    </div>
  );
  const ids: string[] = v.players;
  return (
    <div className="gg cl">
      <div style={{ position: "absolute", left: 40, top: 40 }}><Lens photo={v.photo} level={v.level} z={640} /></div>
      <div style={{ position: "absolute", left: 726, right: 50, top: 54 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}><span style={{ fontSize: 24 }}>Picture {v.n} of {v.of}</span><span className="big" style={{ fontSize: 46 }}><Clock endsAt={room.endsAt} /></span></div>
        <h1 style={{ fontSize: v.cat.length > 20 ? 34 : 42, lineHeight: 1.1, margin: "6px 0 16px" }}>{v.cat}</h1>
        <div style={{ display: "grid", gap: 10 }}>{[0, 1, 2].map((i) => <div key={i} className={`cl-hint ${i < v.level ? "" : "shut"}`}><b>{i + 1}</b>{v.hints[i] ?? <span aria-label="Not yet">…</span>}</div>)}</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: "8px", marginTop: 18 }}>
          {ids.map((id) => { const ok = got.some((g) => g.id === id), out = v.skipped.includes(id); return <div key={id} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5, minWidth: 0, fontSize: 17 }}><Face p={who(id)} size={58} style={{ boxShadow: `0 0 0 5px ${ok ? "#1f8a4c" : out ? "#14181a66" : "#fff"}`, opacity: out ? 0.6 : 1 }} /><span className="gg-cut" style={{ maxWidth: "100%" }}>{ok ? "Got it!" : out ? "Gives up" : v.said[id] ? `${v.said[id]}` : who(id).name}</span></div>; })}
        </div>
      </div>
      <div style={{ position: "absolute", left: 726, right: 50, bottom: 40, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 24, fontSize: 23 }}><span>Worth {v.points} {v.points === 1 ? "point" : "points"} now{v.bonus > 0 && `, ${v.points + 1} for the first`}</span><button className="gg-btn" data-first onClick={() => act("next")}>{v.level < 3 ? "Zoom out" : "Show it"}</button></div>
    </div>
  );
};

const game: TvGame = { Details, How, Lobby, Play };
export default game;
