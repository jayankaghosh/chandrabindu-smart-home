"use client";

// The player's side panels: Episodes, Audio and subtitles, About, Speed and Lights. The film goes on beside them.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, House as HouseIcon, Lightbulb, Minus, Plus, User, Wand2, X } from "lucide-react";
import { ABOUT_LOST, ABOUT_NONE, aboutParts, aboutUrl, isBare, madeLine, type About, type AboutPart } from "@tv/drive/about";
import { isTileShown, primaryValue, roomLocked, stepValue, tilesOf } from "@tv/home/controls";
import type { Track } from "@tv/drive/mkv/mkv";
import { parseResume, isFinished, timeLeft } from "@tv/drive/resume";
import { episodeLabel, seasonLabel, seasonsOf, type Episode, type Series } from "@tv/drive/series";
import { trackLabels, type Sidecar } from "@tv/drive/subtitles";
import type { DeviceFunction, Room, UiDevice } from "@/lib/types";
import { call, thumbUrl } from "../drive/driveApi";
import { favKey } from "../favKey";
import { isOn, valueLabel } from "../sleek/labels";
import { filmKey, store } from "./media";
import { cx, part as width, Picture } from "./parts";
import type { House } from "./Theatre";
import s from "./theatre.module.css";

export type CueSize = "small" | "medium" | "large";
const SIZES: CueSize[] = ["small", "medium", "large"];
const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

/** Opens on what is chosen now. */
function Panel({ title, small, onClose, children }: { title: string; small?: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const e = box.current?.querySelector<HTMLElement>("[data-now]") ?? box.current?.querySelector<HTMLElement>("li button, button");
    e?.focus({ preventScroll: true });
    e?.scrollIntoView({ block: "center" });
  }, [title]);
  return (
    <aside ref={box} className={s.panel} data-dialog role="dialog" aria-label={title}>
      <header><h2>{title}{small && <small>{small}</small>}</h2><button aria-label="Close" onClick={onClose}><X /></button></header>
      <ul>{children}</ul>
    </aside>
  );
}
const Choice = ({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) => (
  <li><button className={s.choice} aria-pressed={on} data-now={on || undefined} onClick={onClick}><Check className={cx(!on && s.unseen)} /><span>{label}</span></button></li>
);
const Section = ({ children }: { children: ReactNode }) => <li className={s.section}>{children}</li>;

export const SpeedPanel = ({ speed, onPick, onClose }: { speed: number; onPick: (v: number) => void; onClose: () => void }) => (
  <Panel title="Speed" onClose={onClose}>{SPEEDS.map((v) => <Choice key={v} label={v === 1 ? "Normal" : `${v}x`} on={v === speed} onClick={() => onPick(v)} />)}</Panel>
);

type SoundProps = { audios: Track[]; audio: Track | null; onAudio: (t: Track) => void; subs: Sidecar[]; chosen: Sidecar | null; onSubs: (x: Sidecar | null) => void; size: CueSize; onSize: (z: CueSize) => void; onClose: () => void };
export function SoundPanel({ audios, audio, onAudio, subs, chosen, onSubs, size, onSize, onClose }: SoundProps) {
  const names = trackLabels(audios);
  return (
    <Panel title="Audio and subtitles" onClose={onClose}>
      <Section>Subtitles</Section>
      <Choice label="Off" on={!chosen} onClick={() => onSubs(null)} />
      {subs.map((x) => <Choice key={x.path} label={x.label} on={x.path === chosen?.path} onClick={() => onSubs(x)} />)}
      {!subs.length && <li className={s.panelNote}>This film has no subtitles. Put a .srt file in its folder.</li>}
      {audios.length > 0 && <Section>Audio</Section>}
      {audios.map((t, i) => <Choice key={t.no} label={names[i]} on={t === audio} onClick={() => onAudio(t)} />)}
      {subs.length > 0 && <Section>Subtitle size</Section>}
      {subs.length > 0 && SIZES.map((z) => <Choice key={z} label={z[0].toUpperCase() + z.slice(1)} on={z === size} onClick={() => onSize(z)} />)}
    </Panel>
  );
}

/** What the title is, who made it and who is in it, one part open at a time. The arrow keys go from one row to the next. */
export function AboutPanel({ path, onClose }: { path: string; onClose: () => void }) {
  const [about, setAbout] = useState<About | null>();
  const [lost, setLost] = useState(false);
  // Undefined until one is pressed: the first is open.
  const [picked, setPicked] = useState<AboutPart | null>();
  useEffect(() => {
    let live = true;
    call<{ about: About | null }>(aboutUrl(path)).then((r) => live && setAbout(r.about ?? null), () => live && setLost(true));
    return () => { live = false; };
  }, [path]);
  const a = about && !isBare(about) ? about : null;
  const parts = a ? aboutParts(a) : [];
  const open = picked === undefined ? parts[0] : picked;
  const inside = (p: AboutPart, a: About) =>
    p === "Story" ? <li key="story" tabIndex={0} className={s.words}>{madeLine(a) && <small>{madeLine(a)}</small>}{a.description}</li>
    : p === "Trivia" ? a.trivia.map((t, i) => <li key={`t${i}`} tabIndex={0} className={s.words}>{t}</li>)
    : a.cast.map((c, i) => (
        <li key={`c${i}`} tabIndex={0} className={s.person}>
          <span className={s.face}><User />{c.photo && <Picture urls={[thumbUrl(c.photo)]} className={s.cover} />}</span>
          <span><b>{c.name}</b>{c.character && <small>{c.character}</small>}</span>
        </li>
      ));
  return (
    <Panel title="About" onClose={onClose}>
      {!a && <li className={s.panelNote} role="status">{lost ? ABOUT_LOST : about === undefined ? "Loading" : ABOUT_NONE}</li>}
      {a && parts.map((p) => [
        <li key={p}>
          <button className={cx(s.choice, s.fold)} aria-expanded={p === open} onClick={(e) => { e.currentTarget.closest("ul")?.scrollTo(0, 0); setPicked(p === open ? null : p); }}>
            <span>{p}</span><ChevronDown />
          </button>
        </li>,
        p === open && inside(p, a),
      ])}
    </Panel>
  );
}

type EpisodesProps = { series: Series; path: string; /** How far in this one is. */ part: number; left: number; username: string; onPick: (e: Episode) => void; onClose: () => void };
export function EpisodesPanel({ series, path, part, left, username, onPick, onClose }: EpisodesProps) {
  const seasons = seasonsOf(series);
  return (
    <Panel title="Episodes" small={seasons.length > 1 ? series.title : seasonLabel(seasons[0])} onClose={onClose}>
      {series.episodes.map((e, i) => {
        const now = e.entry.path === path;
        const r = now ? null : parseResume(store.get(filmKey(username, e.entry.path)));
        const over = !!r && isFinished(r);
        const far = now ? part : r && r.dur > 0 ? (over ? 1 : r.pos / r.dur) : 0;
        return [
          seasons.length > 1 && e.season !== series.episodes[i - 1]?.season && <Section key={`s${e.season}`}>{seasonLabel(e.season)}</Section>,
          <li key={e.entry.path}>
            <button className={s.choice} data-now={now || undefined} onClick={() => onPick(e)}>
              <span className={s.panelPic}><Picture urls={[thumbUrl(e.entry.path)]} className={s.cover} /><i style={{ width: width(far) }} /></span>
              <span><b>{`${e.number}. ${episodeLabel(e)}`}</b><small className={cx(now && s.accent)}>{now ? `Playing now, ${timeLeft(0, left)}` : over ? "Watched" : r && far > 0 ? timeLeft(r.pos, r.dur) : null}</small></span>
            </button>
          </li>,
        ];
      })}
    </Panel>
  );
}

type Control = { room: Room; device: UiDevice; fn: DeviceFunction };
/** Never offered over a film: anything protected, the main power switch, button locks, Bluetooth and locked rooms. */
const offered = ({ room, device, fn }: Control) => tilesOf(device).includes(fn) && isTileShown(device, fn) && !fn.protected && !fn.superProtected && !roomLocked(room);
const ROOM_KEY = "theatre-room";

/** This screen's room, favourites from the others, and the routines. */
export function LightsPanel({ house, onClose }: { house: House; onClose: () => void }) {
  const [roomId, setRoomId] = useState(() => store.get(ROOM_KEY));
  const [choosing, setChoosing] = useState(false);
  const [routines, setRoutines] = useState<{ id: string; name: string }[]>([]);
  const [ran, setRan] = useState<Record<string, string>>({});
  useEffect(() => {
    fetch("/api/routines").then((r) => (r.ok ? r.json() : { routines: [] })).then((d) => setRoutines(d.routines ?? []), () => {});
  }, []);
  const rooms = house.rooms.filter((r) => r.devices.length > 0 && !roomLocked(r));
  if (choosing)
    return (
      <Panel title="Which room is this screen in?" onClose={onClose}>
        {rooms.map((r) => <Choice key={r.id} label={r.name} on={r.id === roomId} onClick={() => { store.set(ROOM_KEY, r.id); setRoomId(r.id); setChoosing(false); }} />)}
      </Panel>
    );
  const room = rooms.find((r) => r.id === roomId);
  const all: Control[] = house.rooms.flatMap((r) => r.devices.flatMap((device) => device.functions.map((fn) => ({ room: r, device, fn })))).filter(offered);
  const here = all.filter((c) => c.room.id === room?.id);
  const favs = all.filter((c) => c.room.id !== room?.id && house.favourites.has(favKey(c.device.id, c.fn.code)));
  const run = async (id: string) => {
    const say = (t: string) => setRan((x) => ({ ...x, [id]: t }));
    say("Running");
    const r = await fetch(`/api/routines/${id}/run`, { method: "POST" }).then((x) => (x.ok ? x.json() : null), () => null);
    say(r ? [`${r.ok ?? 0} done`, r.failed && `${r.failed} failed`].filter(Boolean).join(", ") : "Failed");
  };
  const line = (c: Control, where?: string) => <ControlRow key={favKey(c.device.id, c.fn.code)} control={c} where={where} house={house} />;
  return (
    <Panel title="Lights" small="without leaving the film" onClose={onClose}>
      <li><button className={s.choice} onClick={() => setChoosing(true)}><HouseIcon /><span><b>{room ? room.name : "Choose this screen's room"}</b><small>{room ? "This screen's room. Press to change it" : "Its lights and fans will be here"}</small></span></button></li>
      {here.map((c) => line(c))}
      {room && !here.length && <li className={s.panelNote}>Nothing to switch in this room.</li>}
      {favs.length > 0 && <Section>Favourites</Section>}
      {favs.map((c) => line(c, c.room.name))}
      {routines.length > 0 && <Section>Routines</Section>}
      {routines.map((r) => <li key={r.id}><button className={s.choice} disabled={house.locked || ran[r.id] === "Running"} onClick={() => run(r.id)}><Wand2 /><span><b>{r.name}</b><small>{ran[r.id]}</small></span></button></li>)}
    </Panel>
  );
}

function ControlRow({ control: { device, fn }, where, house }: { control: Control; where?: string; house: House }) {
  const state = house.statusByDevice[device.id];
  const value = state?.values?.[fn.code];
  const offline = state?.reachable === false;
  const on = isOn(fn, value);
  const send = (v: unknown) => v !== null && house.sendCommand(device.id, fn.code, v);
  const dead = offline || house.locked;
  const level = fn.type === "Boolean" ? null : valueLabel(fn, value);
  return (
    <li className={s.control}>
      <button className={s.choice} disabled={dead} role="switch" aria-checked={on} onClick={() => send(primaryValue(fn, value))}>
        <Lightbulb />
        <span><b>{fn.name}</b><small>{[offline ? "Offline" : level, where].filter(Boolean).join("  ·  ")}</small></span>
        {fn.type === "Boolean" && <i className={cx(s.switch, on && s.switchOn)} />}
      </button>
      {fn.type !== "Boolean" && (
        <>
          <button aria-label={`${fn.name} down`} disabled={dead} onClick={() => send(stepValue(fn, value, -1))}><Minus /></button>
          <button aria-label={`${fn.name} up`} disabled={dead} onClick={() => send(stepValue(fn, value, 1))}><Plus /></button>
        </>
      )}
    </li>
  );
}
