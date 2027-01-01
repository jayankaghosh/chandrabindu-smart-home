"use client";

import { useEffect, useState } from "react";
import { Face } from "../Parts";
import { Choices, Crowd, EndButtons, Facts, HowTo, JoinCard, Lines, Pic, StartButtons, seats } from "../Front";
import type { TvGame } from "../types";
import { came, Dots, secs } from "./Bits";
import { Ground } from "./Ground";
import "./sing.css";

const Details: TvGame["Details"] = ({ onStart, onHow }) => (
  <div className="gg sg">
    <Pic src="sing/front" z={580} style={{ position: "absolute", left: 50, top: 70 }} />
    <div style={{ position: "absolute", left: 700, right: 50, top: 44 }}>
      <h1 style={{ fontSize: 88 }}>Hit<br />the note</h1>
      <p style={{ fontSize: 26, lineHeight: 1.4, margin: "14px 0 20px" }}>Sing, and the ball goes where your voice goes. Shower singers finally get their moment.</p>
      <div className="gg-line" style={{ display: "block", padding: "16px 24px", fontSize: 23, lineHeight: 1.5, marginBottom: 28 }}>Sing higher and the ball goes up.<br />Every plank has one hole, on one note.<br />Quickest to the end wins.</div>
      <StartButtons onStart={onStart} onHow={onHow} />
      <Facts id="sing" style={{ marginTop: 32 }} />
    </div>
  </div>
);

const How: TvGame["How"] = ({ onStart }) => (
  <HowTo className="sg" onStart={onStart} foot="High or low voice, it doesn't matter. Only how high you sing is sent from the phone, never the sound." steps={[
    { t: "Listen", d: "The TV plays the first note. Then it goes quiet, for you.", pic: <svg width="150" height="150" viewBox="0 0 150 150" fill="none" stroke="#23282f" strokeWidth="11" strokeLinecap="round"><path d="M18 57h24l34-30v96L42 93H18z" fill="#23282f" strokeLinejoin="round" /><path d="M96 54q16 21 0 42M114 36q32 39 0 78" /></svg> },
    { t: "Sing to the phone", d: "Hold it near you. Any sound will do: la, aah, or a hum.", pic: <Pic src="sing/ball" z={170} /> },
    { t: "Find the hole", d: "On the right note the ball fits, and hurries. On a wrong one it crawls.", pic: <Pic src="sing/front" z={205} /> },
    { t: "Bump, and again", d: "Hit the wood and you bounce back a little. Find the note and go again.", pic: <img src="/games/sing/board.webp" alt="" width={139} height={204} /> },
  ]} />
);

const KINDS: Record<string, [string, string]> = {
  up: ["Straight up", "Up the scale, one step at a time."],
  hop: ["Up and down", "Bigger steps, up and back down again."],
  new: ["Surprise", "Eight notes nobody knows yet, the same for everyone."],
};

const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap }) => {
  const [kind, setKind] = useState("up");
  const s = seats(people, min, max), z = people.length > 21 ? 52 : people.length > 10 ? 62 : people.length > 5 ? 78 : 100;
  return (
    <div className="gg sg">
      <div style={{ position: "absolute", left: 56, top: 40 }}><h1 style={{ fontSize: 56 }}>Who is singing?</h1><div role="status" style={{ fontSize: 25, marginTop: 8 }}>{s.n ? `${s.n} ${s.n === 1 ? "is" : "are"} in. ` : ""}One is enough, and there is no limit.</div></div>
      <Crowd people={people} onTap={onTap} size={z} room={people.length < 28} style={{ position: "absolute", left: 62, top: 166, width: 690, gap: z < 80 ? "12px 14px" : undefined }} />
      <Choices of={KINDS} on={kind} onPick={setKind} style={{ position: "absolute", left: 60, top: 494, width: 700 }} />
      <button className="gg-btn go" data-first disabled={!s.ready} onClick={() => onStart({ kind })} style={{ position: "absolute", left: 60, bottom: 34 }}>Start Game</button>
      <JoinCard qr={qr} size={232} style={{ position: "absolute", right: 48, top: 50, width: 420 }} />
      <div className="gg-line" style={{ position: "absolute", right: 48, bottom: 30, width: 420, display: "block", padding: "15px 22px", fontSize: 21, lineHeight: 1.34 }}>
        Your phone warns you about this page once. It is only your own hub.<br />iPhone: Show Details, then visit this website.<br />Android: Advanced, then Proceed.
      </div>
    </div>
  );
};

/** Seconds since the start. Only this is drawn again with each one. */
function Since({ t0, skew, moving }: { t0: number; skew: number; moving: boolean }) {
  const [, tick] = useState(0);
  const ms = Date.now() - skew - t0;
  useEffect(() => { if (!moving) return; const t = setTimeout(() => tick((n) => n + 1), ms < 0 ? -ms + 10 : 1010 - (ms % 1000)); return () => clearTimeout(t); });
  return <>{Math.max(0, Math.floor(ms / 1000))}</>;
}

const Play: TvGame["Play"] = ({ room, view: v, qr, who, act, onAgain, onMore, onOther }) => {
  const list: string[] = v.ranked, lead = list[0], rows = (n: number) => list.filter((id) => who(id).id).slice(0, n).map((id, i) => ({ p: who(id), n: came(v.best[id]), on: i === 0 }));
  const record = v.record ? `House record: ${secs(v.record.score)}, ${v.record.name}` : null;
  if (v.step === "end") {
    const won = lead && v.best[lead].ms !== null;
    return (
      <div className="gg sg">
        <div style={{ position: "absolute", left: 60, top: 60, width: 590 }}>
          <h1 style={{ fontSize: 66 }}>{!won ? "The planks win" : list.length > 1 ? `${who(lead).name} wins!` : `${secs(v.best[lead].ms)}!`}</h1>
          <p style={{ fontSize: 26, lineHeight: 1.4, margin: "18px 0 26px" }}>{!won ? "Nobody made it through. The neighbours send their thanks anyway." : v.broke ? "A new house record. Expect an encore." : `Pitch perfect, or close enough.${record ? ` ${record}.` : ""}`}</p>
          {lead && <Face p={who(lead)} size={210} style={{ boxShadow: "0 0 0 9px #ffc13d" }} />}
          <EndButtons onAgain={onAgain} onMore={onMore} onOther={onOther} style={{ marginTop: 44 }} />
        </div>
        <Lines rows={rows(8)} size={54} style={{ position: "absolute", right: 50, top: 66, width: 490 }} />
      </div>
    );
  }
  if (v.step === "next") {
    const e = v.ended, done = e && who(e.id), up = v.queue[0] ? who(v.queue[0]) : null;
    return (
      <div className="gg sg">
        <div style={{ position: "absolute", left: 60, top: 52, width: 640 }}>
          {done ? (
            <div style={{ display: "flex", alignItems: "center", gap: 24 }}><Face p={done} size={120} style={{ boxShadow: "0 0 0 6px #fff" }} /><div><h1 style={{ fontSize: 62 }}>{e.ms !== null ? secs(e.ms) : "So close!"}</h1><div style={{ fontSize: 25, lineHeight: 1.35, marginTop: 8 }}>{e.ms === null ? `${done.name} got through ${came(e)}.` : v.broke ? "A new house record!" : lead === e.id && list.length > 1 ? `${done.name} goes first.` : list.length > 1 ? `${secs(e.ms - v.best[lead].ms)} behind ${who(lead).name}.` : `${done.name} sets the time to beat.`}</div></div></div>
          ) : <h1 style={{ fontSize: 62 }}>Clear your throat</h1>}
          {up && (
            <div className="gg-line" style={{ display: "block", padding: "22px 26px", marginTop: 34 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 20 }}><Face p={up} size={104} style={{ boxShadow: "0 0 0 5px #ffc13d" }} /><div style={{ minWidth: 0 }}><div style={{ fontSize: 24 }}>Next up</div><h2 className="gg-cut" style={{ fontSize: 44, lineHeight: 1.2 }}>{up.name}</h2></div></div>
              <div style={{ fontSize: 26, lineHeight: 1.35, marginTop: 16 }}>Press the button on your phone when you&rsquo;re ready. Everyone else, hush.</div>
            </div>
          )}
          {up && v.left > 1 && <button className="gg-btn" data-first onClick={() => act("skip")} style={{ marginTop: 26 }}>Skip {up.name}</button>}
          {record && <div style={{ fontSize: 24, marginTop: 24 }}>{record}</div>}
        </div>
        {list.length > 0 && <Lines rows={rows(qr ? 4 : 7)} style={{ position: "absolute", right: 50, top: 56, width: 420 }} />}
        {qr && <JoinCard qr={qr} size={130} title="Join late" style={{ position: "absolute", right: 50, bottom: 24, width: 420, padding: 14 }} />}
      </div>
    );
  }
  const r = v.run, me = who(r.id), early = Date.now() - room.skew < r.t0;
  return (
    <div className="gg sg road">
      <Ground run={r} course={v.course} moving={!room.paused} skew={room.skew} />
      <div className="sg-top">
        <div className="sg-pill"><Face p={me} size={50} /><span className="gg-cut" style={{ maxWidth: 190 }}>{me.name}</span><span className="big" style={{ fontSize: 36, minWidth: 46, textAlign: "right" }}><Since key={r.t0} t0={r.t0} skew={room.skew} moving={!room.paused} /></span></div>
        <Dots of={v.course.length} n={r.n} />
        {lead && v.best[lead].ms !== null && <div className="sg-pill" style={{ paddingLeft: 22, fontSize: 24 }}>To beat: {secs(v.best[lead].ms)}</div>}
      </div>
      {early && r.trail.length < 2 && <div className="sg-listen"><h2 style={{ fontSize: 62 }}>Listen</h2><div style={{ fontSize: 26, marginTop: 8 }}>Then sing the same note</div></div>}
    </div>
  );
};

const game: TvGame = { Details, How, Lobby, Play };
export default game;
