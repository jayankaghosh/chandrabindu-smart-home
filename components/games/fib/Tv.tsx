"use client";

import { Face, listNames } from "../Parts";
import { Pic } from "../Front";
import { Done, partyGame, Time, type StageProps } from "../party";
import "./fib.css";

function Stage({ room, view: v, who, next }: StageProps) {
  const ids = v.table.map((r: any) => r.id), n = v.options.length, tall = n > 6;
  return (
    <>
      <div style={{ position: "absolute", left: 48, top: 36, display: "flex", gap: 14 }}><span className="pp-tag">Question {v.n} of {v.of}</span>{v.step !== "show" && <Time room={room} size={24} />}</div>
      {v.step === "write" ? (
        <><Pic src="fib/front" z={400} style={{ position: "absolute", left: 40, top: 130 }} /><h1 style={{ position: "absolute", left: 480, right: 60, top: 130, height: 300, display: "flex", alignItems: "center", fontSize: 52, lineHeight: 1.2 }}>{v.q}</h1><div style={{ position: "absolute", left: 480, right: 60, top: 460 }}><p style={{ fontSize: 28, margin: "0 0 20px" }}>Pick a lie on your phone, or write your own. Make it believable.</p><div style={{ display: "flex" }}><Done ids={ids} done={v.wrote} who={who} /></div></div></>
      ) : (
        <><h1 style={{ position: "absolute", left: 60, right: 60, top: 92, height: 124, display: "flex", alignItems: "center", fontSize: v.q.length > 70 ? 36 : 42, lineHeight: 1.18 }}>{v.q}</h1>
          <div style={{ position: "absolute", left: 60, right: 60, top: 230, display: "grid", gridTemplateColumns: "1fr 1fr", gap: tall ? 10 : 14 }}>{v.options.map((o: any, i: number) => <div key={i} className={`gg-line ${o.true ? "on pp-pop" : ""}`} style={{ minHeight: tall ? 70 : 88, padding: "6px 18px" }}><span style={{ flex: 1, minWidth: 0 }}><span style={{ fontSize: o.text.length > 28 ? 23 : 28, display: "block" }}>{o.text}</span>{v.step === "show" && <span className="gg-cut" style={{ fontSize: 22, opacity: 0.9 }}>{o.true ? "The truth" : o.by.length ? `${listNames(o.by.map((x: string) => who(x).name))}'s lie` : "Our lie"}</span>}</span>{o.votes?.slice(0, 5).map((x: string) => <Face key={x} p={who(x)} size={tall ? 38 : 46} />)}</div>)}</div>
          <div style={{ position: "absolute", left: 60, bottom: 38 }}>{v.step === "vote" ? <Done ids={ids} done={v.voted} who={who} /> : <span className="pp-tag">Two for the truth, one for each person you fooled</span>}</div></>
      )}
      {next(v.step === "write" ? "Go on" : v.step === "vote" ? "Show the truth" : "Next")}
    </>
  );
}
export default partyGame({
  id: "fib", cls: "fb", Stage, lobby: "Liars wanted",
  about: "A question whose true answer sounds made up. Hide it among your own lies, and see who falls for what.",
  adult: "True facts about sex. Yes, really.",
  steps: [
    { t: "A strange question", d: "The answer is true, and hard to believe.", pic: "party/eyes" },
    { t: "Pick a lie", d: "Two are ready on your phone. Or write a better one.", pic: "fib/front" },
    { t: "Find the truth", d: "All the answers go up on the TV. Which one is real?", pic: "party/phone" },
    { t: "Fool your friends", d: "Two points for the truth. One for everyone who believes your lie.", pic: "party/stars" },
  ],
  foot: "Five questions. If you already know the answer, keep a straight face and lie anyway.",
});
