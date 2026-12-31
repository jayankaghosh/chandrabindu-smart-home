"use client";

import { useEffect, useState } from "react";
import { AREAS, placeName, PLACES, SEEN, type Area } from "@/lib/games/woodsPlaces";
import type { Look } from "@/lib/games/woods";
import { Face, listNames } from "../Parts";
import { Pic } from "../Front";
import { Done, partyGame, Star, Time, type StageProps } from "../party";
import "./woods.css";

/** Which place the ghosts are at, by the hub's clock: 0.0 is the start of the first. It stands still while the game is held. */
function useHunt(on: boolean, v: any, skew: number, paused: boolean): number {
  const [at, set] = useState(-1);
  useEffect(() => {
    if (!on) return set(-1);
    if (paused) return;
    const read = () => set(Math.floor(((Date.now() - skew - v.t0) / v.pace) * 20) / 20), t = setInterval(read, 100);
    read();
    return () => clearInterval(t);
  }, [on, v.t0, v.pace, skew, paused]);
  return at;
}

function Spot({ id, z, gone, look, now, who }: { id: string; z: number; gone: boolean; look?: Look; now: number; who: StageProps["who"] }) {
  // `now` counts from the moment this place's turn comes.
  const lit = !!look && now >= 0 && now < 1, seen = !!look && now >= SEEN && look.who.length > 0;
  return (
    <span className={`wd-place ${gone ? "gone" : ""} ${lit ? "lit" : ""} ${seen ? "found" : ""}`} style={{ width: z + 16, height: z + 6 }}>
      <Pic src={`woods/${id}`} z={z} />
      {lit && <span className="wd-ghost"><Pic src="woods/ghost" z={96} /></span>}
      {seen && <span className="wd-who">{look.who.map((w) => <Face key={w.id} p={who(w.id)} size={58} style={{ boxShadow: `0 0 0 5px ${w.how === "ran" ? "#3dff9a" : "#ff2f4e"}` }} />)}</span>}
    </span>
  );
}

function Map({ v, who, now, dark }: { v: any; who: StageProps["who"]; now: number; dark: boolean }) {
  const each = v.places.length / 4, z = each > 4 ? 88 : each > 3 ? 118 : 150;
  return (
    <div className={`wd-map ${dark ? "wd-dark" : ""}`}>
      {(Object.keys(AREAS) as Area[]).map((a) => (
        <div key={a} className={`wd-area wd-${a}`} style={{ gridTemplateColumns: `repeat(${each > 4 ? 3 : each}, 1fr)` }}>
          <b>{AREAS[a].name}</b>
          {(v.places as string[]).filter((id) => PLACES.find((p) => p.id === id)!.area === a).map((id) => {
            const i = v.hunt.findIndex((h: Look) => h.at === id);
            return <Spot key={id} id={id} z={z} gone={!v.open.includes(id)} look={dark && i >= 0 ? v.hunt[i] : undefined} now={now - i} who={who} />;
          })}
        </div>
      ))}
    </div>
  );
}

/** What the TV says while the ghosts are about. */
function told(v: any, now: number, who: StageProps["who"]): string {
  if (now < 0) return "The fire goes out...";
  const i = Math.floor(now), look: Look | undefined = v.hunt[i];
  if (!look) return "And then it's quiet";
  const at = placeName(look.at), names = listNames(look.who.map((w) => who(w.id).name));
  if (now - i < SEEN) return `${at}...`;
  if (!look.who.length) return `${at}. Nobody.`;
  const got = look.who.filter((w) => w.how === "caught");
  return !got.length ? `${names} ${look.who.length > 1 ? "run" : "runs"} for it!` : `Got ${listNames(got.map((w) => who(w.id).name))}!`;
}

function Stage({ room, view: v, who, next }: StageProps) {
  const dark = v.step === "hunt", now = useHunt(dark, v, room.skew, room.paused);
  if (v.step === "ready") return <><div className="pp-mid"><Pic src="woods/fire" z={300} /><h1 style={{ fontSize: 60, maxWidth: 1050 }}>One of you is not a camper</h1><p style={{ fontSize: 28, margin: "14px 0 0", maxWidth: 900 }}>Your phone knows who you are. Look at it alone, and keep a straight face.</p></div>{next("Night falls")}</>;
  if (v.step === "over") {
    const camp = v.won === "camp", first = who(v.first);
    return <><div className="pp-mid"><Star p={first} size={150} /><div style={{ fontSize: 28, marginTop: 4 }}>was the ghost all along</div><h1 style={{ fontSize: 56, margin: "24px 0 8px" }}>{camp ? "The camp sees the sun!" : "The woods win"}</h1><p style={{ fontSize: 27, maxWidth: 980 }}>{camp ? `${listNames(v.left.map((id: string) => who(id).name))} made it through all ${v.nights} nights.` : v.camp ? "Half the camp is gone, and nobody is coming to look." : "Nobody is left by the fire."}</p></div>{next("The scores")}</>;
  }
  const got = (v.hunt as Look[]).flatMap((h) => h.who), caught = got.filter((w) => w.how === "caught"), ran = got.filter((w) => w.how === "ran");
  if (v.step === "dawn") return (
    <>
      <div className="pp-mid" style={{ gap: 20 }}>
        <span className="pp-tag">Morning {v.night} of {v.nights}</span>
        {caught.length > 0 && <div style={{ display: "flex", gap: 20 }}>{caught.map((w) => <Face key={w.id} p={who(w.id)} size={130} style={{ boxShadow: "0 0 0 8px #ff2f4e" }} />)}</div>}
        <h1 style={{ fontSize: 54, maxWidth: 1050, lineHeight: 1.15 }}>{caught.length ? `${listNames(caught.map((w) => who(w.id).name))} ${caught.length > 1 ? "are ghosts" : "is a ghost"} now` : "Everyone is still here"}</h1>
        {ran.length > 0 && <p style={{ fontSize: 27 }}>{listNames(ran.map((w) => who(w.id).name))} got away. That works only once.</p>}
        {v.clue && <div className="gg-card" style={{ padding: "18px 30px", display: "flex", alignItems: "center", gap: 18 }}><h2 style={{ fontSize: 29 }}>Something moved {AREAS[v.clue as Area].near}</h2></div>}
        <p style={{ fontSize: 26 }}>Caught: {v.caught.length}. The ghosts need {v.need}.</p>
      </div>
      {next(v.caught.length >= v.need || v.night >= v.nights ? "How it ends" : "Next night")}
    </>
  );
  return (
    <>
      <div style={{ position: "absolute", left: 60, right: 440, top: 18, height: 84, display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ fontSize: 24, lineHeight: 1.2 }}>Night {v.night} of {v.nights}{!dark && v.fog.length > 0 && `. The fog took ${v.fog.length} ${v.fog.length > 1 ? "places" : "place"}`}</div>
        <h1 role="status" style={{ fontSize: 42, lineHeight: 1.2, whiteSpace: "nowrap" }}>{dark ? told(v, now, who) : "Find a place to hide"}</h1>
      </div>
      <span className={dark ? "wd-dark" : ""} style={{ position: "absolute", right: 330, top: 8 }}><span className="wd-fire" style={{ display: "block" }}><Pic src="woods/fire" z={98} /></span></span>
      {!dark && <div style={{ position: "absolute", right: 170, top: 46 }}><Time room={room} /></div>}
      <Map v={v} who={who} now={now} dark={dark} />
      <div style={{ position: "absolute", left: 60, right: 390, bottom: 24, height: 84, display: "flex", alignItems: "center", gap: 20, fontSize: 25 }}>{dark ? `Caught so far: ${v.caught.length}. The ghosts need ${v.need}.` : <Done ids={v.players} done={v.done} who={who} />}</div>
      {!dark && next("Put out the fire")}
    </>
  );
}

export default partyGame({
  id: "woods", cls: "wd", Stage, lobby: "Who's camping?", flip: true,
  about: "Five nights by the fire, and one of you is a ghost. Hide well, trust nobody, and hope the footsteps go past.",
  level: { easy: "30 seconds to find a place.", hard: "15 seconds, then it's dark." },
  steps: [
    { t: "Look alone", d: "Your phone says if you are a camper or the ghost. Tell nobody.", pic: "party/phone" },
    { t: "Hide", d: "Every night, tap a place. Never the same one twice in a row.", pic: "woods/tent" },
    { t: "Listen", d: "The ghost looks behind a few. You can run once. After that, you're caught.", pic: "woods/ghost" },
    { t: "Switch sides", d: "Whoever is caught hunts too. Half the camp caught, and the woods win.", pic: "woods/fire" },
  ],
  foot: "The more of you, the more places to hide. Every morning a clue says where somebody was.",
});
