"use client";

import { useEffect, useState } from "react";
import { Clock, Face, listNames, QrCode, typed } from "../Parts";
import { Crowd, EndButtons, Facts, HowTo, JoinCard, LevelPick, Lines, Pic, StartButtons, seats, useLevel } from "../Front";
import type { TvGame } from "../types";
import type { Hit } from "@/lib/games/six";
import { Board, runs } from "./Bits";
import { Ground } from "./Ground";
import "./six.css";

const Details: TvGame["Details"] = ({ onStart, onHow }) => (
  <div className="gg sx side">
    <Pic src="six/hitting" z={600} style={{ position: "absolute", left: 40, top: 60 }} />
    <div style={{ position: "absolute", left: 700, right: 50, top: 48 }}>
      <h1 style={{ fontSize: 96 }}>Six<br />hitter</h1>
      <p style={{ fontSize: 26, lineHeight: 1.4, margin: "14px 0 20px" }}>Twelve overs, ten wickets, one press a ball. Everyone on the sofa is suddenly a batting coach.</p>
      <div className="gg-line" style={{ display: "block", padding: "16px 24px", fontSize: 23, lineHeight: 1.5, marginBottom: 28 }}>Watch the ball on the TV.<br />Press left, straight or right, to suit where it is.<br />Time it well, and it goes over the rope.</div>
      <StartButtons onStart={onStart} onHow={onHow} />
      <Facts id="six" style={{ marginTop: 34 }} />
    </div>
  </div>
);

const How: TvGame["How"] = ({ onStart }) => (
  <HowTo className="sx dark" onStart={onStart} foot="Highest score wins. Take the phone when it is your over." steps={[
    { t: "Watch the ball", d: "Fast, slow, bouncing, turning. Its shadow tells you where it is.", pic: <Pic src="six/ball" z={130} /> },
    { t: "Pick the side", d: "Ball on the left, press left. Down the middle, straight. On the right, right.", pic: <Pic src="six/hitting" z={200} /> },
    { t: "Time it", d: "Press just before it gets to you: the bat needs a moment to come through.", pic: <img src="/games/six/bat.webp" alt="" width={30} height={202} /> },
    { t: "Mind the stumps", d: "Miss a straight one and you're out. Mistime it on the wrong side and you're caught.", pic: <img src="/games/six/post.webp" alt="" width={24} height={176} /> },
  ]} />
);

const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap }) => {
  const [innings, setInnings] = useState(true), [level, setLevel] = useLevel();
  const s = seats(people, min, max), z = people.length > 21 ? 56 : people.length > 10 ? 68 : people.length > 5 ? 84 : 104;
  return (
    <div className="gg sx dark">
      <div style={{ position: "absolute", left: 56, top: 40 }}><h1 style={{ fontSize: 58 }}>Who is batting?</h1><div role="status" style={{ fontSize: 25, marginTop: 6 }}>{s.n ? `${s.n} ${s.n === 1 ? "is" : "are"} in. ` : ""}One is enough, and there is no limit.</div></div>
      <Crowd people={people} onTap={onTap} size={z} room={people.length < 28} style={{ position: "absolute", left: 62, top: 160, width: 740, gap: z < 80 ? "12px 14px" : undefined }} />
      <LevelPick level={level} onPick={setLevel} say={{ easy: "Slower balls, and no catches.", hard: "Quick balls, for the record." }} style={{ position: "absolute", left: 60, top: 484 }} />
      <div className="gg-row" style={{ position: "absolute", left: 400, top: 484, gap: 12 }}>
        {[true, false].map((long) => <button key={String(long)} className="gg-btn pick" aria-pressed={innings === long} onClick={() => setInnings(long)} style={{ minHeight: 54, padding: "0 20px" }}>{long ? "12 overs, together" : "One over each"}</button>)}
      </div>
      <button className="gg-btn go" data-first disabled={!s.ready} onClick={() => onStart({ innings, level })} style={{ position: "absolute", left: 60, bottom: 38 }}>Start Game</button>
      <JoinCard qr={qr} size={290} foot="Join late if you like" style={{ position: "absolute", right: 56, top: 92, width: 380 }} />
    </div>
  );
};

const Play: TvGame["Play"] = ({ room, view: v, qr, who, act, onAgain, onMore, onOther }) => {
  // What a ball made is told once it has been seen to happen, not before.
  const h: Hit | null = v.hit, wait = !h ? 0 : h.out === "bowled" ? 700 : h.out ? 1500 : 1000, [told, tell] = useState(0);
  useEffect(() => { if (!h) return; const t = setTimeout(() => tell(h.at), Math.max(0, h.at - (Date.now() - room.skew)) + wait); return () => clearTimeout(t); }, [h?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  const list: string[] = v.ranked, lead = list[0], queue: string[] = v.queue;
  if (v.step === "end") {
    const shown = list.filter((id) => who(id).id).slice(0, 7), win = shown[0], same = shown.filter((id) => v.best[id] === v.best[win] && (v.tie?.[id] ?? 0) === (v.tie?.[win] ?? 0));
    const names = listNames(same.map((id) => who(id).name)), solo = list.length === 1, all = v.innings, best = all ? v.team.runs : v.best[win] ?? 0;
    return (
      <div className="gg sx dark">
        <div style={{ position: "absolute", left: 56, top: 44, width: 600 }}>
          <Lines size={56} rows={shown.map((id, i) => ({ p: who(id), n: v.best[id], on: i === 0 && !solo, sub: v.tie && id in v.tie ? `${runs(v.tie[id])} in the super over` : undefined }))} />
          {list.length > 7 && <p style={{ fontSize: 22 }}>{list.length - 7} more played.</p>}
        </div>
        <div style={{ position: "absolute", left: 720, right: 50, top: 48 }}>
          <h1 style={{ fontSize: names.length > 9 ? 48 : 62 }}>{!best ? "Nobody troubled the scorer" : all ? `${best} for ${v.team.outs}` : solo ? runs(best) : `${names} ${same.length > 1 ? "win" : "wins"}!`}</h1>
          <p style={{ fontSize: 25, lineHeight: 1.35, margin: "8px 0 24px" }}>{!best ? "The bowlers would like to thank you all." : v.broke ? "And that's a new house record." : all && !solo ? `Most of them from ${names}.` : solo ? (v.record ? `The house record is ${v.record.score}.` : "Not bad for a sofa.") : `${runs(best)}, and already asking for a trophy.`}</p>
          {v.record && <div className="gg-line" style={{ padding: "14px 22px", gap: 20 }}><span className="big" style={{ fontSize: 54 }}>{v.record.score}</span><span style={{ fontSize: 22, lineHeight: 1.35 }}>House record<br />{v.record.name}, {new Date(v.record.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span></div>}
          <EndButtons onAgain={onAgain} onMore={onMore} onOther={onOther} style={{ marginTop: 32, flexDirection: "column", alignItems: "flex-start", gap: 24 }} />
        </div>
      </div>
    );
  }
  const up = queue[0] ? who(queue[0]) : null, team = v.team;
  const board = (outs: number, total: number, balls: number, big = false) => <Board big={big} cells={[["Overs", `${Math.floor(balls / 6)}.${balls % 6}`], ["Wickets", outs], ["Total", total]]} />;
  if (v.step === "next") {
    const e = v.ended, same = e && up && e.id === up.id, fresh = !team.balls;
    const say = v.tie ? "A super over: three balls each" : e ? `${who(e.id).name} made ${runs(e.runs)}${e.sixes ? `, with ${e.sixes} ${e.sixes === 1 ? "six" : "sixes"}` : ""}` : fresh ? "Ready?" : "New batter";
    const need = v.innings ? (v.record ? `House record: ${v.record.score}` : `${12 - Math.floor(team.balls / 6)} overs to go`) : up && lead && lead !== up.id ? `${v.best[lead] + 1} to take the lead` : "Sets the first score";
    return (
      <div className="gg sx">
        <Ground ball={null} hit={null} moving={false} skew={room.skew} />
        <div className="sx-over">
          {v.innings ? board(team.outs, team.runs, team.balls, true) : e ? <Board big cells={[["Wickets", e.out ? "All out" : "Not out"], ["Total", e.runs]]} /> : null}
          <h1 role="status" style={{ fontSize: 46, marginTop: 20 }}>{say}</h1>
          {up && <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 20 }}>
            <Face p={up} size={84} style={{ boxShadow: "0 0 0 5px #fff" }} />
            <div style={{ flex: 1, minWidth: 0 }}><h2 className="gg-cut" style={{ fontSize: 38 }}>{same ? `${up.name}, again` : up.name}</h2><div style={{ fontSize: 24 }}>{need}</div></div>
            <div style={{ fontSize: 24, textAlign: "right" }}>Next over in<br /><Clock endsAt={room.endsAt} /></div>
          </div>}
          <p style={{ fontSize: 24, lineHeight: 1.3, margin: "18px 0 0" }}>Bowling: <b>{v.bowler.name}</b>. {v.bowler.say}</p>
          {up && <div className="gg-row" style={{ marginTop: 22, gap: 22 }}><button className="gg-btn go" data-first onClick={() => act("go")}>Go</button>{v.left > 1 && <button className="gg-btn" onClick={() => act("skip")}>Skip {up.name}</button>}</div>}
        </div>
      </div>
    );
  }
  const n = v.now, me = who(n.id), rival = list.find((id) => id !== n.id), beat = rival ? v.best[rival] - n.runs + 1 : 0;
  const open = !!h && told === h.at, runsNow = h && !open ? h.runs : 0, outNow = h?.out && !open ? 1 : 0, ballNow = h && !open ? 1 : 0;
  return (
    <div className="gg sx">
      <Ground ball={v.ball} hit={h} moving={!room.paused} skew={room.skew} />
      <div className="sx-top">
        {v.innings ? board(team.outs - outNow, team.runs - runsNow, team.balls - ballNow) : board(n.outs - outNow, n.runs - runsNow, n.bowled - ballNow)}
        {h && open && <div key={v.ball.n} className={`sx-got ${h.out ? "w" : h.runs >= 4 ? "big" : ""}`} role="status">{h.out ? "OUT" : h.runs}</div>}
      </div>
      <div className="sx-who"><Face p={me} size={60} style={{ boxShadow: "0 0 0 3px #fff" }} /><div style={{ minWidth: 0 }}><h2 className="gg-cut" style={{ fontSize: 30, maxWidth: 230 }}>{me.name}</h2><div style={{ fontSize: 24 }}>{v.innings ? `${runs(n.runs - runsNow)} this over` : v.tie ? "Super over" : !rival ? (v.record ? `House record: ${v.record.score}` : "On strike") : beat + runsNow > 0 ? `${beat + runsNow} to beat ${who(rival).name}` : "In the lead!"}</div></div></div>
      {qr && <div className="sx-who" style={{ left: "auto", right: 24 }}><div style={{ background: "#fff", padding: 4 }}><QrCode qr={qr} size={84} /></div><div style={{ whiteSpace: "nowrap", fontSize: 20, lineHeight: 1.3 }}>Still room.<br />{typed(qr)}<br /><b>{qr.code}</b></div></div>}
    </div>
  );
};

const game: TvGame = { Details, How, Lobby, Play };
export default game;
