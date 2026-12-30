"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Heart } from "lucide-react";
import { Clock, Face } from "../Parts";
import { buzz } from "../Front";
import type { PhoneGame } from "../types";
import "./photo.css";

/** What the room takes (MAX_PHOTO in room.ts), and long enough for a TV. */
const MOST = 290_000, LONG = 860;
const LATE_MS = 9_000;

async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, LONG / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    for (const q of [0.78, 0.6, 0.4]) {
      const out = c.toDataURL("image/jpeg", q);
      if (out.length < MOST) return out;
    }
    throw new Error("too big");
  } finally {
    URL.revokeObjectURL(url);
  }
}

const Phone: PhoneGame = ({ room, view: v, me, who, act }) => {
  const [shot, setShot] = useState<string | null>(null);
  const [words, setWords] = useState("");
  const [wrong, setWrong] = useState("");
  const [sending, setSending] = useState(false);
  const camera = useRef<HTMLInputElement>(null), gallery = useRef<HTMLInputElement>(null);
  useEffect(() => { setShot(null); setWords(""); setWrong(""); setSending(false); if (v.step === "hunt") buzz([120, 60, 120]); }, [v.round, v.step]);
  // It is in only when the hub says so.
  const sent = v.mine?.photo ?? null;
  useEffect(() => { if (sent) { setSending(false); setShot(null); buzz(60); } }, [sent]);
  useEffect(() => {
    if (!sending) return;
    const t = setTimeout(() => { setSending(false); setWrong("It didn't go through. Send it again."); }, LATE_MS);
    return () => clearTimeout(t);
  }, [sending]);

  const took = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try { setShot(await shrink(f)); setWrong(""); } catch { setWrong("That photo didn't open. Try another one."); }
  };

  if (v.step === "hunt") {
    const pic = shot ?? (sent ? `/api/games/photo/${sent}` : null), done = !shot && !!sent;
    return (
      <div className="gn ggp ph php">
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={took} />
        <input ref={gallery} type="file" accept="image/*" hidden onChange={took} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14 }}><h1 style={{ fontSize: 25 }}>{v.prompt}</h1><span className="big" style={{ fontSize: 32 }}><Clock endsAt={room.endsAt} /></span></div>
        {v.twist && <p style={{ marginTop: 10 }}><b style={{ display: "inline-block", background: "#fff", padding: "4px 10px" }}>{v.twist}</b></p>}
        {pic ? (
          <div className="ph-pol" style={{ margin: "22px auto 0", width: "min(300px, 84%)", transform: "rotate(-2deg)" }}><div className="im" style={{ height: "min(230px, 30vh)", backgroundImage: `url("${pic}")` }} /><div className="big" style={{ minHeight: 26 }}>{done ? v.mine.words : words}</div></div>
        ) : (
          <button onClick={() => camera.current?.click()} style={{ flex: 1, margin: "22px 0 18px", minHeight: 220, border: "4px dashed #08263a", background: "#ffe88f", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14 }}><Camera size={92} aria-hidden /><span className="big" style={{ fontSize: 28 }}>Found it!</span><span style={{ fontSize: 18 }}>Tap to take the photo</span></button>
        )}
        {shot && <label style={{ marginTop: 20, fontSize: 18 }}>Add a few words<input type="text" value={words} maxLength={28} autoComplete="off" onChange={(e) => setWords(e.target.value)} style={{ marginTop: 6 }} /></label>}
        <p role="status" style={{ textAlign: "center", marginTop: 14 }}>{wrong || (done ? "It's in. Nobody can see it yet." : "")}</p>
        {pic && <div style={{ flex: 1, minHeight: 10 }} />}
        {shot && <button className="gg-act" disabled={sending} onClick={() => { setSending(true); setWrong(""); act("snap", { photo: shot, words }); }}>{sending ? "Sending" : "Send it to the TV"}</button>}
        <div style={{ display: "flex", gap: 12, marginTop: 12 }}>{pic && <button className="gg-act soft" style={{ flex: 1, padding: "0 8px", font: "800 18px Nunito" }} onClick={() => camera.current?.click()}>Take again</button>}<button className="gg-act soft" style={{ flex: 1, padding: "0 8px", font: "800 18px Nunito" }} onClick={() => gallery.current?.click()}>From gallery</button></div>
      </div>
    );
  }
  if (v.step === "vote") {
    return (
      <div className="gn ggp ph php wall">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, background: "#ffd84d", padding: "12px 14px" }}><h1 style={{ fontSize: 23 }}>{v.vote ? "Vote's in" : "Which is the best?"}</h1><span className="big" style={{ fontSize: 28 }}><Clock endsAt={room.endsAt} /></span></div>
        <div style={{ display: "grid", gridTemplateColumns: v.shots.length > 2 ? "1fr 1fr" : "1fr", gap: 16, marginTop: 18 }}>
          {v.shots.map((x: { id: string; photo: string; words: string }) => (
            <button key={x.id} className="ph-pol php-vote" aria-pressed={v.vote === x.id} aria-label={`Vote for ${who(x.id).name}${x.words ? `, ${x.words}` : ""}`} onClick={() => { buzz(30); act("vote", x.id); }}>
              <div className="im" style={{ height: v.shots.length > 2 ? 130 : 200, backgroundImage: `url("/api/games/photo/${x.photo}")` }} />
              <div className="big" style={{ fontSize: 19 }}>{x.words || who(x.id).name}</div>
              <Heart size={28} color="#e0263c" fill={v.vote === x.id ? "#e0263c" : "none"} aria-hidden style={{ margin: "6px auto 0", display: "block" }} />
            </button>
          ))}
        </div>
      </div>
    );
  }
  const [title, text] = v.step === "end" ? [v.place === 1 ? "You win!" : `${v.score} hearts`, "Look at the TV for the best of the night."]
    : !v.mine ? ["Better luck next round", "Look at the TV."] : [v.hearts === 1 ? "One heart" : v.hearts ? `${v.hearts} hearts` : "No hearts", v.hearts ? `That makes ${v.score}.` : "They just don't get your art."];
  return <div className="gn ggp ph php" style={{ alignItems: "center", justifyContent: "center", textAlign: "center", gap: 18 }}><Face p={me} size={150} style={{ boxShadow: "0 0 0 8px #fff" }} /><h1 role="status" style={{ fontSize: 38 }}>{title}</h1><p>{text}</p></div>;
};
export default Phone;
