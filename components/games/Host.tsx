"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Footprints, Lightbulb, Sofa, Timer, Users, X } from "lucide-react";
import { GAMES, gameInfo, keepOf, type GameInfo } from "@/lib/games/catalog";
import { COVERS, TV } from "./shelf";
import type { HostRoom, Person, Qr, TvGame } from "./types";
import { useRemote } from "./useRemote";
import { ask, useLatest, useRoom } from "./useRoom";
import "./games.css";

type Front = { game: string; how: boolean } | null;
const NOBODY: Person = { id: "", name: "Someone", photo: 0 };
const PER_ROW = 7;
/** Tells the hub this screen is still here. A timer would be slowed down in a window that is covered; an answer isn't. */
const here = () => void ask("host", { do: "here" });

const readFront = (): Front => {
  const q = new URLSearchParams(location.search);
  const game = q.get("g");
  return gameInfo(game) ? { game: game!, how: q.has("how") } : null;
};
const frontUrl = (f: Front) => (f ? `/games?g=${f.game}${f.how ? "&how" : ""}` : "/games");

/** Game Nights on a TV or desktop. The hub holds the room, so this can be reloaded, or opened on another screen, at any time. */
export default function Host({ houseName }: { houseName: string }) {
  const { room, lost } = useRoom<HostRoom>("as=host", here);
  const root = useRef<HTMLDivElement>(null);
  const [front, setFront] = useState<Front>(null);
  const [scale, setScale] = useState<{ k: number; x: number; y: number } | null>(null);
  const [sheet, setSheet] = useState<"quit" | "lights" | { person: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [qr, setQr] = useState<Qr | null>(null);
  const [ui, setUi] = useState<{ id: string; game: TvGame } | null>(null);

  const phase = room?.phase ?? null;
  const onNow = phase === "lobby" || phase === "playing" ? room!.game : null;
  const showing = onNow ?? front?.game ?? null;

  useEffect(() => {
    setFront(readFront());
    const fit = () => {
      const k = Math.min(innerWidth / 1280, innerHeight / 720);
      setScale({ k, x: (innerWidth - 1280 * k) / 2, y: (innerHeight - 720 * k) / 2 });
    };
    fit();
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, []);

  const code = room?.code ?? null;
  useEffect(() => {
    let live = true;
    setQr(null);
    if (code) fetch("/api/games/qr").then((r) => (r.ok ? r.json() : null)).then((q) => live && setQr(q), () => {});
    return () => { live = false; };
  }, [code]);

  // The hub was restarted during a game: it comes back with an empty room.
  const cut = useRef(false);
  useEffect(() => {
    if (lost && onNow) cut.current = true;
    if (lost || !cut.current) return;
    cut.current = false;
    if (!onNow) setNote("The hub was restarted, so that game is over. Pick one to start again.");
  }, [lost, onNow]);

  // One game's code at a time. A page can't unload what it has loaded, so opening a second game starts the page afresh.
  const loaded = useRef<string | null>(null);
  useEffect(() => {
    if (!showing) return;
    if (loaded.current && loaded.current !== showing) return location.replace(frontUrl({ game: showing, how: false }));
    loaded.current = showing;
    let live = true;
    TV[showing]().then((m) => live && setUi({ id: showing, game: m.default }), () => live && setNote("The game didn't load. Is the hub still on?"));
    return () => { live = false; };
  }, [showing]);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 5000);
    return () => clearTimeout(t);
  }, [note]);
  useEffect(() => { if (room?.oops) setNote("That round stopped working. Everyone is still in, so you can start again."); }, [room?.oops]);
  // Someone else's screen quit or went on.
  // Paused before this page was reloaded, or from another screen: the way to go on must be here too.
  useEffect(() => { setSheet((s) => (room?.paused ? "quit" : s === "quit" ? null : s)); }, [room?.paused]);
  useEffect(() => { if (phase !== "playing" || room?.finished) setSheet((s) => (s === "quit" ? null : s)); }, [phase, room?.finished]);

  const tell = async (body: Record<string, unknown>) => {
    const wrong = await ask("host", body);
    if (wrong) setNote(wrong);
    return !wrong;
  };
  const open = (f: Front) => { history.pushState(null, "", frontUrl(f)); setFront(f); };
  const toShelf = () => { if (location.search) history.replaceState(null, "", "/games"); setFront(null); };

  const back = useLatest(() => {
    if (sheet) {
      if (sheet === "quit") void tell({ do: "resume" });
      return setSheet(null);
    }
    if (phase === "playing" && !room!.finished) { void tell({ do: "pause" }); return setSheet("quit"); }
    if (phase === "lobby" && room!.players.length) return setSheet("quit");
    if (onNow) { toShelf(); return void tell({ do: "quit" }); }
    if (front?.how) return open({ game: front.game, how: false });
    if (front) return toShelf();
    location.assign("/");
  });
  useRemote(root, back, `${phase}|${room?.short}|${front?.game}|${front?.how}|${JSON.stringify(sheet)}|${ui?.id}`);

  // The Back button of a TV or browser: one spare step in the history while there is something to go back from.
  const deep = !!onNow || !!front || !!sheet;
  useEffect(() => {
    if (!deep) return;
    if (!history.state?.gn) history.pushState({ ...history.state, gn: true }, "", location.href);
    const onPop = () => { back(); setTimeout(() => { if (!history.state?.gn && document.querySelector("[data-deep]")) history.pushState({ gn: true }, "", location.href); }); };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, [deep, back]);

  const pick = useCallback(async (game: string) => { if (await ask("host", { do: "pick", game })) setNote("That game can't be opened now."); }, []);
  const who = (id: string) => room?.players.find((p) => p.id === id) ?? NOBODY;
  const info = gameInfo(showing);
  const G = ui && ui.id === showing ? ui.game : null;

  let page = null;
  if (!room) page = <div className="gn-shelf" style={{ position: "absolute", inset: 0 }} />;
  else if (showing && info) {
    if (!G) page = <div className="gn-shelf" style={{ position: "absolute", inset: 0 }} />;
    else if (phase === "playing" && room.short) {
      const n = keepOf(info), left = room.players.length;
      page = (
        <div className="gn-shelf" style={{ position: "absolute", inset: 0 }}>
          <Sheet title={`${room.short} has left`} text={`${info.name} needs ${n} ${n === 1 ? "player" : "players"}, so this game is over. ${left ? "Everyone else is still in: let more people join, or play something else." : "There's nobody left to play."}`}>
            <button className="gn-btn hot" data-first onClick={() => void tell({ do: "lobby" })}>Let more people join</button>
            <button className="gn-btn" onClick={() => { toShelf(); void tell({ do: "quit" }); }}>Another game</button>
          </Sheet>
        </div>
      );
    } else if (phase === "playing") {
      page = <G.Play room={room} view={room.view} qr={qr} who={who} act={(type, data) => void tell({ do: "act", type, data })} onAgain={() => void tell({ do: "start" })} onMore={() => void tell({ do: "lobby" })} onOther={() => { toShelf(); void tell({ do: "quit" }); }} />;
    } else if (phase === "lobby") {
      page = <G.Lobby people={room.players} qr={qr} min={info.min} max={info.max} onStart={(how) => void tell({ do: "start", how })} onTap={(p) => setSheet({ person: p.id })} />;
    } else if (front?.how) page = <G.How onStart={() => void pick(info.id)} />;
    else page = <G.Details onStart={() => void pick(info.id)} onHow={() => open({ game: info.id, how: true })} />;
  } else page = <Shelf room={room} houseName={houseName} onOpen={(id) => open({ game: id, how: false })} onLights={() => setSheet("lights")} onClose={back} />;

  const person = sheet && typeof sheet === "object" ? room?.players.find((p) => p.id === sheet.person) : undefined;
  return (
    <div className="gn gn-tv" data-deep={deep ? "" : undefined}>
      <div ref={root} className="gn-stage" style={scale ? { transform: `translate(${scale.x}px, ${scale.y}px) scale(${scale.k})` } : { visibility: "hidden" }}>
        {page}
        {showing && <button className="gn-quit" data-last onClick={back}><X size={18} strokeWidth={3} aria-hidden />{onNow ? "Quit" : "Back"}</button>}
        {sheet === "quit" && (
          <Sheet title={`Quit ${info?.name ?? "the game"}?`} text={`${phase === "playing" ? "The game is paused. If you quit, it ends for everyone." : "Everyone who joined is let out."} They scan a new code for the next game.`}>
            <button className="gn-btn hot" data-first onClick={back}>{phase === "playing" ? "Keep playing" : "Stay"}</button>
            <button className="gn-btn" onClick={() => { setSheet(null); toShelf(); void tell({ do: "quit" }); }}>Quit game</button>
          </Sheet>
        )}
        {sheet === "lights" && room && <Lights now={room.lights} onPick={(id) => { setSheet(null); void tell({ do: "lights", room: id }); }} />}
        {person && (
          <Sheet title={person.name} text={person.on ? "" : "Their phone isn't connected right now."}>
            {phase === "lobby" && <button className="gn-btn hot" data-first onClick={() => { setSheet(null); void tell({ do: "sit", id: person.id }); }}>{person.out ? "Let them play" : "Sit this one out"}</button>}
            <button className="gn-btn" onClick={() => { setSheet(null); void tell({ do: "remove", id: person.id }); }}>Remove from the room</button>
            <button className="gn-btn" onClick={back}>Close</button>
          </Sheet>
        )}
        {(note || lost) && (
          <div role="status" style={{ position: "absolute", left: "50%", bottom: 28, transform: "translateX(-50%)", zIndex: 30, padding: "14px 26px", borderRadius: 14, background: "#10292b", color: "#fff", fontSize: 22, whiteSpace: "nowrap" }}>
            {lost ? "Looking for the hub" : note}
          </div>
        )}
      </div>
    </div>
  );
}

function Sheet({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="gn-veil">
      <div className="gn-card" role="dialog" aria-label={title} data-modal>
        <h2 className="gn-title" style={{ fontSize: 42 }}>{title}</h2>
        {text && <p style={{ margin: "16px 0 0", fontSize: 23, lineHeight: 1.4 }}>{text}</p>}
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 18, marginTop: 30 }}>{children}</div>
      </div>
    </div>
  );
}

function Lights({ now, onPick }: { now: string | null; onPick: (id: string | null) => void }) {
  const [rooms, setRooms] = useState<{ id: string; name: string; lights: number }[] | null>(null);
  useEffect(() => { fetch("/api/games/lights").then((r) => (r.ok ? r.json() : { rooms: [] })).then((d) => setRooms(d.rooms), () => setRooms([])); }, []);
  return (
    <Sheet title="Lights that join in" text={rooms && !rooms.length ? "There are no plain lights the games may use." : "They blink at big moments, once a second at most, and go back to how they were."}>
      <button className={`gn-btn ${now === null ? "hot" : ""}`} data-first onClick={() => onPick(null)}>None</button>
      {rooms?.slice(0, 11).map((r) => <button key={r.id} className={`gn-btn ${now === r.id ? "hot" : ""}`} onClick={() => onPick(r.id)}>{r.name}</button>)}
    </Sheet>
  );
}

const FILTERS: { name: string; fits: (g: GameInfo) => boolean }[] = [
  { name: "All", fits: () => true },
  { name: "Just two", fits: (g) => g.min <= 2 },
  { name: "On the couch", fits: (g) => g.place === "couch" },
  { name: "On your feet", fits: (g) => g.place === "feet" },
  { name: "Under 15 min", fits: (g) => g.minutes < 15 },
];

function Shelf({ room, houseName, onOpen, onLights, onClose }: { room: HostRoom; houseName: string; onOpen: (id: string) => void; onLights: () => void; onClose: () => void }) {
  const [filter, setFilter] = useState(0);
  const games = GAMES.filter(FILTERS[filter].fits);
  const [at, setAt] = useState(games[0]?.id);
  const info = gameInfo(at) ?? games[0];
  // A filter that would hide nothing isn't worth a button.
  const filters = FILTERS.map((f, i) => ({ ...f, i, n: GAMES.filter(f.fits).length })).filter((f) => f.i === 0 || (f.n > 0 && f.n < GAMES.length));
  const rows: GameInfo[][] = [];
  for (let i = 0; i < games.length; i += PER_ROW) rows.push(games.slice(i, i + PER_ROW));
  while (rows.length < 2) rows.push([]);
  const chip = { padding: "9px 15px", borderRadius: 24, fontSize: 19, fontWeight: 800, whiteSpace: "nowrap" as const };
  return (
    <div className="gn-shelf" style={{ position: "absolute", inset: 0 }}>
      <div style={{ position: "absolute", left: 64, right: 64, top: 24, display: "flex", alignItems: "center", gap: 10 }}>
        <h1 className="gn-title" style={{ fontSize: 45, marginRight: "auto", whiteSpace: "nowrap" }}>Game Nights</h1>
        {filters.length > 1 && filters.map((f) => (
          <button key={f.name} aria-pressed={f.i === filter} onClick={() => setFilter(f.i)} style={{ ...chip, background: f.i === filter ? "#fff" : "#063f43", color: f.i === filter ? "#0b4f53" : "#fff" }}>{f.i ? f.name : `All ${GAMES.length}`}</button>
        ))}
        <button onClick={onLights} style={{ ...chip, background: "#063f43", display: "flex", gap: 8, alignItems: "center" }}><Lightbulb size={22} aria-hidden /> {room.lights ? "Lights join in" : "Lights"}</button>
        <button onClick={onClose} style={{ ...chip, background: "#063f43", display: "flex", gap: 8, alignItems: "center" }}><X size={22} aria-hidden /> Close</button>
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 78, height: 544, paddingTop: 14, overflow: "hidden" }}>
        {rows.map((row, y) => (
          <div className="gn-row" key={y}>
            <div className="gn-plank" />
            <div className="gn-boxes">
              {row.map((g, x) => {
                const c = COVERS[g.id];
                return (
                  <button key={g.id} className="gn-box" data-first={x + y === 0 ? "" : undefined} aria-label={`${g.name}, ${g.min} or more players`} onFocus={() => setAt(g.id)} onMouseEnter={() => setAt(g.id)} onClick={() => onOpen(g.id)}>
                    <span className="gn-cover" style={{ background: c.bg, color: c.ink }}>
                      <span className="gn-title" style={{ position: "absolute", left: 15, right: 6, top: 14, fontSize: 27 }}>{g.name}</span>
                      {c.art}
                    </span>
                    <span className="gn-label"><span><Users size={21} aria-hidden />{g.min}+</span>{g.place === "couch" ? <Sofa size={22} aria-label="On the couch" /> : <Footprints size={22} aria-label="On your feet" />}</span>
                  </button>
                );
              })}
            </div>
            {!row.length && y === 1 && (
              // eslint-disable-next-line @next/next/no-img-element
              <><img src="/games/plant.webp" alt="" width={150} height={150} style={{ position: "absolute", left: 74, bottom: 46 }} /><img src="/games/chess.webp" alt="" width={170} height={170} style={{ position: "absolute", left: 250, bottom: 12 }} /></>
            )}
          </div>
        ))}
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 72, padding: "0 64px", display: "flex", alignItems: "center", gap: 26, background: "#062f32", fontSize: 22, fontWeight: 800 }}>
        {info && <><span className="gn-title" style={{ fontSize: 31 }}>{info.name}</span><span>{info.line}</span><span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}><Timer size={26} aria-hidden />{info.minutes} minutes</span></>}
        <span className="sr-only">{houseName}</span>
      </div>
    </div>
  );
}
