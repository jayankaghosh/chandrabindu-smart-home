"use client";

import { Clock, Face, listNames } from "../Parts";
import { Crowd, EndButtons, Facts, HowTo, JoinCard, LevelPick, Lines, seats, StartButtons, useLevel } from "../Front";
import type { TvGame } from "../types";
import { Paper } from "./Paper";
import "./draw.css";

const Rick = ({ w }: { w: number }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <div className="dg-frame"><img src="/games/draw/rick.webp" alt="" width={w} height={w * 0.635} style={{ padding: 14 }} /></div>
);

const Details: TvGame["Details"] = ({ onStart, onHow }) => (
  <div className="gg dg">
    <div className="gn-low dg-floor" />
    <div style={{ position: "absolute", left: 56, top: 44, width: 560 }}><h1 style={{ fontSize: 96, lineHeight: 0.98 }}>Draw and guess</h1><p style={{ fontSize: 27, lineHeight: 1.35, margin: "20px 0 0" }}>Terrible art, proudly hung. One draws on a phone, the rest guess before the paint dries.</p></div>
    <div style={{ position: "absolute", right: 56, top: 44 }}><Rick w={520} /></div>
    <div style={{ position: "absolute", left: 56, right: 56, top: 462, display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 18 }}>
      {[["Pick a word", "Three choices, only you see them"], ["Draw it", "No letters, no numbers, 80 seconds"], ["Guess it", "Type on your phone, the fastest scores most"], ["Swap", "Everyone gets a turn to embarrass themselves"]].map(([t, d]) => <div key={t} className="gg-card" style={{ padding: "16px 18px", fontSize: 20, lineHeight: 1.25 }}><b style={{ fontSize: 24, display: "block", marginBottom: 4 }}>{t}</b>{d}</div>)}
    </div>
    <div style={{ position: "absolute", left: 56, right: 56, bottom: 20, display: "flex", justifyContent: "space-between", alignItems: "center" }}><StartButtons onStart={onStart} onHow={onHow} /><Facts id="draw" /></div>
  </div>
);

const How: TvGame["How"] = ({ onStart }) => (
  <HowTo className="dg" onStart={onStart} foot="First right guess gets 5 points, then 4, 3 and 2. The artist gets 2 for everyone who got it." steps={[
    { t: "Pick", d: "The artist gets three words on their phone and picks one.", pic: <div className="dg-plate" style={{ background: "#ffc933" }}>Pressure cooker</div> },
    { t: "Draw", d: "With a finger, on the phone. It shows up on the TV as you go.", pic: <Rick w={190} /> },
    { t: "Guess", d: "Type as many as you like. Spelling is forgiven.", pic: <div className="dg-plate">A toaster on wheels?</div> },
    { t: "Hush", d: "Got it? The TV won't say the word, so don't you either.", pic: <div className="dg-plate" style={{ background: "#ffc933" }}>Meera got it! Shh</div> },
  ]} />
);

const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap }) => {
  const s = seats(people, min, max), [level, setLevel] = useLevel();
  const z = s.full ? 150 : people.length > 5 ? 100 : 124;
  return (
    <div className="gg dg">
      <div className="gn-low dg-floor" />
      <div style={{ position: "absolute", left: 56, top: 40 }}><h1 style={{ fontSize: 58 }}>{s.full ? "The gallery is full" : "Artists wanted"}</h1><div role="status" style={{ fontSize: 25, marginTop: 10 }}>{s.note}</div></div>
      <Crowd people={people} onTap={onTap} size={z} room={!s.full} style={{ position: "absolute", left: 60, top: 166, width: s.full ? 1160 : 740, gap: s.full ? "22px 110px" : "24px 34px" }}
        card={(p, face) => <><span className="dg-round">{face}</span><span className="dg-plate gg-cut">{p?.name ?? "Free wall"}</span></>} />
      {!s.full && <JoinCard qr={qr} size={280} style={{ position: "absolute", right: 56, top: 56, width: 370 }} />}
      <button className="gg-btn go" data-first disabled={!s.ready} onClick={() => onStart({ level })} style={{ position: "absolute", left: 60, bottom: 16 }}>Start Game</button>
      <LevelPick level={level} onPick={setLevel} say={{ easy: "Everyday things to draw.", hard: "Sayings and ideas, for more points." }} style={{ position: "absolute", left: 340, bottom: 16, display: "flex", alignItems: "center", gap: 18 }} />
    </div>
  );
};

const Play: TvGame["Play"] = ({ room, view: v, who, act, onAgain, onMore, onOther }) => {
  const board = Object.entries(v.scores as Record<string, number>).map(([id, n]) => ({ id, p: who(id), n })).filter((x) => x.p.id).sort((a, b) => b.n - a.n);
  const artist = who(v.drawer);
  if (v.step === "end") {
    const win = board.filter((b) => b.n === board[0]?.n);
    return (
      <div className="gg dg">
        <div className="gn-low dg-floor" />
        <div style={{ position: "absolute", left: 60, top: 60, width: 540 }}>
          <div className="gg-row">{win.slice(0, 3).map((b) => <span key={b.id} className="dg-round" style={{ padding: 14 }}><Face p={b.p} size={win.length > 2 ? 120 : 190} /></span>)}</div>
          <h1 style={{ fontSize: 64, marginTop: 24 }}>{board.length < 2 ? "Everyone else left" : !board[0].n ? "Nobody wins" : `${listNames(win.map((b) => b.p.name))} ${win.length > 1 ? "win" : "wins"}!`}</h1>
          <p style={{ fontSize: 26, lineHeight: 1.35, margin: "14px 0 0" }}>The art was a disaster. The museum has asked for all of it.</p>
        </div>
        <Lines rows={board.map((b, i) => ({ p: b.p, n: b.n, on: !i }))} size={board.length > 6 ? 46 : 58} style={{ position: "absolute", right: 60, top: 56, width: 540 }} />
        <EndButtons onAgain={onAgain} onMore={onMore} onOther={onOther} style={{ position: "absolute", left: 60, bottom: 16 }} />
      </div>
    );
  }
  const shown = v.step === "shown", got: string[] = v.got;
  return (
    <div className="gg dg">
      <div className="gn-low dg-floor" />
      <div className="dg-frame" style={{ position: "absolute", left: 56, top: 34 }}>
        {v.step === "pick" ? (
          <div style={{ width: 600, height: 540, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 24, color: "#2a1420" }}><span className="dg-round"><Face p={artist} size={170} /></span><h2 style={{ fontSize: 44, textAlign: "center" }}>{artist.name} is choosing a word</h2></div>
        ) : <Paper feed={room.feed} width={600} label={`${artist.name}'s drawing`} />}
      </div>
      {v.step !== "pick" && <div className="gg-card" style={{ position: "absolute", left: 176, top: 588, width: 396, padding: "12px 20px 14px", textAlign: "center", minHeight: 74 }}>
        <div style={{ fontSize: 20 }}>{shown && !v.left ? `By ${artist.name}` : `Untitled, by ${artist.name}`}</div>
        {v.word ? <h2 style={{ fontSize: v.word.length > 18 ? 27 : 36 }}>{v.word}</h2> : v.blanks && <div aria-label={`${v.blanks.length} letters`} style={{ font: `700 ${Math.min(30, 410 / v.blanks.length)}px/38px Karla`, letterSpacing: "0.23em", whiteSpace: "pre" }}>{v.blanks}</div>}
      </div>}
      <div style={{ position: "absolute", left: 740, right: 50, top: 50 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14 }}>
          <span style={{ fontSize: 26 }}>{v.step === "pick" ? `Turn ${v.turn} of ${v.turns}` : shown ? (v.left ? "The artist has left" : got.length ? "And the points go to" : "Nobody got it") : "Guess away"}</span>
          {v.step === "draw" && <span className="big" style={{ fontSize: 56 }}><Clock endsAt={room.endsAt} /></span>}
        </div>
        {v.step === "draw" ? (
          <div style={{ display: "grid", gap: 10 }}>
            {!v.guesses.length && <div className="gg-card" style={{ padding: 20, fontSize: 24, lineHeight: 1.35 }}>Type on your phone. As many as you like, wrong ones are free.</div>}
            {v.guesses.map((g: { id: string; text: string | null; at: number }) => (
              <div key={g.id + g.at} style={{ display: "flex", alignItems: "center", gap: 14 }}><Face p={who(g.id)} size={62} style={{ boxShadow: "0 0 0 4px #c99a3c" }} />
                <div className={`gg-line ${g.text === null ? "on" : ""}`} style={{ flex: 1, minWidth: 0, display: "block", padding: "10px 16px" }}><div style={{ fontSize: 25, lineHeight: 1.2, overflowWrap: "anywhere" }}>{g.text ?? `${who(g.id).name} got it!`}</div><div style={{ fontSize: 19 }}>{g.text === null ? `Shh, ${Math.max(2, Math.round(g.at / 1000))} seconds in` : who(g.id).name}</div></div></div>
            ))}
            {got.length > 0 && <div style={{ fontSize: 22, marginTop: 4 }}>{got.length} of {board.length - 1} got it</div>}
          </div>
        ) : (
          <Lines rows={(shown && got.length ? board.filter((b) => v.gained[b.id]).sort((a, b) => v.gained[b.id] - v.gained[a.id]) : board).slice(0, 8).map((b) => ({ p: b.p, n: shown && got.length ? `+${v.gained[b.id]}` : b.n, on: b.id === v.drawer, sub: shown && got.length ? `${b.n} in all` : undefined }))} size={52} />
        )}
      </div>
      <button className="gg-btn" data-first onClick={() => act("next")} style={{ position: "absolute", right: 50, bottom: 16, minHeight: 56 }}>{v.step === "pick" ? "Pick for them" : v.step === "draw" ? "Show the word" : v.next ? `Next: ${who(v.next).name}` : "The scores"}</button>
    </div>
  );
};

const game: TvGame = { Details, How, Lobby, Play };
export default game;
