"use client";

import { useEffect, useState } from "react";
import { AREAS, placeName, PLACES, type Area } from "@/lib/games/woodsPlaces";
import { Clock, listNames } from "../Parts";
import { buzz, Pic } from "../Front";
import { EndPhone, Head, Mid, Sheet } from "../party";
import type { PhoneGame } from "../types";
import "./woods.css";

/** Who you are, only while a finger is on it. */
function Peek({ ghost }: { ghost: boolean }) {
  const [on, set] = useState(false), show = () => set(true), hide = () => set(false);
  return (
    <button className="wd-peek" onPointerDown={show} onPointerUp={hide} onPointerLeave={hide} onPointerCancel={hide} onContextMenu={(e) => e.preventDefault()} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && show()} onKeyUp={hide} onBlur={hide}>
      {on ? <><Pic src={ghost ? "woods/ghost" : "woods/tent"} z={150} /><span className="big" style={{ fontSize: 28 }}>{ghost ? "You are the ghost" : "You're a camper"}</span><span style={{ fontSize: 18 }}>{ghost ? "Tap where to look each night. Act scared." : "Hide each night. One of the others is a ghost."}</span></> : <><Pic src="party/eyes" z={130} />Hold here to see who you are</>}
    </button>
  );
}

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const hiding = v.step === "hide";
  useEffect(() => { if (hiding) buzz(60); }, [hiding, v.night]);
  if (v.step === "end") return <EndPhone {...{ id: "woods", cls: "wd", room, view: v, me, who }} />;
  const score = `You have ${v.score} ${v.score === 1 ? "point" : "points"}`;
  if (v.step === "ready") return <Sheet cls="wd"><Head p={me} t="Is anyone looking?" s="Turn your phone away from the others" /><Peek ghost={v.ghost} /></Sheet>;
  if (hiding) {
    const picks: string[] = v.picks, open: string[] = v.open, left = v.looks - picks.length, others = v.ghosts.filter((id: string) => id !== me.id);
    return (
      <Sheet cls="wd">
        <Head p={me} t={v.ghost ? (left > 0 ? `Look in ${left} ${picks.length ? "more" : left > 1 ? "places" : "place"}` : "That's where you'll look") : picks.length ? `Hiding: ${placeName(picks[0])}` : "Where will you hide?"} s={<><Clock endsAt={room.endsAt} />{others.length > 0 ? ` · with ${listNames(others.map((id: string) => who(id).name))}` : v.ghost ? "" : ` · ${v.escapes ? "you can run once" : "no more running"}`}</>} />
        <div style={{ overflowY: "auto", flex: 1, minHeight: 0 }}>
          {(Object.keys(AREAS) as Area[]).map((a) => {
            const here = PLACES.filter((p) => p.area === a && open.includes(p.id));
            return here.length > 0 && <section key={a}><h2 style={{ fontSize: 16, fontFamily: "var(--body)" }}>{AREAS[a].name}</h2><div className="wd-spots">{here.map((p) => <button key={p.id} className={`wd-${a}`} aria-pressed={picks.includes(p.id)} disabled={p.id === v.before || v.taken.includes(p.id)} onClick={() => { buzz(30); act("tap", p.id); }}><Pic src={`woods/${p.id}`} z={52} />{p.name}</button>)}</div></section>;
          })}
        </div>
      </Sheet>
    );
  }
  if (v.step === "dawn") {
    const m = v.met, [t, d, pic] = m?.how === "caught" ? ["They got you", `${placeName(m.at)} was a bad idea. You're a ghost now: tonight you hunt too.`, "woods/ghost"]
      : m ? ["You got away!", `They found you at the ${placeName(m.at).toLowerCase()} and you ran. Next time there's no running.`, "woods/fire"]
      : v.ghost ? ["Morning already", "Listen to the clue. Somebody is still out there.", "woods/fire"] : ["You made it", "Nobody looked where you were. You can't use that place tonight.", "woods/fire"];
    // A ghost nobody knows of mustn't be told apart over a shoulder: same page, same picture.
    return <Sheet cls="wd"><Head p={me} t={t} s={score} /><Mid><Pic src={pic} z={190} /><p style={{ fontSize: 21 }}>{d}</p></Mid></Sheet>;
  }
  if (v.step === "over") { const mine = (v.won === "ghosts") === v.ghost; return <Sheet cls="wd"><Head p={me} t={mine ? "Your side wins!" : "Your side lost"} s={score} /><Mid><Pic src={v.won === "ghosts" ? "woods/ghost" : "woods/fire"} z={210} /></Mid></Sheet>; }
  return <Sheet cls="wd"><Head p={me} t="Eyes on the TV" s="Not a sound" /><Mid><Pic src="party/eyes" z={200} /><p style={{ fontSize: 21 }}>Listen for footsteps.</p></Mid></Sheet>;
};
export default Phone;
