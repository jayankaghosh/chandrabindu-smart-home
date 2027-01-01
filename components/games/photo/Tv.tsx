"use client";

import { Heart } from "lucide-react";
import { Clock, Face, listNames } from "../Parts";
import { Crowd, EndButtons, Facts, HowTo, JoinCard, LevelPick, Lines, Pic, seats, StartButtons, useLevel } from "../Front";
import type { TvGame } from "../types";
import "./photo.css";

const TILT = [-3, 2, -2, 2.5, -1.5, 3, -2.5, 1.5, -3, 2];
const Peg = () => <div className="ph-peg" />;
const Washing = () => <svg className="ph-line" width="1280" height="720" aria-hidden><path d="M-900-4L0 128Q640 222 1280 104L2180-62" fill="none" stroke="#fff" strokeWidth="5" /></svg>;
const Tag = ({ children, size }: { children: React.ReactNode; size: number }) => <div className="ph-tag"><h1 style={{ fontSize: size, lineHeight: 1 }}>{children}</h1></div>;

const STEPS = [["Read the prompt", "watch", "#ffe08a"], ["Run and find it", "boots", "#ffb3c7"], ["Photograph it", "camera", "#c4f0d2"], ["Vote for the best", "goblets", "#bfe3ff"]] as const;
const Details: TvGame["Details"] = ({ onStart, onHow }) => (
  <div className="gg ph out">
    <Washing />
    <div style={{ position: "absolute", left: 50, top: 28 }}><Tag size={72}>Photo hunt</Tag></div>
    <div style={{ position: "absolute", left: 40, right: 40, top: 160, display: "flex", justifyContent: "space-between" }}>
      {STEPS.map(([t, pic, c], i) => <div key={t} style={{ marginTop: [16, 28, 24, 2][i] }}><Peg /><div className="ph-pol" style={{ width: 268, transform: `rotate(${TILT[i]}deg)` }}><div className="im" style={{ height: 206, backgroundColor: c }}><Pic src={`photo/${pic}`} z={176} /></div><div className="big">{t}</div></div></div>)}
    </div>
    <div className="gn-low" style={{ padding: "18px 50px", background: "#08263a", color: "#fff", display: "flex", justifyContent: "space-between", alignItems: "center" }}><StartButtons onStart={onStart} onHow={onHow} style={{ "--soft": "#fff", "--soft-ink": "#08263a" } as React.CSSProperties} /><Facts id="photo" /></div>
  </div>
);

const How: TvGame["How"] = ({ onStart }) => (
  <HowTo className="ph note" onStart={onStart} foot="Five rounds. Every heart is a point. The photos never leave the house, and they're gone when the game is." steps={[
    { t: "Read", d: "The TV shows what to find. Everyone gets the same one, and 90 seconds.", pic: <Pic src="photo/watch" z={180} /> },
    { t: "Run", d: "Anywhere in the house. Shoes are optional, brakes aren't.", pic: <Pic src="photo/boots" z={180} /> },
    { t: "Snap", d: "One photo from your phone, and a few words if it needs defending.", pic: <Pic src="photo/camera" z={180} /> },
    { t: "Vote", d: "They all go up on the wall. Give your heart to the best. Not your own.", pic: <Pic src="photo/goblets" z={180} /> },
  ]} />
);

const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap }) => {
  const s = seats(people, min, max), [level, setLevel] = useLevel();
  const z = people.length > 5 ? 88 : people.length > 2 ? 116 : 160;
  return (
    <div className="gg ph out">
      <Washing />
      <div style={{ position: "absolute", left: 50, top: 28 }}><Tag size={54}>{s.full ? "Everyone is hunting" : "Who is hunting?"}</Tag></div>
      <div role="status" style={{ position: "absolute", left: s.full ? 680 : 580, top: 34, width: s.full ? 500 : 250, padding: "8px 16px", background: "#08263a", color: "#fff", fontSize: 21, lineHeight: 1.25 }}>{s.note}</div>
      <Crowd people={people} onTap={onTap} size={z} room={!s.full} style={{ position: "absolute", left: 54, top: 168, width: s.full ? 1170 : 750, gap: "10px 22px" }}
        card={(p, face) => <span style={{ display: "block", transform: `rotate(${TILT[people.findIndex((x) => x.id === p?.id) + 1]}deg)` }}><Peg /><span className="ph-pol" style={{ alignItems: "center" }}>{face}<span className="big gg-cut" style={{ maxWidth: z + 6 }}>{p?.name ?? "And you?"}</span></span></span>} />
      {!s.full && <div style={{ position: "absolute", right: 56, top: 104, width: 370 }}><Peg /><JoinCard qr={qr} size={290} /></div>}
      <button className="gg-btn go" data-first disabled={!s.ready} onClick={() => onStart({ level })} style={{ position: "absolute", left: 50, bottom: 34 }}>Start Game</button>
      <LevelPick level={level} onPick={setLevel} say={{ easy: "Find it and photograph it.", hard: "Every photo comes with a catch." }} style={{ position: "absolute", left: 330, bottom: 34, display: "flex", alignItems: "center", gap: 18, background: "#fff", color: "#08263a", padding: "5px 18px 5px 5px" }} />
    </div>
  );
};

interface Shot { id: string; photo: string; words: string; hearts: number }
function Wall({ shots, who, won, show }: { shots: Shot[]; who: (id: string) => { name: string }; won: number; show: boolean }) {
  const row = shots.length < 5 ? Math.max(shots.length, 2) : Math.ceil(shots.length / 2), two = shots.length > 4;
  const w = two ? Math.min(212, 1150 / row - 18) : 268, h = two ? 128 : 226;
  return (
    <div style={{ position: "absolute", left: 50, right: 50, top: two ? 142 : 178, display: "flex", flexWrap: "wrap", justifyContent: "center", gap: two ? "14px 18px" : 22, padding: two ? "0 calc((1180px - " + row * (w + 18) + "px) / 2)" : 0 }}>
      {shots.map((x, i) => (
        <div key={x.id} className="ph-pol" style={{ width: w, transform: `rotate(${TILT[i]}deg)`, ...(two && { padding: "10px 10px 6px" }), ...(show && won > 0 && x.hearts === won && { boxShadow: "0 0 0 8px #ffd84d, 0 10px 18px #0005" }) }}>
          <div className="im" style={{ height: h, backgroundImage: `url("/api/games/photo/${x.photo}")` }} />
          {x.words && <div className="big" style={{ fontSize: two ? 18 : 25, ...(two && { marginTop: 6 }) }}>{x.words}</div>}
          <div className="gg-cut" style={{ fontSize: two ? 18 : 21, marginTop: 4 }}>{who(x.id).name}</div>
          <div aria-label={`${x.hearts} ${x.hearts === 1 ? "heart" : "hearts"}`} style={{ display: "flex", justifyContent: "center", gap: 3, height: two ? 24 : 32, marginTop: 4 }}>{Array.from({ length: x.hearts }, (_, j) => <Heart key={j} size={two ? 20 : 27} fill="#e0263c" color="#e0263c" aria-hidden />)}</div>
        </div>
      ))}
    </div>
  );
}

const Play: TvGame["Play"] = ({ room, view: v, who, act, onAgain, onMore, onOther }) => {
  const ids: string[] = v.players;
  if (v.step === "end") {
    const board = Object.entries(v.scores as Record<string, number>).map(([id, n]) => ({ id, p: who(id), n })).filter((x) => x.p.id).sort((a, b) => b.n - a.n);
    const win = board.filter((b) => b.n === board[0]?.n);
    return (
      <div className="gg ph out">
        <Washing />
        <div style={{ position: "absolute", left: 50, top: 28 }}><Tag size={50}>{board.length < 2 ? "Everyone else left" : !board[0].n ? "Nobody wins" : `${listNames(win.map((b) => b.p.name))} ${win.length > 1 ? "win" : "wins"}!`}</Tag></div>
        <div style={{ position: "absolute", left: 44, width: 720, top: 170, display: "flex", flexWrap: "wrap", gap: "8px 20px" }}>
          {(v.best as Shot[]).map((x, i) => <div key={x.photo} style={{ marginTop: [0, 14, 20][i % 3] }}><Peg /><div className="ph-pol" style={{ width: 218, padding: "10px 10px 6px", transform: `rotate(${TILT[i]}deg)` }}><div className="im" style={{ height: 128, backgroundImage: `url("/api/games/photo/${x.photo}")` }} /><div className="gg-cut" style={{ fontSize: 19, marginTop: 5 }}>{who(x.id).name}</div></div></div>)}
        </div>
        <Lines rows={board.map((b, i) => ({ p: b.p, n: b.n, on: !i }))} size={board.length > 6 ? 40 : 54} style={{ position: "absolute", right: 50, top: 176, width: 400 }} />
        <EndButtons onAgain={onAgain} onMore={onMore} onOther={onOther} style={{ position: "absolute", left: 50, bottom: 30 }} />
      </div>
    );
  }
  if (v.step === "hunt") {
    const small = ids.length > 5;
    return (
      <div className="gg ph note">
        <svg className="ph-line" width="1280" height="720" aria-hidden><path d="M-920 1190L-20 560C180 420 300 640 520 500S820 390 940 470s220 60 360-80l900-900" fill="none" stroke="#e63946" strokeWidth="10" strokeDasharray="4 30" strokeLinecap="round" /></svg>
        <div style={{ position: "absolute", left: 60, top: 46, fontSize: 28 }}>Round {v.round} of {v.rounds}. Find and photograph</div>
        <div style={{ position: "absolute", left: 60, top: 94, width: 830 }}><h1 style={{ fontSize: v.prompt.length > 30 ? (v.twist ? 68 : 78) : 94, lineHeight: 1 }}>{v.prompt}</h1>{v.twist && <div className="big" style={{ display: "inline-block", marginTop: 26, padding: "12px 20px", background: "#fff", color: "#08263a", fontSize: 38, transform: "rotate(-1.5deg)" }}>{v.twist}</div>}</div>
        <Pic src="photo/boots" z={v.twist ? 150 : 200} style={{ position: "absolute", left: v.twist ? 640 : 300, top: v.twist ? 430 : 366, transform: "rotate(-14deg)" }} />
        <Pic src="photo/watch" z={300} style={{ position: "absolute", right: 60, top: 40 }} />
        <div className="big" style={{ position: "absolute", right: 50, top: 350, width: 320, textAlign: "center", fontSize: 78 }}><Clock endsAt={room.endsAt} /></div>
        <button className="gg-btn" data-first onClick={() => act("next")} style={{ position: "absolute", right: 60, bottom: 150 }}>Time&rsquo;s up</button>
        <div className="gn-low" style={{ height: 128, background: "#08263a", color: "#fff", display: "flex", alignItems: "center", justifyContent: small ? "space-between" : "flex-start", padding: "0 44px", gap: small ? 8 : 30, fontSize: small ? 18 : 23 }}>
          {ids.map((id) => { const ok = v.sent.includes(id); return <div key={id} style={{ display: "flex", flexDirection: small ? "column" : "row", alignItems: "center", gap: small ? 3 : 12, minWidth: 0 }}><Face p={who(id)} size={small ? 58 : 72} style={{ boxShadow: `0 0 0 4px ${ok ? "#ffd84d" : "#fff"}` }} /><span style={{ lineHeight: 1.2, minWidth: 0 }}>{!small && <span className="gg-cut">{who(id).name}</span>}<span style={{ color: ok ? "#ffd84d" : "#c7d9e4", whiteSpace: "nowrap" }}>{ok ? "Photo in" : "Running"}</span></span></div>; })}
        </div>
      </div>
    );
  }
  const vote = v.step === "vote", shots = v.shots as Shot[], top = Math.max(0, ...shots.map((x) => x.hearts)), won = shots.filter((x) => x.hearts === top && (top > 0 || shots.length === 1));
  const say = !shots.length ? "Nobody found anything" : won.length ? `${listNames(won.map((x) => who(x.id).name))} ${won.length > 1 ? "share it" : "takes it"}` : "Not one heart";
  return (
    <div className="gg ph wall">
      <div style={{ position: "absolute", left: 50, top: 38 }}><Tag size={42}>{vote ? v.wall : say}</Tag></div>
      <div style={{ position: "absolute", right: 56, top: 52, background: "#fff", padding: "10px 20px", fontSize: 23 }}>{vote ? <>Vote on your phone, <Clock endsAt={room.endsAt} /></> : v.wall}</div>
      {shots.length ? <Wall shots={shots} who={who} won={top} show={!vote} /> : <div style={{ position: "absolute", left: 0, right: 0, top: 200, display: "flex", flexDirection: "column", alignItems: "center" }}><Pic src="photo/camera" z={260} /><p style={{ fontSize: 30, margin: 0 }}>Ninety seconds, a whole house, no photos.</p></div>}
      <div style={{ position: "absolute", left: 56, right: 56, bottom: 38, display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ background: "#fff", padding: "10px 18px", fontSize: 22 }}>{vote ? `${v.voted} of ${ids.length} voted` : `Round ${v.round} of ${v.rounds}`}</span><button className="gg-btn" data-first onClick={() => act("next")}>{vote ? "Count the hearts" : v.round < v.rounds ? "Next round" : "The scores"}</button></div>
    </div>
  );
};

const game: TvGame = { Details, How, Lobby, Play };
export default game;
