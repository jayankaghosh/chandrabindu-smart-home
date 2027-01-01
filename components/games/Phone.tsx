"use client";

import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { appLink, appPhone } from "@/lib/games/appLink";
import { gameInfo, keepOf, secure } from "@/lib/games/catalog";
import { Face } from "./Parts";
import { PHONE } from "./shelf";
import type { Person, PhoneRoom } from "./types";
import { ask, useRoom } from "./useRoom";
import "./games.css";

const KEEP = "gn-me";
type Me = { name: string; photo: string | null };
const NOBODY: Person = { id: "", name: "Someone", photo: 0 };
const WAVES = [["laugh", "😂", "Laugh"], ["clap", "👏", "Clap"], ["heart", "❤️", "Heart"], ["party", "🥳", "Party"]] as const;

const recall = (): Me | null => {
  try {
    const m = JSON.parse(localStorage.getItem(KEEP) ?? "null");
    return m && typeof m.name === "string" ? { name: m.name, photo: typeof m.photo === "string" ? m.photo : null } : null;
  } catch {
    return null;
  }
};
const remember = (m: Me) => { try { localStorage.setItem(KEEP, JSON.stringify(m)); } catch { /* private browsing: they type it again next time */ } };

/** The middle of the photo as a small square JPEG, about 20 KB: all the hub and the TV ever have to hold. */
async function smaller(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight), z = 360;
    const c = document.createElement("canvas");
    c.width = c.height = z;
    c.getContext("2d")!.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, z, z);
    return c.toDataURL("image/jpeg", 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Android opened this page again because the app isn't on the phone. */
const noApp = () => new URLSearchParams(location.search).get("web") === "1";

/** Game Nights on a phone: any browser on the home Wi-Fi, no app and no account. Each game has its own code to scan. */
export default function Phone() {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => setCode(new URLSearchParams(location.search).get("c") ?? ""), []);
  if (code === null) return null;
  return <Joined key={code} code={code} onCode={(c) => { history.replaceState(null, "", `/play?c=${c}${noApp() ? "&web=1" : ""}`); setCode(c); }} />;
}

function Joined({ code, onCode }: { code: string; onCode: (c: string) => void }) {
  const { room, lost, again } = useRoom<PhoneRoom>(`c=${encodeURIComponent(code)}`);
  const [editing, setEditing] = useState(false);
  const [left, setLeft] = useState<"bye" | "young" | null>(null);
  const [leaving, setLeaving] = useState(false);
  /** The game this phone was in when it last heard from the hub, to say what became of it. */
  const [was, setWas] = useState<{ name: string; finished: boolean; begun: boolean } | null>(null);
  useEffect(() => {
    const name = gameInfo(room?.game)?.name;
    if (room?.me && name) setWas({ name, finished: room.finished, begun: room.phase === "playing" });
  }, [room]);
  const [longLost, setLongLost] = useState(false);
  useEffect(() => {
    setLongLost(false);
    if (!lost) return;
    const t = setTimeout(() => setLongLost(true), 8_000);
    return () => clearTimeout(t);
  }, [lost]);

  // One game's code at a time: a phone that has loaded one game starts afresh for the next.
  const loaded = useRef<string | null>(null);
  const game = room?.phase === "playing" && room.playing ? room.game : null;
  useEffect(() => {
    if (!game) return;
    if (loaded.current && loaded.current !== game) location.reload();
    loaded.current = game;
  }, [game]);

  const needs = (() => { const g = gameInfo(room?.game), n = g ? keepOf(g) : 0; return `${g?.name} needs ${n} ${n === 1 ? "player" : "players"}`; })();
  const act = (type: string, data?: unknown) => void ask("act", { type, data });
  const red = room?.adult ? " gn-adult" : "";
  const shell = (body: React.ReactNode) => <main className={`gn gn-room${red}`}><div className="gn-phone">{body}</div></main>;
  const say = (title: string, text: string, more?: React.ReactNode) => shell(<><div className="gn-grow" /><h1 className="gn-title" role="status">{title}</h1><p style={{ marginTop: 14 }}>{text}</p><div className="gn-grow" />{more}</>);
  const gone = longLost ? "The hub may have been switched off, and the game with it. Once it's back, scan the new code on the TV to carry on." : "Is this phone on the home Wi-Fi? We'll keep trying.";

  const leave = async (why: "bye" | "young" = "bye") => { if (!(await ask("act", { type: "leave" }))) setLeft(why); setLeaving(false); };
  if (left) return say(left === "young" ? "Not this one, then" : "Thanks for playing", left === "young" ? "You're out of this game. Ask for one that everyone can play next." : "See you in the next one.", <button className="gn-go" onClick={() => { setLeft(null); setWas(null); again(); }}>Join again</button>);
  if (!room) return lost ? say("Can't find the hub", gone) : say("One moment", "Finding the game");
  if (!room.me && !room.codeOk) {
    const entry = <CodeEntry wrong={!was && !!code} onCode={onCode} />;
    if (was?.finished) return say("That's a wrap", `${was.name} is over. Thanks for playing! For the next game, scan the new code on the TV.`, entry);
    if (was) return say("Oops, the game has closed", `${was.name} was closed on the TV${was.begun ? ", so this round doesn't count" : ""}. To carry on, scan the new code there.`, entry);
    return say(code ? "That game is over" : "Join a game", room.game ? "Scan the code on the TV with your camera, or type it here." : "Pick a game on the TV first. Then scan the code it shows, or type it here.", entry);
  }
  if (!room.me && was) return say("You're out of the game", "The TV took you off the list. If that was a mistake, just join again.", <button className="gn-go" onClick={() => setWas(null)}>Join again</button>);
  const safe = typeof location === "undefined" ? "" : secure(location.origin);
  if (gameInfo(room.game)?.mic && !window.isSecureContext && safe !== location.origin) {
    // The app shows pages of the address it knows, and that one has no microphone.
    if (navigator.userAgent.includes("ChandrabinduApp")) return say("This one needs your voice", "The app can't use the microphone here. Scan the code on the TV with your phone's camera instead.");
    return say("This one needs your voice", "A phone only lends its microphone to a secure page. It will warn you once that the hub isn't known to it. On an iPhone tap Show Details, then visit this website. On Android tap Advanced, then Proceed.", <a className="gn-go" href={`${safe}/play?c=${code}`} style={{ display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none" }}>Open the secure page</a>);
  }
  if (!room.me || editing) return shell(<Join room={room} code={code} onIn={() => { setEditing(false); again(); }} />);

  const me = room.me;
  const who = (id: string) => room.players.find((p) => p.id === id) ?? NOBODY;
  const Game = game ? PHONE[game] : null;
  const hold = lost ? [longLost ? "Oops, the hub is gone" : "Reconnecting", gone] : room.away ? ["The TV has gone quiet", "If it isn't back in a few seconds, the game closes."] : room.paused ? ["Paused", "The TV has the remote. Breathe."] : null;
  if (Game && room.view) {
    return (
      <div className={red || undefined}>
        <Game room={room} view={room.view} me={me} who={who} act={act} />
        <div className="gn"><button className="gn-leave" onClick={() => setLeaving(true)}><span>Leave</span></button></div>
        {leaving && (
          <div className="gn gn-veil" role="dialog" aria-label="Leave the game?" style={{ position: "fixed" }}>
            <div className="gn-phone" style={{ minHeight: 0, flex: 1, textAlign: "center" }}>
              <h2 className="gn-title" style={{ fontSize: 34 }}>Leave the game?</h2>
              <p style={{ margin: "12px 0 26px" }}>{room.endsIt ? `${needs}, so this ends it for everyone.` : "The others play on without you."}</p>
              <button className="gn-go" onClick={() => setLeaving(false)}>Keep playing</button>
              <button className="gn-soft" style={{ marginTop: 14 }} onClick={() => void leave()}>Leave</button>
            </div>
          </div>
        )}
        {hold && (
          <div className="gn gn-veil" role="status" style={{ position: "fixed" }}><div style={{ padding: 30, textAlign: "center" }}><h2 className="gn-title" style={{ fontSize: 38 }}>{hold[0]}</h2><p style={{ fontSize: 19, marginTop: 12 }}>{hold[1]}</p></div></div>
        )}
      </div>
    );
  }
  if (hold) return say(hold[0], hold[1]);
  if (room.short) return say(`${room.short} has left`, `${needs}, so this game is over. Stay here if you're up for another: it starts from the TV.`, <button className="gn-soft" onClick={() => void leave()}>Leave</button>);

  const name = gameInfo(room.game)?.name;
  if (room.asks) {
    return say("This is an 18+ game", `${name} is being played with its adult cards: sex, flirting and dirty jokes. Are you 18 or older?`, (
      <>
        <button className="gn-go" onClick={() => act("grown")}>Yes, I&apos;m 18 or older</button>
        <button className="gn-soft" style={{ marginTop: 14 }} onClick={() => void leave("young")}>No, leave me out</button>
      </>
    ));
  }
  const [title, text] =
    room.phase === "playing" ? ["Next round is yours", `${name} has already started. Watch the TV, you're in after this.`]
    : room.phase === "lobby" && !room.playing ? ["You're up next", `${name} is full, so you sit this one out. Heckling is allowed.`]
    : [`You're in, ${me.name}`, `${room.adult ? "It's an 18+ game. " : ""}Look up at the TV. ${name} starts from there.`];
  return shell(
    <>
      <h1 className="gn-title">{title}</h1>
      <p style={{ marginTop: 12 }}>{text}</p>
      <div style={{ marginTop: 30, display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 16 }}>
        {room.players.slice(0, 12).map((p) => (
          <div key={p.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, minWidth: 0 }}>
            <Face p={p} size={84} style={{ boxShadow: `0 0 0 4px ${p.id === me.id ? "#ff5a36" : "#fff"}` }} />
            <span style={{ maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 18 }}>{p.id === me.id ? "You" : p.name}</span>
          </div>
        ))}
      </div>
      <div className="gn-grow" />
      <p style={{ marginBottom: 12 }}>Say hello on the TV</p>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        {WAVES.map(([what, face, label]) => <button key={what} aria-label={label} onClick={() => act("wave", what)} style={{ width: 72, height: 72, borderRadius: 20, background: "#0a5559", fontSize: 38, lineHeight: 1 }}>{face}</button>)}
      </div>
      <div style={{ display: "flex", gap: 12, marginTop: 20 }}>
        <button className="gn-soft" style={{ flex: 1 }} onClick={() => setEditing(true)}>Edit me</button>
        <button className="gn-soft" style={{ flex: 1 }} onClick={() => void leave()}>Leave</button>
      </div>
    </>,
  );
}

/** For a phone whose camera can't read the code. */
function CodeEntry({ wrong, onCode }: { wrong: boolean; onCode: (c: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (text.length === 4) onCode(text); }}>
      <label style={{ display: "block", fontSize: 18 }}>{wrong ? "That code isn't on the TV now. Type the new one" : "Or type the code from the TV"}
        <input type="text" inputMode="numeric" autoComplete="off" maxLength={4} value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, ""))} style={{ margin: "8px 0 16px", textAlign: "center", fontSize: 28, letterSpacing: 8 }} />
      </label>
      <button className="gn-go" disabled={text.length !== 4}>Next</button>
    </form>
  );
}

function Join({ room, code, onIn }: { room: PhoneRoom; code: string; onIn: () => void }) {
  const [known, setKnown] = useState<Me | null>(null);
  const [name, setName] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const m = recall();
    if (m) { setKnown(m); setName(m.name); setPhoto(m.photo); }
  }, []);

  const go = async () => {
    setBusy(true);
    setWrong(null);
    const bad = await ask("join", { name, photo: photo ?? undefined, code });
    setBusy(false);
    if (bad) { setKnown(null); return setWrong(bad); }
    remember({ name: name.trim(), photo });
    onIn();
  };
  const pick = () => file.current?.click();
  const title = known ? `Welcome back, ${known.name}` : room.game ? `Join ${gameInfo(room.game)?.name}` : "Join the game night";
  return (
    <form style={{ display: "contents" }} onSubmit={(e) => { e.preventDefault(); void go(); }}>
      <h1 className="gn-title">{title}</h1>
      <input ref={file} type="file" accept="image/*" capture="user" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        try { setPhoto(await smaller(f)); setWrong(null); } catch { setWrong("That photo didn't open. Try another one."); }
      }} />
      <button type="button" onClick={pick} aria-label={photo ? "Take a new selfie" : "Take a selfie"} style={{ margin: "28px auto 0", width: 220, height: 220, flex: "none", borderRadius: "50%", border: "7px solid #fff", background: photo ? `#35a9a3 url("${photo}") center / cover` : "#35a9a3", display: "flex", alignItems: "center", justifyContent: "center" }}>
        {!photo && <Camera size={76} aria-hidden />}
      </button>
      <button type="button" className="gn-soft" onClick={pick} style={{ margin: "-26px auto 0", position: "relative" }}>{photo ? "New selfie" : "Take a selfie"}</button>
      <p style={{ marginTop: 14 }}>{photo ? (known ? "Still look like this?" : "That'll do nicely.") : "Silly faces look best on the TV."}</p>
      {known ? (
        <button type="button" className="gn-soft" style={{ margin: "18px auto 0" }} onClick={() => setKnown(null)}>Change name</button>
      ) : (
        <label style={{ display: "block", marginTop: 26, fontSize: 18 }}>Your name
          <input type="text" value={name} maxLength={16} autoComplete="given-name" placeholder="What should we call you?" onChange={(e) => setName(e.target.value)} style={{ marginTop: 8 }} />
        </label>
      )}
      {wrong && <p role="alert" style={{ marginTop: 14, padding: "12px 14px", borderRadius: 12, background: "#fff", color: "#9b1c06" }}>{wrong}</p>}
      <div className="gn-grow" />
      <button className="gn-go" disabled={busy || !name.trim()}>{known ? `Join as ${known.name}` : room.me ? "Save" : "Join the game"}</button>
      {!room.me && !gameInfo(room.game)?.mic && <OpenInApp code={code} />}
    </form>
  );
}

/** The same game in the Chandrabindu app, if this phone has it. Only ever drawn once the hub has answered, so the browser can be asked right away. */
function OpenInApp({ code }: { code: string }) {
  const [phone] = useState(() => appPhone(navigator.userAgent, navigator.maxTouchPoints));
  const [stayed, setStayed] = useState(noApp);
  const wait = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    // The app did open, even if the phone asked first and that took a while.
    const went = () => { if (document.hidden) { clearTimeout(wait.current); setStayed(noApp()); } };
    const goes = () => clearTimeout(wait.current);
    document.addEventListener("visibilitychange", went);
    window.addEventListener("pagehide", goes);
    return () => { goes(); document.removeEventListener("visibilitychange", went); window.removeEventListener("pagehide", goes); };
  }, []);
  if (!phone) return null;
  if (stayed) return <p role="status" className="gn-app">The app didn&apos;t open. Carry on here.</p>;
  return (
    <button type="button" className="gn-soft gn-app" onClick={() => {
      // An iPhone doesn't say when there is no such app: this page is simply still here.
      if (phone === "iphone") { clearTimeout(wait.current); wait.current = setTimeout(() => setStayed(true), 1600); }
      location.href = appLink(phone, location.origin, code);
    }}>Open in the app</button>
  );
}
