"use client";

import { useState } from "react";
import { Clock, Face } from "../Parts";
import { Crowd, Facts, HowTo, JoinCard, LevelPick, Pic, seats, StartButtons, useLevel } from "../Front";
import type { Person, TvGame } from "../types";
import { Chips, num, Tube, type Try } from "./Bits";
import "./mind.css";

const RANGES = [100, 1_000, 10_000];

const Details: TvGame["Details"] = ({ onStart, onHow }) => (
  <div className="gg mr">
    <Pic src="mind/front" z={560} style={{ position: "absolute", left: 50, top: 88 }} />
    <div style={{ position: "absolute", left: 670, right: 50, top: 70 }}>
      <h1 style={{ fontSize: 100, lineHeight: 0.95 }}>Mind<br />range</h1>
      <div className="gg-line" style={{ display: "block", padding: "20px 26px", fontSize: 25, lineHeight: 1.45, margin: "30px 0 34px" }}>Hide a number. Take turns guessing the other one&rsquo;s. All you&rsquo;re told is higher or lower. Whoever finds it first wins.</div>
      <StartButtons onStart={onStart} onHow={onHow} />
      <Facts id="mind" style={{ marginTop: 40 }} />
    </div>
  </div>
);

const How: TvGame["How"] = ({ onStart }) => (
  <HowTo className="mr dark" onStart={onStart} foot="A guess that's already ruled out doesn't count, so you can't waste a turn. Who starts swaps every round." steps={[
    { t: "Hide a number", d: "Pick it on your phone. Nobody else can see it, not even the TV.", pic: <Pic src="mind/secret" z={168} /> },
    { t: "Take a guess", d: "One guess each, in turn, at the number the other one is hiding.", pic: <Pic src="mind/front" z={178} /> },
    { t: "Higher or lower", d: "The TV says which way to go, and shuts off what it can't be.", pic: <><Pic src="mind/up" z={128} /><Pic src="mind/down" z={128} /></> },
    { t: "Find it first", d: "The first right guess wins the round, there and then.", pic: <Pic src="mind/win" z={178} /> },
  ]} />
);

const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap }) => {
  const [range, setRange] = useState(100), [level, setLevel] = useLevel();
  const s = seats(people, min, max);
  return (
    <div className="gg mr dark">
      <div style={{ position: "absolute", left: 60, top: 48 }}><h1 style={{ fontSize: 56 }}>Who reads minds?</h1><div role="status" style={{ fontSize: 25, marginTop: 12 }}>{s.note}</div></div>
      <Crowd people={people} onTap={onTap} size={people.length > 8 ? 76 : people.length > 4 ? 96 : 140} room={!s.full} style={{ position: "absolute", left: 66, top: 186, width: 720 }} />
      <div style={{ position: "absolute", left: 60, top: 480, fontSize: 24 }}>Hide a number from 1 to
        <div className="gg-row" style={{ marginTop: 12, gap: 14 }}>{RANGES.map((r) => <button key={r} className="gg-btn pick" aria-pressed={range === r} onClick={() => setRange(r)}>{num(r)}</button>)}</div>
      </div>
      <LevelPick level={level} onPick={setLevel} say={{ easy: "Every answer is true.", hard: "Each of you may lie once." }} style={{ position: "absolute", left: 500, top: 516, fontSize: 24 }} />
      <button className="gg-btn go" data-first disabled={!s.ready} onClick={() => onStart({ range, level })} style={{ position: "absolute", left: 60, bottom: 38 }}>Start Game</button>
      <JoinCard qr={qr} size={290} style={{ position: "absolute", right: 56, top: 92, width: 380 }} />
    </div>
  );
};

interface Hunter { id: string; odd: boolean; ready: boolean; from: number; to: number; tries: number; last: Try[] }

const Name = ({ p, children }: { p: Person; children: React.ReactNode }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 16 }}><Face p={p} size={84} style={{ boxShadow: "0 0 0 5px #fff" }} /><div style={{ minWidth: 0 }}><h2 className="gg-cut" style={{ fontSize: 32, lineHeight: 1.25, marginBottom: 4 }}>{p.name}</h2>{children}</div></div>
);

const Play: TvGame["Play"] = ({ room, view: v, who, onAgain, onMore, onOther }) => {
  const [a, b]: Hunter[] = v.players, rounds = v.wins as Record<string, number>;
  const score = a && b && (rounds[a.id] || rounds[b.id]) ? `${rounds[a.id] ?? 0} : ${rounds[b.id] ?? 0}` : null;

  if (v.step === "end") {
    const win = who(v.winner), tries = v.players.find((p: Hunter) => p.id === v.winner)?.tries ?? 0;
    return (
      <div className="gg mr dark">
        <Pic src="mind/win" z={500} style={{ position: "absolute", left: 40, top: 100 }} />
        <div style={{ position: "absolute", left: 580, right: 50, top: 92 }}>
          <h1 className="gg-cut" style={{ fontSize: win.name.length > 13 ? 40 : win.name.length > 9 ? 48 : 68, lineHeight: 1.2 }}>{win.name} wins!</h1>
          <p style={{ fontSize: 27, margin: "10px 0 28px" }}>{tries === 1 ? "On the very first guess. Suspicious." : `Found it in ${tries} guesses.`}{v.told.map((l: { by: string; n: number }) => ` ${who(l.by).name} lied about ${num(l.n)}.`)}</p>
          <div className="gg-row">
            {[a, b].map((x) => x && (
              <div key={x.id} className="gg-card" style={{ flex: 1, minWidth: 0, padding: "20px 22px", textAlign: "center" }}>
                <Face p={who(x.id)} size={76} style={{ boxShadow: `0 0 0 5px ${x.id === v.winner ? "#7fc400" : "#c9b3f5"}` }} />
                <div className="gg-cut" style={{ fontSize: 23, marginTop: 12 }}>{who(x.id).name} hid</div>
                <div className="big mr-pop" style={{ fontSize: 66, color: "#d6006f" }}>{num(v.numbers[x.id])}</div>
                <div style={{ fontSize: 22, marginTop: 6 }}>{rounds[x.id] ?? 0} {rounds[x.id] === 1 ? "round" : "rounds"} won</div>
              </div>
            ))}
          </div>
          <div className="gg-row mr-end"><button className="gg-btn go" data-first onClick={onAgain}>Play again</button><button className="gg-btn" onClick={onMore}>Change range</button><button className="gg-btn" onClick={onOther}>Another game</button></div>
        </div>
      </div>
    );
  }

  if (v.step === "pick") {
    return (
      <div className="gg mr dark" style={{ textAlign: "center" }}>
        <h1 style={{ fontSize: 66, marginTop: 58 }}>Hide a number</h1>
        <p style={{ fontSize: 28, margin: "14px 0 0" }}>Anything from 1 to {num(v.range)}, on your phone. No peeking at theirs.</p>
        <div style={{ display: "flex", justifyContent: "center", gap: 60, marginTop: 46 }}>
          {[a, b].map((x) => (
            <div key={x.id} className={`mr-side ${x.ready ? "on" : ""}`} style={{ position: "relative", top: 0, height: 378, padding: "36px 24px" }}>
              {x.ready ? <Pic src="mind/secret" z={170} style={{ display: "block", margin: "0 auto" }} /> : <Face p={who(x.id)} size={170} style={{ boxShadow: "0 0 0 7px #fff" }} />}
              <h2 className="gg-cut" style={{ fontSize: 36, lineHeight: 1.25, margin: "24px 0 12px" }}>{who(x.id).name}</h2>
              <span className="mr-tag" role="status" style={{ fontSize: 23 }}>{x.ready ? "Locked in" : "Thinking of one"}</span>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 24, marginTop: 34 }}><Clock endsAt={room.endsAt} /></div>
      </div>
    );
  }

  const said = v.said, turn = who(v.turn), side = (x: Hunter, them: Hunter, left: boolean) => (
    <div className={`mr-side ${v.turn === x.id ? "on" : ""}`} style={left ? { left: 36 } : { right: 36 }}>
      <Name p={who(x.id)}><span className="mr-tag">{v.turn === x.id ? <>Guessing <Clock endsAt={room.endsAt} /></> : "Waiting"}</span></Name>
      <div className="gg-cut" style={{ fontSize: 22, margin: "20px 0 14px" }}>{x.odd ? "Those can't all be true!" : <>{who(them.id).name}&rsquo;s number</>}</div>
      <div style={{ display: "flex", gap: 22 }}>
        <Tube from={x.from} to={x.to} range={v.range} w={96} h={424} />
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div className="big" style={{ fontSize: 58 }}>{num(x.to)}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignContent: "center", overflow: "hidden", maxHeight: 210 }}><Chips list={x.last} most={v.range > 1000 ? 5 : 8} /></div>
          <div className="big" style={{ fontSize: 58 }}>{num(x.from)}</div>
        </div>
      </div>
    </div>
  );
  return (
    <div className="gg mr dim">
      {side(a, b, true)}
      {side(b, a, false)}
      <div style={{ position: "absolute", left: 446, right: 446, top: 44, bottom: 36, textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center" }}>
        <span className="mr-tag" style={{ fontSize: 23, background: "#2f0a63" }}>1 to {num(v.range)}{score && <>&ensp;&bull;&ensp;Rounds {score}</>}</span>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: "100%" }} role="status">
          {v.slept ? <><Pic src="mind/front" z={290} /><h1 style={{ fontSize: 44, marginTop: 18 }}>Too slow!</h1><p style={{ fontSize: 25, margin: "8px 0 0" }}>{who(v.slept).name} missed a turn</p></>
            : said ? (
              <div key={v.count}>
                <p style={{ fontSize: 26, margin: 0 }}>{who(said.by).name} said</p>
                <div className="big shout" style={{ fontSize: 84 }}>{num(said.n)}</div>
                <div className={`mr-${said.say}`}><Pic src={said.say === "higher" ? "mind/up" : "mind/down"} z={250} style={{ margin: "14px 0 8px" }} /></div>
                <div className={`big shout mr-pop ${said.say}`} style={{ fontSize: 76 }}>{said.say === "higher" ? "Higher!" : "Lower!"}</div>
              </div>
            ) : <><Pic src="mind/front" z={340} /><h1 style={{ fontSize: 44, marginTop: 20 }}>Minds open</h1></>}
        </div>
        <div className="gg-card" style={{ width: "100%", padding: "14px 16px" }}><div className="big gg-cut" style={{ fontSize: turn.name.length > 10 ? 24 : 30, lineHeight: 1.25 }}>{turn.name}&rsquo;s turn</div></div>
      </div>
    </div>
  );
};

const game: TvGame = { Details, How, Lobby, Play };
export default game;
