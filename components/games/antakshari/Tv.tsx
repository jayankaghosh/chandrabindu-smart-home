"use client";

import type { Card } from "@/lib/games/antakshari";
import { Face, listNames } from "../Parts";
import { EndButtons, Pic } from "../Front";
import { Done, partyGame, Time, type StageProps } from "../party";
import type { Person, TvGame } from "../types";
import { pts, ROUND, SAYS, TEAM } from "./words";
import "./anta.css";

type Who = (id: string) => Person;
const Faces = ({ ids, who, z }: { ids: string[]; who: Who; z: number }) => <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>{ids.map((id) => <Face key={id} p={who(id)} size={z} style={{ boxShadow: "0 0 0 4px #fff" }} />)}</div>;
/** A team's corner: its name, its points, and whether it is their turn. */
const Side = ({ t, v }: { t: number; v: any }) => (
  <div className="an-side" data-up={v.up === t || undefined} style={t ? { right: 56 } : { left: 56 }}><span className="big" style={{ fontSize: 68, lineHeight: 1 }}>{v.points[t]}</span><h2 style={{ fontSize: 30 }}>{TEAM[t]}</h2></div>
);
const Shown = ({ card, hummer }: { card: Card; hummer: Person | null }) => (
  <div className={`an-card ${card.type}`}>
    {card.type === "hum" ? <>{hummer && <Face p={hummer} size={110} style={{ boxShadow: "0 0 0 6px #ffc21a" }} />}<h1 className="gg-cut" style={{ fontSize: 48, lineHeight: 1.25, maxWidth: 640 }}>{hummer?.name}</h1><p>hums, the team names the song</p></>
      : <><h1 className="pp-pop" key={card.text} style={{ fontSize: card.type === "letter" ? 230 : card.text.length > 40 ? 46 : card.text.length > 14 ? 54 : 92 }}>{card.text}</h1>{card.means && card.means.toLowerCase() !== card.text.toLowerCase() && <p>{card.means}</p>}</>}
  </div>
);

function Stage({ room, view: v, who, next }: StageProps) {
  const r = ROUND[v.kind as keyof typeof ROUND];
  if (v.step === "teams") return (
    <>
      {[0, 1].map((t) => <div key={t} style={{ position: "absolute", top: 60, width: 500, ...(t ? { left: 730 } : { left: 60 }) }}><h1 style={{ fontSize: 66 }}>{TEAM[t]}</h1><div className="an-names">{v.teams[t].map((id: string) => <span key={id}><Face p={who(id)} size={v.teams[t].length > 6 ? 58 : 84} style={{ boxShadow: "0 0 0 4px #fff" }} /><b className="gg-cut">{who(id).name}</b></span>)}</div></div>)}
      <Pic src="antakshari/front" z={230} style={{ position: "absolute", left: 525, bottom: 24 }} />
      <p style={{ position: "absolute", left: 60, bottom: 40, width: 420, margin: 0, fontSize: 26 }}>Wrong side? Change it on your phone.</p>{next("We're ready")}
    </>
  );
  if (v.step === "intro") return <><Side t={0} v={{ ...v, up: null }} /><Side t={1} v={{ ...v, up: null }} /><div className="pp-mid"><span className="pp-tag">Round {v.round} of {v.rounds}</span><h1 className="pp-pop" style={{ fontSize: 92, margin: "14px 0 6px" }}>{r.name}</h1><div className="an-card theme" style={{ position: "static", margin: 0, height: "auto", padding: "30px 44px" }}><p style={{ fontSize: 32, maxWidth: 740, margin: 0 }}>{r.rule}</p></div><p style={{ fontSize: 26, marginTop: 22 }}>{pts(v.worth)} a song</p></div>{next("Start")}</>;
  const up = v.up as number, us = TEAM[up], them = TEAM[1 - up], res = v.result;
  const say = v.step === "sing" ? (up < 0 ? "First team to buzz!" : v.kind === "hum" ? `${us}, what's the song?` : `${us}, sing!`) : v.step === "judge" ? `${them}, does it count?` : v.step === "letter" ? `${them}, what did it end on?` : SAYS[res.why as keyof typeof SAYS];
  return (
    <>
      <Side t={0} v={v} /><Side t={1} v={v} />
      <span className="pp-tag" style={{ position: "absolute", left: 0, right: 0, margin: "0 auto", width: "max-content", top: 48 }}>{r.name}&ensp;{v.song} of {v.songs}</span>
      {v.card && <Shown card={v.card} hummer={v.hum ? who(v.hum) : null} />}
      <h1 role="status" style={{ position: "absolute", left: 60, right: 60, top: 500, textAlign: "center", fontSize: 52, lineHeight: 1.15 }}>{say}</h1>
      <div style={{ position: "absolute", left: 60, right: 60, top: 576, display: "flex", justifyContent: "center", alignItems: "center", gap: 20, fontSize: 28 }}>
        {v.step === "judge" ? <Done ids={v.teams[1 - up]} done={v.voted} who={who} /> : v.step === "result" ? (res.points ? `${pts(res.points)} for the ${TEAM[res.team]}` : v.kind === "chain" ? `${v.letter} goes to the ${them}` : "On to the next one") : null}
      </div>
      {v.step !== "result" && <div style={{ position: "absolute", left: 56, bottom: 40 }}><Time room={room} /></div>}
      {next(v.step === "sing" ? "No song" : v.step === "judge" ? "It counts" : v.step === "letter" ? "Any letter" : "Next")}
    </>
  );
}

const game = partyGame({
  id: "antakshari", cls: "an", Stage, lobby: "Clear your throats", flip: true,
  about: "Two teams and every song you have ever half known. The TV gives a letter, a word or a theme. You sing, and the other side decides whether it counts.",
  level: { easy: "Friendly letters, everyday words, 40 seconds.", hard: "Awkward letters, stranger themes, 25 seconds." },
  steps: [
    { t: "Two teams", d: "Peacocks against Ranis. Change sides on your phone.", pic: "party/bubbles" },
    { t: "Sing", d: "Look at the card, tap when you have a song, and sing it out loud.", pic: "antakshari/front" },
    { t: "Judge", d: "The other team says if it counts, and which letter it ended on.", pic: "party/phone" },
    { t: "Five rounds", d: "The chain, words, themes, humming, and a race to the buzzer.", pic: "party/buzzer" },
  ],
  foot: "Any language counts. One phone in each team is enough. Singing badly is not against the rules.",
});
const Party = game.Play;
const Play: TvGame["Play"] = (p) => {
  const v = p.view;
  if (v.step !== "end") return <Party {...p} />;
  const [a, b] = v.points as number[], won = a === b ? null : a > b ? 0 : 1;
  return (
    <div className="gg pp an">
      <Side t={0} v={{ ...v, up: won }} /><Side t={1} v={{ ...v, up: won }} />
      <div className="pp-mid" style={{ padding: "50px 60px 120px", gap: 16 }}>
        <Pic src="antakshari/front" z={190} />
        <h1 className="pp-pop" style={{ fontSize: 76 }}>{won === null ? "All square!" : `The ${TEAM[won]} win!`}</h1>
        {won !== null && <Faces ids={v.teams[won]} who={p.who} z={62} />}
        {v.pay && <div className="gg-card" style={{ padding: "16px 28px", maxWidth: 900 }}><div style={{ fontSize: 24 }}>{listNames(v.pay.who.map((x: string) => p.who(x).name))} {v.pay.who.length > 1 ? "pay" : "pays"} up</div><h2 style={{ fontSize: 28, lineHeight: 1.2, marginTop: 4 }}>{v.pay.text}</h2></div>}
      </div>
      <EndButtons onAgain={p.onAgain} onMore={p.onMore} onOther={p.onOther} style={{ position: "absolute", left: 0, right: 0, bottom: 34, justifyContent: "center" }} />
    </div>
  );
};
export default { ...game, Play } satisfies TvGame;
