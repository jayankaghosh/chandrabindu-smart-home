"use client";

// The film player: the TV app's controls, scan, panels, pause screen and Up next, for a mouse, touch or the arrow keys.
// An MKV is read by the TV app's own reader (@tv/drive/mkv) and handed to the browser in pieces, so it can jump.
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Captions, FastForward, Gauge, Info, Lightbulb, List, Maximize, Minimize, Pause, Play, Rewind, RotateCcw, SkipForward, ThumbsDown, ThumbsUp, Volume2, VolumeX, type LucideIcon } from "lucide-react";
import { openFeed, type Feed } from "@tv/drive/mkv/feed";
import type { Track } from "@tv/drive/mkv/mkv";
import { clock, minutesLeft, parseResume, placeToKeep, seekTarget, shouldOffer, timeLeft } from "@tv/drive/resume";
import { createScan, SCAN_TICK_MS, TAP_MS, type ScanView } from "@tv/drive/scan";
import { countFrom, episodeTitle, offerAt, offersAgain, UP_NEXT_SECONDS, type FilmTitle, type Series } from "@tv/drive/series";
import { cueAt, insideSubs, parseCues, pickSidecar, sidecars, subsChoice, trackLabels, type Cue, type Sidecar } from "@tv/drive/subtitles";
import type { DriveEntry } from "@tv/drive/titles";
import circuit from "@tv/../assets/player/circuit.png";
import drawing from "@tv/../assets/player/house-draw.png";
import houseLogo from "@tv/../assets/player/house.png";
import { fileUrl, thumbUrl } from "../drive/driveApi";
import { Gate } from "./Gate";
import { heldBackTo, HOLD_SPEED, moveFocus, type Way } from "./keys";
import { bytesOf, filmKey, folder, frameUrl, savePlace, store } from "./media";
import { AboutPanel, EpisodesPanel, LightsPanel, SoundPanel, SpeedPanel, type CueSize } from "./panels";
import { Button, cx, part, Picture } from "./parts";
import type { House } from "./Theatre";
import s from "./theatre.module.css";
import { timeText } from "../clock";

type Next = { entry: DriveEntry; title: FilmTitle; startAtMs: number | null };
type Props = Next & {
  series?: Series;
  username: string;
  house: House;
  onNext: (e: DriveEntry) => Next | null;
  onProgress: (e: DriveEntry, posMs: number, durMs: number) => void;
  /** What a like goes to: the film, or the whole series. Null for someone's own video. */
  rateId: (e: DriveEntry) => string | null;
  ratings: Record<string, number>;
  onRate: (id: string, rating: 1 | -1 | 0) => void;
  /** Another film or episode has taken the screen. */
  onTurn: (e: DriveEntry) => void;
  onClose: () => void;
};
type PanelName = "episodes" | "sound" | "about" | "lights" | "speed";
type Kept = { speed: number; audio: string | null; muted: boolean; /** Films ended since anyone touched anything. */ unwatched: number };

const BAR_MS = 4000;
const REST_MS = 3500;
const PUFF_MS = 800;
const HOLD_MS = 400;
const UNWATCHED = 3;
const SUBS_KEY = "theatre-subs";
const SIZE_KEY = "theatre-cue-size";
const ms = (sec: number) => (Number.isFinite(sec) && sec > 0 ? Math.round(sec * 1000) : 0);

const Logo = ({ className }: { className?: string }) => <span className={cx(s.logo, className)} aria-hidden><img src={houseLogo.src} alt="" /><img src={circuit.src} alt="" /></span>;

/** Up next plays in the same screen: each film gets a fresh player, keyed by its path. */
export default function Player(props: Props) {
  const [cur, setCur] = useState<Next>({ entry: props.entry, title: props.title, startAtMs: props.startAtMs });
  const kept = useRef<Kept>({ speed: 1, audio: null, muted: false, unwatched: 0 }).current;
  const root = useRef<HTMLDivElement>(null);
  const turned = useRef(props.onTurn);
  turned.current = props.onTurn;
  const advance = useCallback((n: Next) => {
    setCur(n);
    turned.current(n.entry);
  }, []);
  return (
    <div ref={root} className={s.player} tabIndex={-1}>
      <Gate key={cur.entry.path} path={cur.entry.path} onLeave={props.onClose}>
        <FilmPlayer {...props} {...cur} kept={kept} screen={root} onAdvance={advance} />
      </Gate>
    </div>
  );
}

function Ask({ title, message, buttons, solid }: { title: string; message?: string; solid?: boolean; buttons: { label: string; onClick: () => void }[] }) {
  return (
    <div className={cx(s.ask, solid && s.solid)} data-dialog role="alertdialog" aria-label={title}>
      <Logo className={s.askLogo} />
      <h2>{title}</h2>
      {message && <p>{message}</p>}
      <div className={s.askButtons}>{buttons.map((b, i) => <Button key={b.label} focus={i === 0} onClick={b.onClick}>{b.label}</Button>)}</div>
    </div>
  );
}

/** The film's own picture where it was left, with where that is and the way on. */
function ResumeAsk({ path, title, posMs, durMs, onResume, onAgain, onBack }: { path: string; title: FilmTitle; posMs: number; durMs: number; onResume: () => void; onAgain: () => void; onBack: () => void }) {
  return (
    <div className={s.left} data-dialog role="alertdialog" aria-label={title.name}>
      <Picture urls={[`${thumbUrl(path)}&size=backdrop`, thumbUrl(path)]} className={s.cover} />
      <Picture urls={[frameUrl(path, Math.floor(posMs / 1000), true)]} className={cx(s.cover, s.leftFrame)} />
      <button className={cx(s.back, s.openBack)} onClick={onBack}><ArrowLeft /> Back</button>
      <div className={s.leftCard}>
        <small>You stopped here</small>
        <h2>{title.name}</h2>
        {title.episode && <p>{`${title.episode.long}: ${title.episode.label}`}</p>}
        <span className={s.track}><i style={{ width: part(posMs / durMs) }} /></span>
        <p className={s.leftAt}><b>{clock(posMs)}</b><span>{timeLeft(posMs, durMs)}</span></p>
        <Button focus icon={Play} onClick={onResume}>{`Resume from ${clock(posMs)}`}</Button>
        <Button icon={RotateCcw} onClick={onAgain}>Start over</Button>
      </div>
    </div>
  );
}

/** The picture where the marker is. One is asked for at a time, so the hub makes only as many as can be seen. */
function ScanShot({ path, sec }: { path: string; sec: number }) {
  const want = Math.floor(sec / 5) * 5;
  const [shown, setShown] = useState<number | null>(null);
  const [asked, setAsked] = useState(want);
  const loading = asked !== shown;
  useEffect(() => { if (!loading) setAsked(want); }, [loading, want]);
  return (
    <span className={s.shot}>
      {shown !== null && <img src={frameUrl(path, shown)} alt="" />}
      {loading && <img key={asked} className={s.preload} src={frameUrl(path, asked)} alt="" onLoad={() => setShown(asked)} onError={() => setShown(asked)} />}
    </span>
  );
}

function FilmPlayer({ entry, title, startAtMs, series, username, house, kept, screen, rateId, ratings, onRate, onNext, onProgress, onAdvance, onClose }: Props & { kept: Kept; screen: React.RefObject<HTMLDivElement>; onAdvance: (n: Next) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const feed = useRef<Feed | null>(null);
  /** Holds the focus while no button has it: the keys are handled here, not on `screen` around it. */
  const stage = useRef<HTMLDivElement>(null);
  const buttons = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const rates = useRef<HTMLDivElement>(null);
  const [saved] = useState(() => {
    const r = startAtMs === null ? parseResume(store.get(filmKey(username, entry.path))) : null;
    return r && shouldOffer(r.pos, r.dur) ? r : null;
  });
  const [startMs, setStartMs] = useState<number | null>(saved ? null : startAtMs ?? 0);
  const [trouble, setTrouble] = useState<"error" | "lost" | null>(null);
  const [opened, setOpened] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [over, setOver] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  const [ready, setReady] = useState(0);
  const [awake, setAwake] = useState(true);
  const [poke, setPoke] = useState(0);
  const [panel, setPanel] = useState<PanelName | null>(null);
  const [resting, setResting] = useState(false);
  const [puff, setPuff] = useState<{ icon: LucideIcon; text?: string; side: -1 | 0 | 1; at: number; ms: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [speed, setSpeed] = useState(kept.speed);
  const [muted, setMuted] = useState(kept.muted);
  const [full, setFull] = useState(false);
  const [mark, setMark] = useState<ScanView | null>(null);
  const [files, setFiles] = useState<Sidecar[]>([]);
  const [inside, setInside] = useState<Sidecar[]>([]);
  const [picked, setPicked] = useState<Sidecar | null | undefined>(undefined);
  const [size, setSize] = useState<CueSize>(() => (store.get(SIZE_KEY) as CueSize | null) ?? "medium");
  const [audio, setAudio] = useState<Track | null>(null);
  const [cues, setCues] = useState<Cue[]>([]);
  const [cue, setCue] = useState<string | null>(null);
  const [upNext, setUpNext] = useState<Next | null>(null);
  const [still, setStill] = useState<Next | null>(null);
  const [left, setLeft] = useState(UP_NEXT_SECONDS);
  const scan = useRef(createScan()).current;
  const scanTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  /** A finger or the mouse button is down on the picture. `dir` once that has become a hold. */
  const held = useRef<{ x: number; y: number; dir: 0 | 1 | -1; wasPlaying: boolean; timer: ReturnType<typeof setTimeout>; back?: ReturnType<typeof setInterval> } | null>(null);
  const [fast, setFast] = useState<0 | 1 | -1>(0);
  /** The film has shown a picture, so its place is worth keeping. */
  const played = useRef(false);

  const subs = [...files, ...inside];
  const chosen = picked === undefined ? pickSidecar(store.get(SUBS_KEY), subs) : picked;
  const next = series ? onNext(entry) : null;

  const save = () => {
    const v = video.current;
    if (!v || !played.current) return;
    const length = ms(v.duration), now = ms(v.currentTime), at = now >= offerAt(series, entry.path, length) ? length : now;
    const place = placeToKeep(at, length, Date.now());
    if (!place) return;
    savePlace(username, "films", entry.path, place);
    onProgress(entry, at, length);
  };
  /** The next episode was offered before the end of this one. */
  const offered = useRef(false);
  const latest = useRef({ save, onNext, upNext, free: true });
  latest.current = { save, onNext, upNext, free: !upNext && !still && !panel && !fast };

  const touched = () => {
    kept.unwatched = 0;
    setAwake(true);
    setPoke((n) => n + 1);
  };

  // The film. An MKV goes through the reader; one it can't manage is left to the browser itself.
  useEffect(() => {
    const v = video.current;
    if (startMs === null || !v) return;
    let gone = false, blob = "";
    const fail = (e?: any) => {
      if (gone) return;
      latest.current.save();
      setPanel(null);
      setTrouble(e?.kind === "unreachable" ? "lost" : "error");
    };
    const play = () => v.play().catch(() => setPlaying(false)); // the browser wants a tap first
    const plain = () => {
      feed.current?.close();
      feed.current = null;
      v.onloadedmetadata = () => { if (startMs > 0) v.currentTime = startMs / 1000; };
      v.src = fileUrl(entry.path);
      play();
    };
    const open = async () => {
      // iPhones have only the managed kind.
      const Source = (window as any).MediaSource ?? (window as any).ManagedMediaSource;
      if (!/\.mkv$/i.test(entry.name) || !Source) return plain();
      const f = await openFeed(bytesOf(entry.path), Source).catch((e) => {
        if (e?.kind === "unreachable") throw e;
        if (!gone && e?.message === "sound") setNote("This browser can't play this film's sound");
        return null;
      });
      if (gone) return f?.close();
      if (!f) return plain();
      feed.current = f;
      const names = trackLabels(f.audios);
      const same = f.audios[names.indexOf(kept.audio ?? "")];
      if (same) f.setAudio(same);
      setAudio(f.audio());
      setInside(insideSubs(f.texts));
      v.disableRemotePlayback = true;
      f.attach({
        get currentTime() { return v.currentTime; },
        set currentTime(t) { v.currentTime = t; },
        set srcObject(src: any) { v.src = blob = URL.createObjectURL(src); },
      }, startMs, fail);
      play();
    };
    v.onerror = () => {
      if (gone || !v.src) return;
      // The browser may still manage the file by itself.
      if (feed.current && !played.current) return plain();
      fetch("/api/metadata", { cache: "no-store" }).then(() => fail(), () => fail({ kind: "unreachable" }));
    };
    open().catch(fail);
    return () => {
      gone = true;
      latest.current.save();
      feed.current?.close();
      feed.current = null;
      v.onerror = v.onloadedmetadata = null;
      v.pause();
      v.removeAttribute("src");
      v.load();
      if (blob) URL.revokeObjectURL(blob);
      played.current = false;
    };
    // Set up once per film.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startMs, entry.path]);

  useEffect(() => {
    if (!opened) return;
    let ticks = 0;
    const t = setInterval(() => {
      const v = video.current;
      if (!v) return;
      setPos(ms(v.currentTime));
      setDur(ms(v.duration));
      const b = v.buffered;
      let to = 0;
      for (let i = 0; i < b.length; i++) if (b.start(i) <= v.currentTime + 0.3) to = Math.max(to, b.end(i));
      setReady(feed.current?.readyMs() ?? ms(to));
      const at = ms(v.currentTime), length = ms(v.duration);
      if (at < offerAt(series, entry.path, length)) offered.current = false;
      else if (!offered.current && !v.paused && !v.ended && latest.current.free && !scan.active()) {
        const n = latest.current.onNext(entry);
        // Whether anyone is still there is asked at the end.
        if (n && kept.unwatched + 1 < UNWATCHED) {
          offered.current = true;
          kept.unwatched++;
          setLeft(countFrom(at, length));
          setUpNext(n);
        }
      }
      if (!v.paused && ++ticks % 10 === 0) latest.current.save();
    }, 500);
    return () => clearInterval(t);
    // One player per film, so `series` and `entry` stay the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);
  // Closing the tab keeps the place.
  useEffect(() => {
    const leave = () => latest.current.save();
    addEventListener("pagehide", leave);
    return () => removeEventListener("pagehide", leave);
  }, []);
  useEffect(() => () => { if (scanTimer.current) clearInterval(scanTimer.current); }, []);

  useEffect(() => {
    let live = true;
    folder(entry.parent).then((l) => live && setFiles(sidecars(entry.name, l.filter((f) => f.parent === entry.parent))), () => {});
    return () => { live = false; };
  }, [entry]);
  const file = chosen && !chosen.track ? chosen.path : null;
  useEffect(() => {
    setCues([]);
    if (!file) return;
    let live = true;
    fetch(fileUrl(file)).then((r) => (r.ok ? r.text() : "")).then((t) => live && setCues(parseCues(t)), () => {});
    return () => { live = false; };
  }, [file]);
  const track = chosen?.track;
  useEffect(() => {
    setCue(null);
    if (!track && !cues.length) return;
    const t = setInterval(() => {
      const v = video.current;
      if (v) setCue(cueAt(track ? feed.current?.cues(track) ?? [] : cues, v.currentTime));
    }, 200);
    return () => clearInterval(t);
  }, [cues, track]);

  useEffect(() => {
    if (!upNext) return;
    let n = left;
    const t = setInterval(() => {
      // It waits while this one is paused.
      const v = video.current;
      if (v?.paused && !v.ended) return;
      if (--n > 0) return setLeft(n);
      clearInterval(t);
      onAdvance(upNext);
    }, 1000);
    return () => clearInterval(t);
    // `left` was set together with the card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upNext, onAdvance]);

  useEffect(() => {
    if (panel || !playing) return;
    const t = setTimeout(() => {
      setAwake(false);
      setNote(null);
      if (buttons.current?.contains(document.activeElement)) stage.current?.focus();
    }, BAR_MS);
    return () => clearTimeout(t);
  }, [poke, playing, panel, screen]);
  const idle = opened && !playing && !over && !mark && !panel && !fast;
  useEffect(() => {
    setResting(false);
    if (!idle) return;
    const t = setTimeout(() => setResting(true), REST_MS);
    return () => clearTimeout(t);
  }, [idle, poke]);
  useEffect(() => {
    if (!puff) return;
    const t = setTimeout(() => setPuff(null), PUFF_MS);
    return () => clearTimeout(t);
  }, [puff]);
  useEffect(() => {
    const f = () => setFull(!!document.fullscreenElement);
    f();
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  // Keys are heard only while the focus is inside.
  useEffect(() => { if (!panel && !still && startMs !== null && !trouble) stage.current?.focus({ preventScroll: true }); }, [panel, still, startMs, trouble]);

  const jumpTo = (to: number) => {
    const v = video.current;
    if (!v) return;
    if (feed.current) feed.current.seek(to);
    else v.currentTime = to / 1000;
    setPos(to);
    setOver(false);
    setUpNext(null);
  };
  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.ended) jumpTo(0);
    setPuff({ icon: v.paused ? Play : Pause, side: 0, at: Date.now(), ms: 0 });
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  };
  const step = (dir: 1 | -1) => {
    const v = video.current;
    if (!v) return;
    jumpTo(seekTarget(ms(v.currentTime), ms(v.duration), dir * TAP_MS));
    // Taps in a row add up.
    setPuff((was) => {
      const run = (was && Math.sign(was.ms) === dir && Date.now() - was.at < 900 ? was.ms : 0) + dir * TAP_MS;
      return { icon: dir < 0 ? Rewind : FastForward, text: `${dir < 0 ? "−" : "+"}${Math.abs(run) / 1000} s`, side: dir, at: Date.now(), ms: run };
    });
  };
  const stopTimer = () => {
    if (scanTimer.current) clearInterval(scanTimer.current);
    scanTimer.current = null;
  };
  const scanDown = (k: string, dir: 1 | -1) => {
    scan.down(k, dir, Date.now());
    scanTimer.current ??= setInterval(() => {
      const v = video.current;
      if (v && scan.tick(Date.now(), () => ({ posMs: ms(v.currentTime), durMs: ms(v.duration), playing: !v.paused && !v.ended }))) v.pause();
      setMark(scan.view());
    }, SCAN_TICK_MS);
  };
  const scanUp = (k: string, dir: 1 | -1) => {
    if (scan.up(k) === "tap") step(dir);
    if (!scan.holding()) stopTimer();
    setMark(scan.view());
  };
  const leaveScan = (accept: boolean) => {
    const end = scan.end();
    stopTimer();
    setMark(null);
    if (!end) return;
    if (accept) jumpTo(end.markerMs);
    if (accept || end.wasPlaying) video.current?.play().catch(() => {});
  };

  // Hold the right half of the picture for 2x forward, the left half for 2x back.
  const holdStart = (dir: 1 | -1) => {
    const v = video.current, h = held.current;
    if (!v || !h || (dir > 0 && v.ended)) return;
    h.dir = dir;
    h.wasPlaying = !v.paused;
    setFast(dir);
    setNote(null);
    if (dir > 0) {
      v.playbackRate = HOLD_SPEED;
      if (!h.wasPlaying) v.play().catch(() => {});
      return;
    }
    v.pause();
    setOver(false);
    const from = ms(v.currentTime), since = Date.now();
    let to = from;
    h.back = setInterval(() => {
      // One jump at a time: the last one has to be on the screen first.
      if (v.seeking || Math.abs(ms(v.currentTime) - to) > 1500) return;
      to = heldBackTo(from, Date.now() - since);
      if (feed.current) feed.current.seek(to);
      else v.currentTime = to / 1000;
      setPos(to);
    }, 100);
  };
  /** True if it was a hold: then letting go is no press. */
  const holdEnd = (goOn = true): boolean => {
    const v = video.current, h = held.current;
    held.current = null;
    if (!h) return false;
    clearTimeout(h.timer);
    clearInterval(h.back);
    if (!h.dir) return false;
    setFast(0);
    if (!v) return true;
    v.playbackRate = kept.speed;
    if (!h.wasPlaying) v.pause();
    else if (goOn) v.play().catch(() => {});
    return true;
  };
  const letGo = useRef(holdEnd);
  letGo.current = holdEnd;
  useEffect(() => {
    const away = () => { if (document.visibilityState === "hidden") letGo.current(); };
    document.addEventListener("visibilitychange", away);
    return () => {
      document.removeEventListener("visibilitychange", away);
      letGo.current(false);
    };
  }, []);

  const fullscreen = () => {
    if (document.fullscreenElement) return void document.exitFullscreen();
    const v = video.current as any;
    // iPhones can only fill the screen with the video itself.
    if (screen.current?.requestFullscreen) screen.current.requestFullscreen().catch(() => {});
    else v?.webkitEnterFullscreen?.();
  };
  const mute = () => {
    kept.muted = !muted;
    setMuted(!muted);
  };
  const close = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    save();
    onClose();
  };
  const back = () => {
    if (panel) setPanel(null);
    else if (upNext) setUpNext(null);
    else if (still) setStill(null);
    else if (scan.active()) leaveScan(false);
    else close();
  };

  const showing = opened && !trouble;
  const inRow = () => !!buttons.current?.contains(document.activeElement);
  const keys = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    const first = !e.repeat;
    // The pause screen stays while the keys are on its like and dislike.
    const rating = !!rates.current?.contains(document.activeElement);
    if (rates.current && (rating ? k !== "ArrowDown" && k !== "Escape" && k !== "Backspace" : k === "ArrowUp")) {
      if (k === "Enter" || k === " ") return void (e.repeat && e.preventDefault());
      e.preventDefault();
      if (k === "ArrowUp") rating ? stage.current?.focus() : rates.current.querySelector("button")?.focus();
      else if (k === "ArrowLeft" || k === "ArrowRight") moveFocus(rates.current, k);
      return;
    }
    touched();
    holdEnd();
    if (k === "Escape" || k === "Backspace") {
      e.preventDefault();
      if (first) back();
    } else if (panel || still || startMs === null || trouble) {
      if (k.startsWith("Arrow") && moveFocus(screen.current!, k as Way)) e.preventDefault();
    } else if (!showing) return;
    else if (k === "f" && first) fullscreen();
    else if (k === "m" && first) mute();
    else if (inRow()) {
      if (k === "ArrowUp") stage.current?.focus();
      else if (k === "ArrowLeft" || k === "ArrowRight") moveFocus(buttons.current!, k);
      else return;
      e.preventDefault();
    } else if (k === "Enter" || k === " ") {
      e.preventDefault();
      if (!first) return;
      if (upNext) onAdvance(upNext);
      else if (scan.active()) leaveScan(true);
      else toggle();
    } else if (k === "ArrowLeft" || k === "ArrowRight") {
      e.preventDefault();
      setUpNext(null);
      if (first) scanDown(k, k === "ArrowLeft" ? -1 : 1);
    } else if ((k === "ArrowUp" || k === "ArrowDown") && !scan.active()) {
      e.preventDefault();
      if (k === "ArrowUp") setPanel("sound");
      else setTimeout(() => buttons.current?.querySelector("button")?.focus(), 30); // they may be only just coming back
    }
  };
  const keyUp = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") scanUp(e.key, e.key === "ArrowLeft" ? -1 : 1);
  };

  // The line: point at it to see that place, press or drag to go there.
  const [hover, setHover] = useState<number | null>(null);
  const drag = useRef(false);
  const placeAt = (x: number) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.min(Math.max((x - r.left) / r.width, 0), 1) * dur;
  };

  const from = mark?.markerMs ?? (hover !== null && drag.current ? hover : pos);
  const shotAt = mark?.markerMs ?? hover;
  const along = (n: number) => (dur > 0 ? n / dur : 0);
  const remaining = Math.max(dur - from, 0);
  const word = title.episode ? "episode" : "film";
  const rated = rateId(entry);
  const ui = showing && !upNext && !still && !fast && (!!mark || !!panel || !playing || awake);
  const now = new Date();
  const bars: { id: string; icon: LucideIcon; label: string; short?: string; act: () => void; right?: boolean; small?: boolean }[] = [
    { id: "back10", icon: Rewind, label: "Back 10 seconds", act: () => step(-1), small: true },
    { id: "play", icon: playing ? Pause : Play, label: playing ? "Pause" : "Play", act: toggle, small: true },
    { id: "on10", icon: FastForward, label: "Forward 10 seconds", act: () => step(1), small: true },
    ...(series ? [{ id: "episodes", icon: List, label: "Episodes", act: () => setPanel("episodes") }] : []),
    { id: "sound", icon: Captions, label: "Subtitles and audio", short: "Subtitles", act: () => setPanel("sound") },
    { id: "about", icon: Info, label: "About", act: () => setPanel("about") },
    { id: "lights", icon: Lightbulb, label: "Lights", act: () => setPanel("lights") },
    { id: "speed", icon: Gauge, label: "Speed", act: () => setPanel("speed"), small: true },
    ...(next ? [{ id: "next", icon: SkipForward, label: "Next episode", short: "Next", act: () => onAdvance(next), right: true }] : []),
    { id: "again", icon: RotateCcw, label: "Start over", act: () => { jumpTo(0); video.current?.play().catch(() => {}); }, right: !next, small: true },
    { id: "mute", icon: muted ? VolumeX : Volume2, label: muted ? "Sound on" : "Sound off", act: mute, small: true },
    { id: "full", icon: full ? Minimize : Maximize, label: full ? "Leave full screen" : "Full screen", act: fullscreen, small: true },
  ];
  const pickAudio = useCallback((t: Track) => {
    const f = feed.current;
    if (!f) return;
    f.setAudio(t);
    kept.audio = trackLabels(f.audios)[f.audios.indexOf(t)];
    setAudio(t);
  }, [kept]);

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary || !showing || panel || upNext || still || scan.active()) return;
    holdEnd();
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    const dir = e.clientX - r.left < r.width / 2 ? -1 : 1;
    held.current = { x: e.clientX, y: e.clientY, dir: 0, wasPlaying: false, timer: setTimeout(() => holdStart(dir), HOLD_MS) };
  };
  const drift = (e: React.PointerEvent) => {
    const h = held.current;
    if (h && !h.dir && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 10) clearTimeout(h.timer);
  };
  // A touch first brings the controls up; a mouse has them up already.
  const press = (e: React.PointerEvent) => {
    const hidden = playing && !awake;
    touched();
    if (panel) return setPanel(null);
    if (!showing || upNext || still || (e.pointerType !== "mouse" && hidden) || e.button !== 0) return;
    if (scan.active()) return leaveScan(true);
    if (e.pointerType === "mouse" || resting) toggle();
    else setAwake(false);
  };

  return (
    <div ref={stage} tabIndex={-1} className={cx(s.film, showing && playing && !awake && !panel && s.asleep)} data-playing={playing || undefined} onKeyDown={keys} onKeyUp={keyUp} onPointerMove={() => { if (!resting) touched(); }}>
      <video
        ref={(v) => {
          (video as React.MutableRefObject<HTMLVideoElement | null>).current = v;
          if (v) v.playbackRate = fast > 0 ? HOLD_SPEED : speed;
        }}
        className={s.video}
        playsInline
        muted={muted}
        onPointerDown={down}
        onPointerMove={drift}
        onPointerUp={(e) => { if (!holdEnd()) press(e); }}
        onPointerCancel={() => holdEnd()}
        onContextMenu={(e) => { if (held.current) e.preventDefault(); }}
        onDoubleClick={fullscreen}
        onWaiting={() => setBuffering(true)}
        onCanPlay={() => { setBuffering(false); setOpened(true); }}
        onPlaying={(e) => {
          setBuffering(false);
          setPlaying(true);
          setOver(false);
          setOpened(true);
          played.current = true;
          e.currentTarget.playbackRate = held.current?.dir ? HOLD_SPEED : kept.speed;
          if (scan.active()) leaveScan(false);
        }}
        onPause={() => { setPlaying(false); save(); }}
        onEnded={() => {
          holdEnd(false);
          setPlaying(false);
          setOver(true);
          setPanel(null);
          save();
          const length = ms(video.current?.duration ?? 0);
          if (latest.current.upNext || (offered.current && !offersAgain(offerAt(series, entry.path, length), length))) return;
          setLeft(UP_NEXT_SECONDS);
          const n = latest.current.onNext(entry);
          if (n && ++kept.unwatched >= UNWATCHED) setStill(n);
          else setUpNext(n);
        }}
      />

      {startMs !== null && !opened && !trouble && (
        <div className={s.opening} aria-label={`Opening ${title.name}`}>
          <Picture urls={[thumbUrl(entry.path)]} className={s.cover} />
          <span className={s.drawing} style={{ backgroundImage: `url(${drawing.src})` }}><img src={circuit.src} alt="" /></span>
          <h1>{title.name}</h1>
          {title.episode && <p>{`${title.episode.long}: ${title.episode.label}`}</p>}
          <button className={cx(s.back, s.openBack)} onClick={close}><ArrowLeft /> Back</button>
        </div>
      )}
      {showing && buffering && !mark && !over && !fast && <span className={s.spinner} aria-label="Loading" />}
      {showing && cue && !mark && !resting && !(upNext && over) && !still && <p className={cx(s.cue, s[size], ui && !panel && s.cueRaised, upNext && s.cueOver, panel && s.cueAside)}><span>{cue}</span></p>}

      {ui && (
        <div className={cx(s.controls, resting && s.shade)}>
          <div className={s.playerHead}>
            <button className={s.leave} aria-label="Back" tabIndex={-1} onClick={close}><ArrowLeft /></button>
            <Logo />
            <div className={s.grow}>
              {!resting && <><b>{title.name}</b>{title.episode && <span>{`${title.episode.code}  ·  ${title.episode.label}`}</span>}</>}
            </div>
            {!panel && <div className={s.ends}><b>{timeText(now)}</b>{dur > 0 && <span>{`Ends at ${timeText(new Date(now.getTime() + remaining / speed))}`}</span>}</div>}
          </div>
          {resting && (
            <div className={s.rest}>
              <p>You&apos;re watching</p>
              <h1>{title.name}</h1>
              {title.episode && <h3>{`${title.episode.long}: ${title.episode.label}`}</h3>}
              {title.description && <p className={s.restAbout}>{title.description}</p>}
              {rated && (
                <div className={s.restRates} ref={rates}>
                  {([1, -1] as const).map((v) => {
                    const on = ratings[rated] === v;
                    const Icon = v > 0 ? ThumbsUp : ThumbsDown;
                    return <button key={v} className={cx(s.pill, on && s.pillOn)} aria-pressed={on} onClick={() => onRate(rated, on ? 0 : v)}><Icon /><b>{v > 0 ? (on ? "Liked" : "Like") : on ? "Disliked" : "Dislike"}</b></button>;
                  })}
                </div>
              )}
              <p>{[dur > 0 && `${minutesLeft(remaining)} min left`, next?.title.episode && `Next: ${next.title.episode.label}`].filter(Boolean).join("  ·  ")}</p>
            </div>
          )}
          {!panel && (
            <div className={s.playerFoot}>
              <div className={s.times}><span><b>{clock(from)}</b>{speed !== 1 && `  ·  ${speed}x speed`}</span><span>{dur > 0 && `-${clock(remaining)}`}</span></div>
              <div
                ref={bar}
                className={s.line}
                role="slider"
                aria-label="Place in the film"
                aria-valuemin={0}
                aria-valuemax={Math.round(dur / 1000)}
                aria-valuenow={Math.round(from / 1000)}
                aria-valuetext={clock(from)}
                onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); setHover(placeAt(e.clientX)); }}
                onPointerMove={(e) => setHover(placeAt(e.clientX))}
                onPointerUp={(e) => { if (drag.current) jumpTo(placeAt(e.clientX)); drag.current = false; if (e.pointerType !== "mouse") setHover(null); }}
                onPointerCancel={() => { drag.current = false; setHover(null); }}
                onPointerLeave={() => { if (!drag.current) setHover(null); }}
              >
                <i className={s.lineReady} style={{ width: part(along(ready)) }} />
                <i className={cx(s.lineDone, mark && s.faint)} style={{ width: part(along(mark?.fromMs ?? from)) }} />
                {shotAt !== null && dur > 0 && (
                  <span className={s.shotAt} style={{ left: `clamp(var(--shot) / 2, ${along(shotAt) * 100}%, 100% - var(--shot) / 2)` }}>
                    <ScanShot path={entry.path} sec={shotAt / 1000} />
                    <b>{clock(shotAt)}</b>
                  </span>
                )}
                <i className={s.node} style={{ left: `${Math.min(along(from), 1) * 100}%` }} />
              </div>
              {mark || note ? (
                <p className={s.playerHint}>
                  {mark?.gear && <b>{`${mark.dir < 0 ? "‹‹" : "››"} ${mark.gear}x`}</b>}
                  {mark ? "Enter to play from here, Escape to return" : note}
                </p>
              ) : (
                <div className={s.pills} ref={buttons}>
                  {bars.map((b) => (
                    <button key={b.id} className={cx(s.pill, b.small && s.pillSmall, b.right && s.pushed)} aria-label={b.label} title={b.label} onClick={(e) => { if (e.detail) stage.current?.focus(); b.act(); touched(); }}>
                      <b.icon />{!b.small && <span>{b.short ?? b.label}</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {fast !== 0 && <span className={cx(s.puff, fast < 0 ? s.puffLeft : s.puffRight)} role="status">{fast < 0 ? <Rewind /> : <FastForward />}{`${HOLD_SPEED}x`}</span>}
      {showing && puff && !fast && !panel && !upNext && <span className={cx(s.puff, puff.side < 0 && s.puffLeft, puff.side > 0 && s.puffRight)}><puff.icon />{puff.text}</span>}

      {panel === "speed" && <SpeedPanel speed={speed} onClose={() => setPanel(null)} onPick={(v) => { kept.speed = v; setSpeed(v); }} />}
      {panel === "sound" && (
        <SoundPanel
          audios={feed.current?.audios ?? []} audio={audio} onAudio={pickAudio} subs={subs} chosen={chosen} size={size} onClose={() => setPanel(null)}
          onSubs={(x) => { setPicked(x); store.set(SUBS_KEY, subsChoice(x)); }}
          onSize={(z) => { setSize(z); store.set(SIZE_KEY, z); }}
        />
      )}
      {panel === "about" && <AboutPanel path={entry.path} onClose={() => setPanel(null)} />}
      {panel === "lights" && <LightsPanel house={house} onClose={() => setPanel(null)} />}
      {panel === "episodes" && series && (
        <EpisodesPanel series={series} path={entry.path} part={along(pos)} left={remaining} username={username} onClose={() => setPanel(null)} onPick={(ep) => (ep.entry.path === entry.path ? setPanel(null) : onAdvance({ entry: ep.entry, title: episodeTitle(series, ep), startAtMs: null }))} />
      )}

      {showing && upNext && (
        <div className={s.next}>
          <button onClick={() => onAdvance(upNext)}>
            <Picture urls={[thumbUrl(upNext.entry.path)]} />
            <span><small>{`${upNext.title.episode ? "Next episode" : "Up next"} in ${left}`}</small><b>{upNext.title.episode?.label ?? upNext.title.name}</b><small>Press to play now</small></span>
          </button>
          <Button onClick={() => setUpNext(null)}>Stay</Button>
        </div>
      )}
      {still && <Ask title={`Still watching ${title.episode ? title.name : "films"}?`} message={`${UNWATCHED} ${word}s have played with nobody touching anything.`} buttons={[{ label: "Keep watching", onClick: () => { kept.unwatched = 0; onAdvance(still); } }, { label: "Stop here", onClick: close }]} />}
      {startMs === null && saved && <ResumeAsk path={entry.path} title={title} posMs={saved.pos} durMs={saved.dur} onResume={() => setStartMs(saved.pos)} onAgain={() => setStartMs(0)} onBack={close} />}
      {trouble === "lost" && <Ask solid title="The hub stopped answering" message="Your place is kept. Try again in a moment." buttons={[{ label: "Close", onClick: close }]} />}
      {trouble === "error" && <Ask solid title={`This ${word} can't play in this browser`} message="Its picture or sound may be in a format the browser doesn't have. A copy in H.264 with AAC sound plays everywhere." buttons={[{ label: "Close", onClick: close }]} />}
    </div>
  );
}
