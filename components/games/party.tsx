"use client";

import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { FORFEITS, type Forfeit } from "@/lib/games/party";
import type { Level } from "@/lib/games/engine";
import { gameInfo } from "@/lib/games/catalog";
import { Clock, Face, listNames } from "./Parts";
import { Choices, Crowd, EndButtons, Facts, HowTo, JoinCard, levels, Lines, Pic, seats, StartButtons, useLevel } from "./Front";
import type { HostRoom, Person, PhoneRoom, TvGame } from "./types";
import "./party.css";

// The pages the party games have in common: the first page, the lobby with its forfeit, and who pays at the end. What
// happens in between is each game's own (Stage), and so are its colours, letters and scene.

export interface StageProps { room: HostRoom; view: any; who: (id: string) => Person; next: (label: string) => ReactNode }
interface Setup {
  id: string;
  cls: string;
  /** What the first page says. */
  about: string;
  /** The lobby's title. */
  lobby: string;
  /** What its 18+ cards are like, if it has any. */
  adult?: string;
  level?: Record<Level, string>;
  /** Another choice in the lobby instead of the level: its name in `how`, and what each means. */
  pick?: { key: string; first: string; of: Record<string, [string, string]> };
  steps: { t: string; d: string; pic: string }[];
  foot: string;
  /** The picture on the right instead of the left. */
  flip?: boolean;
  Stage: ComponentType<StageProps>;
}
type Row = { id: string; n: number };

/** Remembered on this screen. */
function useKept(key: string, first: string, ok: (v: string) => boolean): [string, (v: string) => void] {
  const [v, set] = useState(first);
  useEffect(() => { try { const k = localStorage.getItem(key); if (k && ok(k)) set(k); } catch { /* no storage */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return [v, (n) => { set(n); try { localStorage.setItem(key, n); } catch { /* not kept */ } }];
}
const SHORT: Record<Forfeit, string> = { none: "Nothing", sip: "A sip", water: "Water", dare: "A dare" };

export function partyGame({ id, cls, about, lobby, level: say, adult, pick, steps, foot, flip, Stage }: Setup): TvGame {
  const root = `gg pp ${cls}`, name = gameInfo(id)!.name;
  const Details: TvGame["Details"] = ({ onStart, onHow }) => (
    <div className={root}>
      <Pic src={`${id}/front`} z={530} style={{ position: "absolute", top: 96, ...(flip ? { right: 46 } : { left: 46 }) }} />
      <div style={{ position: "absolute", top: 0, bottom: 0, width: 580, display: "flex", flexDirection: "column", justifyContent: "center", ...(flip ? { left: 60 } : { right: 60 }) }}>
        <h1 style={{ fontSize: name.length > 13 ? 74 : 88, lineHeight: 0.98, textWrap: "balance" }}>{name}</h1>
        <p style={{ fontSize: 27, lineHeight: 1.42, margin: "26px 0 34px" }}>{about}</p>
        <StartButtons onStart={onStart} onHow={onHow} />
        <Facts id={id} style={{ marginTop: 38 }} />
      </div>
    </div>
  );
  const How: TvGame["How"] = ({ onStart }) => <HowTo className={`pp ${cls}`} onStart={onStart} foot={foot} steps={steps.map((s) => ({ ...s, pic: <Pic src={s.pic} z={186} /> }))} />;
  const Lobby: TvGame["Lobby"] = ({ people, qr, min, max, onStart, onTap, adult: is18, onAdult }) => {
    const s = seats(people, min, max), [level, setLevel] = useLevel();
    const [forfeit, setForfeit] = useKept("games-forfeit", "none", (v) => v in FORFEITS);
    const [extra, setExtra] = useKept(`games-${id}`, pick?.first ?? "", (v) => !!pick && v in pick.of);
    const many = people.length;
    return (
      <div className={root}>
        <div style={{ position: "absolute", left: 60, top: 46 }}><h1 style={{ fontSize: 54 }}>{lobby}</h1><div role="status" style={{ fontSize: 25, marginTop: 12 }}>{s.note}</div></div>
        <Crowd people={people} onTap={onTap} size={many > 9 ? 62 : many > 5 ? 74 : many > 4 ? 92 : 118} room={!s.full} style={{ position: "absolute", left: 66, top: 170, width: 730, gap: many > 9 ? "10px 18px" : "16px 26px" }} />
        <div style={{ position: "absolute", left: 60, top: 446, width: 750, display: "flex", gap: 40, fontSize: 23 }}>
          <div><div style={{ marginBottom: 10 }}>Whoever comes last pays</div>
            <div className="gg-row" style={{ gap: 9 }}>{(Object.keys(FORFEITS) as Forfeit[]).map((f) => <button key={f} className="gg-btn pick" style={{ padding: "0 14px" }} aria-pressed={forfeit === f} onClick={() => setForfeit(f)}>{SHORT[f]}</button>)}</div></div>
        </div>
        <div style={{ position: "absolute", left: 60, top: 556 }}>
          {/* 18+ is never remembered: it is asked for again every time. */}
          <Choices of={{ ...(pick ? pick.of : say ? levels(say) : { all: ["For everyone", "Nothing here to blush about."] }), ...(adult && { adult: ["18+", adult] as [string, string] }) }} on={is18 ? "adult" : pick ? extra : say ? level : "all"} onPick={(k) => { onAdult(k === "adult"); if (k !== "adult") { if (pick) setExtra(k); else if (say) setLevel(k as Level); } }} />
        </div>
        <button className="gg-btn go" data-first disabled={!s.ready} onClick={() => onStart({ forfeit, level, ...(pick && { [pick.key]: extra }) })} style={{ position: "absolute", right: 56, width: 380, bottom: 40 }}>Start Game</button>
        <JoinCard qr={qr} size={270} style={{ position: "absolute", right: 56, top: 72, width: 380 }} />
      </div>
    );
  };
  const Play: TvGame["Play"] = ({ room, view: v, who, act, onAgain, onMore, onOther }) => {
    if (v.step !== "end") return <div className={root}><Stage room={room} view={v} who={who} next={(label) => <button className="gg-btn pp-next" data-first onClick={() => act("next")}>{label}</button>} /></div>;
    const rows: Row[] = v.table, top = rows[0]?.n ?? 0, won = rows.filter((r) => r.n === top), size = rows.length > 9 ? 38 : rows.length > 7 ? 46 : rows.length > 5 ? 56 : 66;
    return (
      <div className={root}>
        <div style={{ position: "absolute", left: 60, top: 0, bottom: 0, width: 690, display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 26 }}><Pic src={`${id}/front`} z={190} /><h1 style={{ fontSize: 50, lineHeight: 1.1, minWidth: 0, overflowWrap: "anywhere" }}>{won.length === rows.length && rows.length > 1 ? "All level!" : `${listNames(won.map((r) => who(r.id).name))} ${won.length > 1 ? "win" : "wins"}!`}</h1></div>
          {v.pay && <div className="gg-card pp-pop" style={{ padding: "22px 26px", marginTop: 26, display: "flex", alignItems: "center", gap: 20 }}><Pic src="party/glass" z={92} /><div><div style={{ fontSize: 23 }}>{listNames(v.pay.who.map((x: string) => who(x).name))} {v.pay.who.length > 1 ? "pay" : "pays"} up</div><h2 style={{ fontSize: 30, lineHeight: 1.2, marginTop: 5 }}>{v.pay.text}</h2></div></div>}
          <div className="pp-end"><EndButtons onAgain={onAgain} onMore={onMore} onOther={onOther} style={{ marginTop: 36, gap: 12 }} /></div>
        </div>
        <div className={rows.length > 10 ? "pp-tight" : ""} style={{ position: "absolute", left: 790, right: 60, top: 52, bottom: 30, display: "flex", flexDirection: "column", justifyContent: "center" }}><Lines size={rows.length > 10 ? 43 : size} style={rows.length > 10 ? { gap: 4 } : undefined} rows={rows.map((r) => ({ p: who(r.id), n: r.n, on: r.n === top }))} /></div>
      </div>
    );
  };
  return { Details, How, Lobby, Play };
}

/** Who it is about, large, with a line under it. */
export const Star = ({ p, size = 170, children }: { p: Person; size?: number; children?: ReactNode }) => <><Face p={p} size={size} style={{ boxShadow: "0 0 0 8px var(--ring)" }} /><h1 className="gg-cut" style={{ fontSize: p.name.length > 12 ? 48 : 64, lineHeight: 1.25, maxWidth: 1000, marginTop: 20 }}>{p.name}</h1>{children}</>;
export const Time = ({ room, size = 30 }: { room: { endsAt: number | null }; size?: number }) => <span className="pp-tag" style={{ fontSize: size }}><Clock endsAt={room.endsAt} idle="…" /></span>;
/** A row of small faces, bright once they have done their bit. */
export const Done = ({ ids, done, who }: { ids: string[]; done: string[]; who: (id: string) => Person }) => <div style={{ display: "flex", gap: ids.length > 10 ? 8 : 14, justifyContent: "center", flexWrap: "wrap" }}>{ids.map((id) => <Face key={id} p={who(id)} size={60} style={{ opacity: done.includes(id) ? 1 : 0.35, boxShadow: `0 0 0 5px ${done.includes(id) ? "var(--go)" : "#fff"}` }} />)}</div>;

/* Phones */
export const Sheet = ({ cls, children }: { cls: string; children: ReactNode }) => <div className={`gn ggp pp ${cls}`}>{children}</div>;
export const Head = ({ p, t, s }: { p: Person; t: ReactNode; s?: ReactNode }) => <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 16 }}><Face p={p} size={58} style={{ boxShadow: "0 0 0 4px var(--ring)" }} /><div role="status" style={{ minWidth: 0, flex: 1, paddingRight: 52 }}><h1 style={{ fontSize: 24, overflowWrap: "anywhere" }}>{t}</h1>{s && <p style={{ fontSize: 17 }}>{s}</p>}</div></div>;
export const Mid = ({ children }: { children: ReactNode }) => <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", gap: 14, padding: "8px 0" }}>{children}</div>;
export const Gap = () => <div style={{ flex: 1, minHeight: 14 }} />;
export function EndPhone({ id, cls, room, view: v, me, who }: { id: string; cls: string; room: PhoneRoom; view: any; me: Person; who: (id: string) => Person }) {
  const mine = v.pay?.who.includes(me.id);
  return (
    <Sheet cls={cls}>
      <Head p={me} t={mine ? "Time to pay up" : "That's the game!"} s={`You made ${v.score} ${v.score === 1 ? "point" : "points"}`} />
      <Mid><Pic src={mine ? "party/glass" : `${id}/front`} z={190} />{v.pay && <div className="pp-card" style={{ width: "100%" }}><p>{mine ? "You came last, so:" : `${listNames(v.pay.who.map((x: string) => who(x).name))} came last:`}</p><div className="big" style={{ fontSize: 26, marginTop: 8 }}>{v.pay.text}</div></div>}</Mid>
      <p style={{ textAlign: "center" }}>{room.players.length > 1 ? "Another round? It starts from the TV." : ""}</p>
    </Sheet>
  );
}
