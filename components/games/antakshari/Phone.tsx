"use client";

import { useEffect } from "react";
import { ENDS } from "@/lib/games/antaCards";
import { Clock } from "../Parts";
import { buzz, Pic } from "../Front";
import { EndPhone, Gap, Head, Mid, Sheet } from "../party";
import type { PhoneGame } from "../types";
import { pts, ROUND, SAYS, TEAM } from "./words";
import "./anta.css";

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const mine = v.up === v.mine, race = v.up === -1, ours = v.step === "sing" && (mine || race), judge = v.step === "judge" && !mine;
  useEffect(() => { if (ours || judge) buzz([60, 40, 60]); }, [ours, judge, v.song, v.round]);
  const cls = `an ${v.mine ? "rani" : "peacock"}`, team = `${TEAM[v.mine]}, ${pts(v.points[v.mine])}`;
  if (v.step === "end") return <EndPhone {...{ id: "antakshari", cls, room, view: v, me, who }} />;
  const tap = (type: string, data?: unknown) => { buzz(35); act(type, data); };
  const card = v.card && <div className="pp-card"><div className="big" style={{ fontSize: v.card.type === "letter" ? 74 : v.card.text.length > 16 ? 25 : 40, lineHeight: 1.15 }}>{v.card.type === "hum" ? `${who(v.hum).name} hums` : v.card.text}</div>{v.card.means && <p>{v.card.means}</p>}</div>;
  if (v.step === "teams") return <Sheet cls={cls}><Head p={me} t={`You're with the ${TEAM[v.mine]}`} s="The TV starts the game" /><Mid><Pic src="antakshari/front" z={230} /></Mid><button className="gg-act soft" disabled={v.alone} onClick={() => tap("switch")}>{v.alone ? `The ${TEAM[v.mine]} need you` : `Join the ${TEAM[1 - v.mine]}`}</button></Sheet>;
  if (v.step === "intro") return <Sheet cls={cls}><Head p={me} t={ROUND[v.kind as keyof typeof ROUND].name} s={team} /><Mid><Pic src="antakshari/front" z={190} /><p style={{ fontSize: 21 }}>{ROUND[v.kind as keyof typeof ROUND].rule}</p></Mid></Sheet>;
  if (ours && race) return <Sheet cls={cls}><Head p={me} t="Know one? Buzz!" s={<Clock endsAt={room.endsAt} />} />{card}<Mid><button className="pp-buzz" onClick={() => tap("sing")}>We know it!</button></Mid><p style={{ textAlign: "center" }}>Then sing at once. No song gives them {v.worth}.</p></Sheet>;
  if (ours) return <Sheet cls={cls}><Head p={me} t={v.kind === "hum" ? (v.hum === me.id ? "You hum" : "Name the song") : "Your team sings"} s={<Clock endsAt={room.endsAt} />} />{card}<Mid><p style={{ fontSize: 21 }}>{v.kind === "hum" ? (v.hum === me.id ? "Think of a song everyone knows. Hum it, no words." : `Listen to ${who(v.hum).name} and shout the name of the song.`) : "Found one? Tap, then sing it."}</p></Mid><button className="gg-act" onClick={() => tap("sing")}>{v.kind === "hum" ? "We got it!" : "We have a song"}</button></Sheet>;
  if (judge) return <Sheet cls={cls}><Head p={me} t="Does it count?" s={<><Clock endsAt={room.endsAt} />, most of you decide</>} />{card}<Gap /><div className="pp-list">{([["yes", v.kind === "hum" ? "Yes, that's the song" : "It counts"], ["again", "Already sung"], ["no", v.kind === "hum" ? "No, that's not it" : "It doesn't count"]] as const).map(([k, t]) => <button key={k} className="gg-act soft" aria-pressed={v.vote === k} onClick={() => tap("vote", k)}>{t}</button>)}</div></Sheet>;
  if (v.step === "letter" && !mine) return <Sheet cls={cls}><Head p={me} t="What did it end on?" s="It will be your letter" /><div className="an-keys">{ENDS.map((l) => <button key={l} onClick={() => tap("letter", l)}>{l}</button>)}</div></Sheet>;
  const [t, s] = v.step === "result" ? [SAYS[v.result.why as keyof typeof SAYS], v.result.points ? `${pts(v.result.points)} for the ${TEAM[v.result.team]}` : ""]
    : v.step === "letter" ? ["It counts!", `The ${TEAM[1 - v.mine]} pick the last letter.`] : v.step === "judge" ? ["Sing it!", `The ${TEAM[1 - v.mine]} are listening.`] : [`The ${TEAM[v.up]} are up`, "Listen well. You decide if it counts."];
  return <Sheet cls={cls}><Head p={me} t={t} s={team} />{v.step !== "result" && card}<Mid><Pic src="antakshari/front" z={190} /><p style={{ fontSize: 21 }}>{s}</p></Mid></Sheet>;
};
export default Phone;
