"use client";

import { useState } from "react";
import { Clock, Face, listNames, QrCode, typed } from "../Parts";
import { Crowd, EndButtons, Facts, HowTo, JoinCard, Lines, StartButtons, seats } from "../Front";
import type { TvGame } from "../types";
import { Box, Scene, type Block } from "./Blocks";
import "./tower.css";

const floors = (n: number) => `${n} ${n === 1 ? "floor" : "floors"}`;

const Details: TvGame["Details"] = ({ onStart, onHow }) => (
  <div className="gg tw dim">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/games/tower/front.webp" alt="" width={560} height={620} style={{ position: "absolute", left: 60, top: 100 }} />
    <div style={{ position: "absolute", left: 680, right: 50, top: 40 }}>
      <h1 style={{ fontSize: 78, lineHeight: 0.98 }}>Stack<br />the tower</h1>
      <p style={{ fontSize: 26, lineHeight: 1.4, margin: "20px 0" }}>One block, one tap, one chance. Then it&rsquo;s the turn of whoever said it looked easy.</p>
      <div className="gg-line" style={{ display: "block", padding: "16px 24px", fontSize: 23, lineHeight: 1.5, marginBottom: 28 }}>Tap when the block is over the tower.<br />Whatever hangs over is cut off.<br />Miss completely and your turn ends.<br />The tallest tower wins.</div>
      <StartButtons onStart={onStart} onHow={onHow} />
      <Facts id="tower" style={{ marginTop: 38 }} />
    </div>
  </div>
);

const Step = ({ blocks, over }: { blocks: Block[]; over?: Block }) => (
  <svg width="220" height="180" viewBox="-240 -190 480 420" aria-hidden>{blocks.map((b, i) => <Box key={i} b={b} y={i * 40} n={i + 1} />)}{over && <Box b={over} y={blocks.length * 40 + 30} n={5} />}</svg>
);
const FULL: Block = [0, 230, 0, 230];
const How: TvGame["How"] = ({ onStart }) => (
  <HowTo className="tw dark" onStart={onStart} foot="It gets faster as it gets taller. Tie for first and you each get one last turn." steps={[
    { t: "Watch the TV", d: "The block slides back and forth over your tower.", pic: <Step blocks={[FULL]} over={[-90, 140, 0, 230]} /> },
    { t: "Tap to drop", d: "Your whole phone is one big button. Timing is everything.", pic: <Step blocks={[FULL, FULL]} /> },
    { t: "Lose the edge", d: "What hangs over falls off, and the next block is smaller.", pic: <Step blocks={[FULL, [50, 230, 0, 230]]} over={[50, 230, -60, 170]} /> },
    { t: "Hand over", d: "Miss it completely and the next in line is up. Tallest wins.", pic: <Step blocks={[FULL, [50, 230, 0, 230], [50, 230, 0, 150], [90, 230, 0, 150]]} /> },
  ]} />
);

const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap }) => {
  const [turns, setTurns] = useState<1 | 3>(1);
  const s = seats(people, min, max);
  const z = people.length > 21 ? 56 : people.length > 10 ? 68 : people.length > 5 ? 88 : people.length > 3 ? 104 : 126;
  return (
    <div className="gg tw dark">
      <div style={{ position: "absolute", left: 56, top: 44 }}><h1 style={{ fontSize: 54 }}>Who is building?</h1><div role="status" style={{ fontSize: 25, marginTop: 12 }}>{s.n ? `${s.n} ${s.n === 1 ? "is" : "are"} in. ` : ""}One is enough, and there is no limit.</div></div>
      <Crowd people={people} onTap={onTap} size={z} room={people.length < 28} style={{ position: "absolute", left: 62, top: 168, width: 740, gap: z < 80 ? "12px 14px" : undefined }} />
      <div style={{ position: "absolute", left: 60, top: 488, fontSize: 23 }}>Turns for each player
        <div className="gg-row" style={{ marginTop: 10, gap: 12 }}>
          {([1, 3] as const).map((n) => <button key={n} className="gg-btn pick" aria-pressed={turns === n} onClick={() => setTurns(n)} style={{ minHeight: 54 }}>{n === 1 ? "One" : "Three, best one counts"}</button>)}
        </div>
      </div>
      <button className="gg-btn go" data-first disabled={!s.ready} onClick={() => onStart({ turns })} style={{ position: "absolute", left: 60, bottom: 38 }}>Start Game</button>
      <JoinCard qr={qr} size={290} foot="Join late if you like" style={{ position: "absolute", right: 56, top: 92, width: 380 }} />
    </div>
  );
};

const LINES = ["is not even looking up", "makes it look easy", "has stopped breathing", "says it was the wind", "has done this before"];

const Play: TvGame["Play"] = ({ room, view: v, qr, who, act, onAgain, onMore, onOther }) => {
  const list: string[] = v.ranked, queue: string[] = v.queue;
  const lead = list[0];
  if (v.step === "end") {
    const shown = list.filter((id) => who(id).id).slice(0, 6), win = shown[0], most = Math.max(1, ...shown.map((id) => v.best[id]));
    const h = Math.min(14, 400 / most), same = shown.filter((id) => v.best[id] === v.best[win] && (v.tie?.[id] ?? 0) === (v.tie?.[win] ?? 0));
    const names = listNames(same.map((id) => who(id).name)), solo = list.length === 1;
    return (
      <div className="gg tw dark">
        {shown.map((id, i) => {
          const n: number = v.best[id], x = 118 + i * 144, z = i ? 70 : 94, top = 594 - 64 - n * h;
          return (
            <div key={id}>
              <svg width="1" height="1" style={{ position: "absolute", left: x, top: 530, overflow: "visible" }} aria-hidden>{Array.from({ length: n }, (_, k) => <Box key={k} b={[k * 0.8, 64 - k * 0.4, k * 0.4, 64 - k * 0.8]} y={k * h} h={h} n={k + i * 2} />)}</svg>
              <Face p={who(id)} size={z} style={{ position: "absolute", left: x - z / 2, top: top - z + 12, boxShadow: `0 0 0 ${i ? 4 : 6}px ${i ? "#fff" : "#ffc51c"}` }} />
              <div style={{ position: "absolute", left: x - 70, width: 140, top: 602, textAlign: "center" }}><div className="big" style={{ fontSize: 36 }}>{n}</div><div className="gg-cut" style={{ fontSize: 22 }}>{who(id).name}</div></div>
            </div>
          );
        })}
        <div style={{ position: "absolute", left: 960, right: 40, top: 48 }}>
          <h1 style={{ fontSize: names.length > 9 ? 36 : 44 }}>{!v.best[win] ? "Nobody built a thing" : solo ? floors(v.best[win]) : `${names} ${same.length > 1 ? "win" : "wins"}!`}</h1>
          <p style={{ fontSize: 24, lineHeight: 1.35, margin: "14px 0 24px" }}>{!v.best[win] ? "The ground is safe, at least." : v.broke ? "And that's a new house record." : solo ? `The house record is ${v.record?.score}.` : `${floors(v.best[win])}, and no sign of being modest about it.`}{list.length > 6 ? ` ${list.length - 6} more played.` : ""}</p>
          {v.record && <div className="gg-line" style={{ padding: "14px 20px", display: "block" }}><div style={{ fontSize: 20 }}>House record</div><div className="big" style={{ fontSize: 34, margin: "8px 0 4px" }}>{v.record.score}</div><div style={{ fontSize: 21 }}>{v.record.name}, {new Date(v.record.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</div></div>}
          <EndButtons onAgain={onAgain} onMore={onMore} onOther={onOther} style={{ marginTop: 28, flexDirection: "column", alignItems: "flex-start", gap: 24 }} />
        </div>
      </div>
    );
  }

  const up = queue[0] ? who(queue[0]) : null;
  if (v.step === "next") {
    const e = v.ended, done = e && who(e.id), short = e && lead && lead !== e.id ? v.best[lead] - e.floors : 0;
    const need = up && lead && lead !== up.id && !v.tie ? `Needs ${v.best[lead] + 1} to take the lead` : v.tie ? "One last turn, winner takes it" : "Sets the first score";
    return (
      <div className="gg tw dim">
        <Scene now={v.now} cut={v.cut} moving={false} skew={room.skew} />
        <div style={{ position: "absolute", left: 740, right: 50, top: done ? 50 : 150 }}>
          {done && <><h1 style={{ fontSize: 66 }}>{e.slept ? <>Anyone<br />there?</> : <>And it&rsquo;s<br />gone!</>}</h1>
            <div style={{ display: "flex", alignItems: "center", gap: 20, margin: "26px 0" }}><Face p={done} size={96} style={{ boxShadow: "0 0 0 6px #fff" }} /><div style={{ fontSize: 26, lineHeight: 1.35 }}>{done.name} built {floors(e.floors)}.<br />{v.broke && v.record?.score === e.floors ? "A new house record!" : short > 0 ? `${short} short of ${who(lead).name}.` : list.length > 1 ? "That's the one to beat." : ""}</div></div></>}
          {!done && <h1 style={{ fontSize: 56, marginBottom: 30 }}>Hard hats on</h1>}
          {up && <>
            {v.tie && <p style={{ fontSize: 25, margin: "0 0 14px" }}>It&rsquo;s a tie! {listNames(Object.keys(v.tie).map((id) => who(id).name))} go once more.</p>}
            <div className="gg-line" style={{ display: "block", padding: "18px 22px" }}><div style={{ fontSize: 22 }}>Next up in <Clock endsAt={room.endsAt} /></div>
              <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 12 }}><Face p={up} size={88} style={{ boxShadow: "0 0 0 5px #ffc51c" }} /><div style={{ minWidth: 0 }}><h2 className="gg-cut" style={{ fontSize: 36, lineHeight: 1.2 }}>{up.name}</h2><div style={{ fontSize: 22, marginTop: 6 }}>{need}</div></div></div></div>
            <div className="gg-row" style={{ marginTop: 28, gap: 24 }}><button className="gg-btn go" data-first onClick={() => act("go")}>{up.name}, go</button>{v.left > 1 && <button className="gg-btn" onClick={() => act("skip")}>Skip {up.name}</button>}</div>
          </>}
        </div>
      </div>
    );
  }

  const n = v.now, me = who(n.id), rival = list.find((id) => id !== n.id), beat = rival ? v.best[rival] - n.floors + 1 : 0;
  const rows = [...list.filter((id) => id !== n.id).slice(0, 3).map((id) => ({ p: who(id), n: v.best[id] })), { p: { ...me, name: `${me.name}, now` }, n: n.floors, on: true }].sort((a, b) => b.n - a.n);
  return (
    <div className="gg tw dim">
      <Scene now={n} cut={v.cut} moving={!room.paused} skew={room.skew} />
      <div style={{ position: "absolute", left: 760, right: 50, top: 32 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}><Face p={me} size={92} style={{ boxShadow: "0 0 0 6px #ffc51c" }} /><div style={{ minWidth: 0 }}><h2 className="gg-cut" style={{ fontSize: 36, lineHeight: 1.25 }}>{me.name}</h2><div style={{ fontSize: 23 }}>{LINES[(me.name.length + v.left) % LINES.length]}</div></div></div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 16, margin: "16px 0 18px" }}><span className="big" style={{ fontSize: 112, lineHeight: 0.95 }}><span key={n.floors} className="tw-pop">{n.floors}</span></span><span style={{ fontSize: 26, lineHeight: 1.25, paddingBottom: 8 }}>{n.floors === 1 ? "floor" : "floors"}{v.cut?.exact ? ", perfect!" : ""}<br />{!rival ? (v.record ? `House record: ${v.record.score}` : "Nobody to beat yet") : beat > 0 ? `${beat} to beat ${who(rival).name}` : "In the lead!"}</span></div>
        <Lines rows={rows} />
        <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 22, marginTop: 14, height: 46 }}>{queue.length ? <>Next: {queue.slice(0, 2).map((id, i) => <span key={i} style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>{i > 0 && "then"}<Face p={who(id)} size={42} style={{ boxShadow: "0 0 0 3px #fff" }} /><span className="gg-cut" style={{ maxWidth: 110 }}>{who(id).name}</span></span>)}</> : "Last turn of the game"}</div>
        {qr && <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 12, fontSize: 20, lineHeight: 1.35 }}><div style={{ background: "#fff", padding: 6, borderRadius: 6 }}><QrCode qr={qr} size={106} /></div><div>Still room. Scan to join the queue,<br />or open {typed(qr)} and type <b>{qr.code}</b></div></div>}
      </div>
    </div>
  );
};

const game: TvGame = { Details, How, Lobby, Play };
export default game;
