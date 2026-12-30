"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Delete, Footprints, Lightbulb, Search, SlidersHorizontal, Sofa, Timer, Users, X } from "lucide-react";
import { ASKS, GAMES, findGames, gameInfo, keepOf, picked, playersText, suits, type GameInfo, type Wants } from "@/lib/games/catalog";
import { Art, COVERS, TV } from "./shelf";
import type { HostRoom, Person, Qr, TvGame } from "./types";
import { useRemote } from "./useRemote";
import { ask, useLatest, useRoom } from "./useRoom";
import "./games.css";

type Front = { game: string; how: boolean } | null;
const NOBODY: Person = { id: "", name: "Someone", photo: 0 };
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
  /** What is looked for on the shelf. null: not searching. */
  const [search, setSearch] = useState<string | null>(null);
  /** The answers to the filters, and whether they are being asked. */
  const [wants, setWants] = useState<Wants>({});
  const [sifting, setSifting] = useState(false);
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
    if (search !== null) return setSearch(null);
    if (sifting) return setSifting(false);
    location.assign("/");
  });
  useRemote(root, back, `${phase}|${room?.short}|${front?.game}|${front?.how}|${JSON.stringify(sheet)}|${ui?.id}|${search !== null}|${sifting}`);

  // The Back button of a TV or browser: one spare step in the history while there is something to go back from.
  const deep = !!onNow || !!front || !!sheet || search !== null || sifting;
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
  } else if (search !== null) page = <Find search={search} onSearch={setSearch} onOpen={(id) => { setSearch(null); open({ game: id, how: false }); }} onClose={back} />;
  else if (sifting) page = <Sift wants={wants} onWants={setWants} onClose={back} />;
  else page = <Shelf room={room} houseName={houseName} wants={wants} onWants={setWants} onSift={() => setSifting(true)} onSearch={setSearch} onOpen={(id) => open({ game: id, how: false })} onLights={() => setSheet("lights")} onClose={back} />;

  const person = sheet && typeof sheet === "object" ? room?.players.find((p) => p.id === sheet.person) : undefined;
  return (
    <div className="gn gn-tv" data-deep={deep ? "" : undefined}>
      <div ref={root} className="gn-stage" style={scale ? { transform: `translate(${scale.x}px, ${scale.y}px) scale(${scale.k})`, "--bx": `${scale.x / scale.k}px`, "--by": `${scale.y / scale.k}px`, "--k": scale.k } as CSSProperties : { visibility: "hidden" }}>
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

/** The highlighted game's own place, behind everything. Drawing it is the slowest thing a TV does here, so it waits until
    the arrows have rested on a game. */
function Scenes({ id }: { id: string }) {
  const [now, setNow] = useState(id);
  useEffect(() => { const t = setTimeout(() => setNow(id), 600); return () => clearTimeout(t); }, [id]);
  return <div className="gn-scene"><div style={{ position: "absolute", inset: 0, background: COVERS[now].scene }}>{COVERS[now].pic}</div><div className="gn-shade" /></div>;
}

function Box({ g, first, onFocus, onOpen }: { g: GameInfo; first: boolean; onFocus?: () => void; onOpen: (id: string) => void }) {
  const c = COVERS[g.id];
  return (
    <button className="gn-box" data-first={first ? "" : undefined} aria-label={`${g.name}, ${playersText(g)}`} onFocus={onFocus} onMouseEnter={(e) => e.currentTarget.focus({ preventScroll: true })} onClick={() => onOpen(g.id)}>
      <span className="gn-cover" style={{ background: c.bg, color: c.ink }}>
        <span className="gn-title" style={{ position: "absolute", left: 14, right: 6, top: 11, fontSize: 24 }}>{g.name}</span>
        <Art id={g.id} />
      </span>
    </button>
  );
}

const count = (n: number) => `${n} ${n === 1 ? "game" : "games"}`;
const chip = { padding: "9px 17px", borderRadius: 24, fontSize: 20, fontWeight: 800, whiteSpace: "nowrap", display: "flex", gap: 8, alignItems: "center", background: "#000a" } as const;

/** Letters and digits typed on a real keyboard. */
function useTyping(search: string | null, onSearch: (s: string | null) => void) {
  const type = useLatest((e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("[data-modal]")) return;
    if (e.key === "Backspace" && search !== null) onSearch(search ? search.slice(0, -1) : null);
    else if (/^[a-z0-9]$/i.test(e.key) || (e.key === " " && search)) onSearch((search ?? "") + e.key.toLowerCase());
    else return;
    e.preventDefault();
    // Enter opens the first one found.
    setTimeout(() => document.querySelector<HTMLElement>(".gn-found .gn-box")?.focus());
  });
  useEffect(() => { addEventListener("keydown", type); return () => removeEventListener("keydown", type); }, [type]);
}

/** Search, on a page of its own: letters for a remote on the left, what they find on the right. A real keyboard just types. */
function Find({ search, onSearch, onOpen, onClose }: { search: string; onSearch: (s: string | null) => void; onOpen: (id: string) => void; onClose: () => void }) {
  useTyping(search, onSearch);
  const games = search ? findGames(search) : [];
  return (
    <div className="gn-bleed gn-pop">
      <Top title="Find a game" onClose={onClose} />
      <div style={{ position: "absolute", left: 64, top: 128, width: 600 }}>
        <div role="status" className="gn-typed gn-title">{search ? <span>{search}</span> : <span style={{ opacity: 0.7 }}>Type a name</span>}</div>
        <div className="gn-keys">
          {[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((l, i) => <button key={l} data-first={i ? undefined : ""} onClick={() => onSearch(search + l.toLowerCase())}>{l}</button>)}
          <button aria-label="Delete the last letter" onClick={() => onSearch(search.slice(0, -1))}><Delete size={30} aria-hidden /></button>
        </div>
      </div>
      <div style={{ position: "absolute", left: 720, right: 64, top: 128, bottom: 0 }}>
        <h2 className="gn-title" style={{ fontSize: 34, height: 58 }}>{!search ? "What you find shows up here" : games.length ? count(games.length) : "No game like that"}</h2>
        <div className="gn-found">{games.map((g) => <Box key={g.id} g={g} first={false} onOpen={onOpen} />)}</div>
      </div>
    </div>
  );
}

/** The filters, on a page of their own: a few questions, one answer each. Answers that would leave no game can't be picked. */
function Sift({ wants, onWants, onClose }: { wants: Wants; onWants: (w: Wants) => void; onClose: () => void }) {
  const n = suits(wants).length;
  return (
    <div className="gn-bleed gn-pop">
      <Top title="What suits you tonight?" onClose={onClose}>{picked(wants).length > 0 && <button onClick={() => onWants({})} style={{ ...chip, marginRight: 12 }}>Start over</button>}</Top>
      <div className="gn-asks">
        {ASKS.map((a, i) => (
          <div key={a.key} role="group" aria-label={a.ask} style={{ "--n": a.picks.length > 3 ? 6 : 3 } as CSSProperties}>
            <h2 className="gn-title" style={{ fontSize: 28, marginBottom: 12 }}>{a.ask}</h2>
            <div className="gn-picks">
              {a.picks.map((p, j) => {
                const on = wants[a.key] === p.id;
                return <button key={p.id} className="gn-pick" data-first={i || j ? undefined : ""} aria-pressed={on} disabled={!on && !suits({ ...wants, [a.key]: p.id }).length} onClick={() => onWants({ ...wants, [a.key]: on ? undefined : p.id })}>{p.name}</button>;
              })}
            </div>
          </div>
        ))}
      </div>
      <button className="gn-btn hot" style={{ position: "absolute", left: 64, bottom: 40, width: 570 }} onClick={onClose}>Show {count(n)}</button>
    </div>
  );
}

const Top = ({ title, onClose, children }: { title: string; onClose: () => void; children?: React.ReactNode }) => (
  <div style={{ position: "absolute", left: 64, right: 64, top: 36, display: "flex", alignItems: "center" }}>
    <h1 className="gn-title" style={{ fontSize: 52, marginRight: "auto" }}>{title}</h1>
    {children}
    <button onClick={onClose} style={chip}><X size={22} aria-hidden /> Close</button>
  </div>
);

function Shelf({ room, houseName, wants, onWants, onSift, onSearch, onOpen, onLights, onClose }: { room: HostRoom; houseName: string; wants: Wants; onWants: (w: Wants) => void; onSift: () => void; onSearch: (s: string | null) => void; onOpen: (id: string) => void; onLights: () => void; onClose: () => void }) {
  useTyping(null, onSearch);
  const games = suits(wants), chosen = picked(wants);
  const [at, setAt] = useState(games[0]?.id);
  const info = games.find((g) => g.id === at) ?? games[0] ?? GAMES[0];
  return (
    <div className="gn-bleed">
      <Scenes id={info.id} />
      <div style={{ position: "absolute", left: 64, right: 64, top: 20, display: "flex", alignItems: "center", gap: 10 }}>
        <h1 className="gn-title" style={{ fontSize: 45, marginRight: "auto", whiteSpace: "nowrap" }}>Game Nights</h1>
        <button onClick={onLights} style={chip}><Lightbulb size={22} aria-hidden /> {room.lights ? "Lights join in" : "Lights"}</button>
        <button onClick={onClose} style={chip}><X size={22} aria-hidden /> Close</button>
      </div>
      <div style={{ position: "absolute", left: 64, right: 64, top: 86, display: "flex", gap: 10 }}>
        <button onClick={() => onSearch("")} style={chip}><Search size={20} strokeWidth={3} aria-hidden /> Search</button>
        <button onClick={onSift} style={chip}><SlidersHorizontal size={20} strokeWidth={3} aria-hidden /> Filters</button>
        {chosen.map((p) => <button key={p.key} aria-label={`${p.name}, take this filter off`} onClick={() => onWants({ ...wants, [p.key]: undefined })} style={{ ...chip, background: "#fff", color: "#111" }}>{p.name} <X size={19} strokeWidth={3} aria-hidden /></button>)}
      </div>
      <div style={{ position: "absolute", left: 64, top: 148, width: 640 }}>
        <h2 className="gn-title" style={{ fontSize: 80 }}>{info.name}</h2>
        <p style={{ margin: "16px 0 20px", fontSize: 30, lineHeight: 1.3 }}>{info.line}</p>
        <div className="gn-facts"><span><Users size={26} aria-hidden />{playersText(info)}</span><span><Timer size={26} aria-hidden />{info.minutes} minutes</span><span>{info.place === "couch" ? <Sofa size={26} aria-hidden /> : <Footprints size={26} aria-hidden />}{info.place === "couch" ? "On the couch" : "On your feet"}</span></div>
      </div>
      <div className="gn-boxes">{games.map((g, i) => <Box key={g.id} g={g} first={!i} onFocus={() => setAt(g.id)} onOpen={onOpen} />)}</div>
      <span className="sr-only">{houseName}</span>
    </div>
  );
}
