// Full-screen film player: the film, the remote and what is on screen when. PlayerParts and PlayerPanels draw it.
// What the stick taught us: the picture is drawn behind the app (so nothing here may be opaque), unsupported formats stall
// with no error (so a watchdog decides), `seeked` reports a stale time (so position is polled), and the remote's Play/Pause
// key is handled by the player itself (so JS only mirrors it). It also refuses every jump in an MKV, so those are fed to it
// in pieces (mkv/feed.ts), where a jump works.
import React, {useCallback, useContext, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, AppState, StyleSheet, View} from 'react-native';
import {KeplerVideoSurfaceView, MediaSource, VideoPlayer as W3CPlayer} from '@amazon-devices/react-native-w3cmedia';
import {fileUrl, HubError, knock, requestBytes, requestText} from '../api/hub';
import {get, resumeKey, set} from '../api/storage';
import {places} from './usePlaces';
import {HouseContext} from '../home/lights';
import {createRepeatCounter, useBack, useKeepAwake, useRemote} from '../tv/keys';
import {dark, ThemeContext} from '../ui/theme';
import {Gate} from './Gate';
import {Feed, openFeed} from './mkv/feed';
import {Track} from './mkv/mkv';
import {createPlaceGuard, createStallWatchdog, formatRisk} from './playability';
import {AboutPanel, EpisodesPanel, LightsPanel, SoundPanel, SpeedPanel} from './PlayerPanels';
import {ACCENT, Ask, BarButton, Controls, CUE_SIZES, CueSize, CueText, NextCard, Opening, Puff, PuffView, ResumeAsk} from './PlayerParts';
import {parseResume, placeToKeep, seekTarget, shouldOffer} from './resume';
import {createScan, SCAN_TICK_MS, ScanView, TAP_MS} from './scan';
import {countFrom, episodeTitle, FilmTitle, offerAt, offersAgain, Series, UP_NEXT_SECONDS} from './series';
import {Cue, cueAt, insideSubs, parseCues, pickSidecar, Sidecar, sidecars, subsChoice, trackLabels} from './subtitles';
import {DriveEntry} from './titles';
import {loadFolder} from './useFolder';

type Props = {
  entry: DriveEntry;
  row: DriveEntry[];
  lanBase: string;
  token: string;
  hubId: string;
  username: string;
  startAtMs: number | null;
  title: FilmTitle;
  onProgress?: (entry: DriveEntry, posMs: number, durMs: number) => void;
  onNext?: (entry: DriveEntry) => Next | null;
  /** The series this is an episode of: its episodes can be chosen while one plays. */
  series?: Series;
  /** Likes: what this film's goes to (the whole series, for an episode), or null for someone's own video. */
  rateId?: (entry: DriveEntry) => string | null;
  ratings?: Record<string, number>;
  onRate?: (id: string, rating: 1 | -1 | 0) => void;
  onClose: (lastEntry: DriveEntry) => void;
};

type Next = {entry: DriveEntry; title: FilmTitle; startAtMs: number | null};

type Phase = 'loading' | 'warn' | 'ask' | 'play' | 'stalled' | 'error' | 'lost';
type PanelName = 'episodes' | 'sound' | 'about' | 'lights' | 'speed';

const BAR_MS = 4000;
const ROW_MS = 10000;
const REST_MS = 3500;
const PUFF_MS = 800;
const SAME_RUN_MS = 900;
/** A jump that hasn't landed by now didn't. */
const LAND_MS = 4000;
/** Films in a row with no key pressed before it asks whether anyone is there. */
const UNWATCHED = 3;
const SUBS_KEY = 'drive-subs';
const SIZE_KEY = 'drive-cue-size';
const FOLDER_WAIT_MS = 2000;
const NO_JUMP = "Can't jump in this film";
/** `row` while the remote is on the pause screen's like and dislike. */
const RATE = 'rate';
const SEEK_KEYS: Record<string, 1 | -1> = {left: -1, skip_backward: -1, right: 1, skip_forward: 1};
const ms = (sec: number) => (Number.isFinite(sec) && sec > 0 ? Math.round(sec * 1000) : 0);

/** What stays the same from one film to the next. */
type Kept = {speed: number; /** The sound chosen, by name. */ audio: string | null; /** Films ended since the last key. */ unwatched: number};

/** Up next plays in the same screen: each film gets a fresh player, keyed by its path. */
export function VideoPlayer(props: Props) {
  const [cur, setCur] = useState<Next>({entry: props.entry, title: props.title, startAtMs: props.startAtMs});
  const kept = useRef<Kept>({speed: 1, audio: null, unwatched: 0}).current;
  useRemote(() => {
    kept.unwatched = 0;
  }, true);
  return (
    <ThemeContext.Provider value={dark}>
      <Gate key={cur.entry.path} path={cur.entry.path} lanBase={props.lanBase} token={props.token} onLeave={() => props.onClose(cur.entry)}>
        <Film {...props} {...cur} kept={kept} onAdvance={setCur} />
      </Gate>
    </ThemeContext.Provider>
  );
}

function Film(props: Props & {kept: Kept; onAdvance: (next: Next) => void}) {
  const {entry, lanBase, token, hubId, username, startAtMs, title, series, kept, rateId, ratings, onRate, onProgress, onNext, onAdvance, onClose} = props;
  const key = resumeKey(hubId, username, entry.path);
  const mkv = /\.mkv$/i.test(entry.name);
  const risks = useRef(formatRisk(entry.name)).current;
  const house = useContext(HouseContext);
  const [phase, setPhase] = useState<Phase>('loading');
  const [saved, setSaved] = useState<{pos: number; dur: number} | null>(null);
  const [startMs, setStartMs] = useState(startAtMs ?? 0);
  // Counts the replays that needed a new player.
  const [round, setRound] = useState(0);
  // The picture is there: the opening screen can go.
  const [opened, setOpened] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [over, setOver] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  const [ready, setReady] = useState(0);
  const [bar, setBar] = useState(true);
  const [poke, setPoke] = useState(0);
  /** The remote is on the row of buttons, starting at this one. */
  const [row, setRow] = useState<string | null>(null);
  const [panel, setPanel] = useState<PanelName | null>(null);
  const [resting, setResting] = useState(false);
  const [puff, setPuff] = useState<(Puff & {at: number; ms?: number}) | null>(null);
  const [speed, setSpeed] = useState(kept.speed);

  const player = useRef<W3CPlayer | null>(null);
  const feed = useRef<Feed | null>(null);
  const surface = useRef<string | null>(null);
  const pendingPlay = useRef<null | (() => void)>(null);
  const closed = useRef(false);
  // Nothing is saved until the film really plays on from there: a stalled or not-yet-seeked player reads 0,
  // and a refused jump isn't where it was sent.
  const place = useRef(createPlaceGuard(0));
  const failed = useRef(false);
  // An up next film can open just after Home was pressed.
  const away = useRef(AppState.currentState !== 'active');
  // The film has really played, so an error isn't the player refusing to open it.
  const played = useRef(false);
  /** Where a jump in a film read in pieces is going, until it has played on from there. */
  const target = useRef<number | null>(null);
  /** The hub is being asked whether it is there, and how often in a row the film has stood still. */
  const asking = useRef(false);
  const stalls = useRef(0);
  const watchdog = useRef(createStallWatchdog()).current;
  const repeat = useRef(createRepeatCounter()).current;
  const pausedByUser = useRef(false);
  const scan = useRef(createScan()).current;
  const scanTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [mark, setMark] = useState<ScanView | null>(null);
  // The subtitles there are, what was chosen for earlier films, and what was picked for this one (undefined: nothing yet).
  const [files, setFiles] = useState<Sidecar[]>([]);
  const [inside, setInside] = useState<Sidecar[]>([]);
  const [choice, setChoice] = useState<string | null>(null);
  const [picked, setPicked] = useState<Sidecar | null | undefined>(undefined);
  const [cueSize, setCueSize] = useState<CueSize>('medium');
  const [audio, setAudio] = useState<Track | null>(null);
  const [cues, setCues] = useState<Cue[]>([]);
  const [cue, setCue] = useState<string | null>(null);
  // A jump the player may refuse, and where the last one is heading until it lands.
  const jumped = useRef(false);
  const heading = useRef<{ms: number; until: number} | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [upNext, setUpNext] = useState<Next | null>(null);
  const [still, setStill] = useState<Next | null>(null);
  const [left, setLeft] = useState(UP_NEXT_SECONDS);
  // Select went down on the up next card. The next film waits for it to come up, or the release would answer its question.
  const taking = useRef(false);
  const keepsLeft = useRef<string | null>(null);
  /** The next episode was offered before the end of this one. */
  const offered = useRef(false);
  const latest = useRef({onProgress, onNext, upNext, free: true});
  latest.current = {onProgress, onNext, upNext, free: !upNext && !still && !panel && !row};

  const subs = [...files, ...inside];
  const chosen = picked === undefined ? pickSidecar(choice, subs) : picked;

  // Paused too: on Android the player is a window of its own, above the screensaver. Not while nobody answers.
  useKeepAwake(!still);

  // What to ask before the player exists: the format warning, then the resume question.
  useEffect(() => {
    let live = true;
    // The page behind may have been open for hours: another device may know better.
    (startAtMs === null ? places.sync({hubId, username, lanBase, token}) : Promise.resolve())
      .then(() => get(key))
      .catch(() => null)
      .then(raw => {
        if (!live) return;
        const r = parseResume(raw);
        const offer = startAtMs === null && r && shouldOffer(r.pos, r.dur) ? r : null;
        setSaved(offer);
        setPhase(risks.length ? 'warn' : offer ? 'ask' : 'play');
      });
    return () => {
      live = false;
    };
  }, [key, risks, startAtMs, hubId, username, lanBase, token]);

  const save = () => {
    const p = player.current;
    if (!p || failed.current) return;
    // A film read in pieces always goes where it is told, so a jump counts before it has played on from there.
    const to = place.current.trusted() ? ms(p.currentTime) : target.current;
    if (to === null) return;
    const durMs = ms(p.duration), posMs = to >= offerAt(series, entry.path, durMs) ? durMs : to;
    const value = placeToKeep(posMs, durMs, Date.now());
    if (!value) return;
    places.save({hubId, username, lanBase, token}, 'films', entry.path, value);
    latest.current.onProgress?.(entry, posMs, durMs);
  };

  /** Watch for a stall from here. Not once the film has ended: a refused jump leaves it standing there. */
  const watch = (p: W3CPlayer) => {
    if (!p.ended) watchdog.start(p.currentTime, Date.now());
  };

  /** Where the film is, or is about to be: the player gives the old place for a moment after a jump. */
  const where = (p: W3CPlayer) => {
    const at = ms(p.currentTime);
    const h = heading.current;
    if (h && Date.now() < h.until && Math.abs(at - h.ms) > 3000) return h.ms;
    heading.current = null;
    return at;
  };

  const stopScanTimer = () => {
    if (scanTimer.current) clearInterval(scanTimer.current);
    scanTimer.current = null;
  };

  /** Out of scan mode with no jump, and no longer waiting for a key to come up. */
  const dropScan = () => {
    stopScanTimer();
    scan.reset();
    setMark(null);
  };

  const teardown = async () => {
    watchdog.stop();
    jumped.current = false;
    heading.current = null;
    dropScan();
    pendingPlay.current = null;
    feed.current?.close();
    feed.current = null;
    const p = player.current;
    player.current = null;
    if (!p) return;
    try {
      p.pause();
    } catch {
      // Already torn down by the platform: deinitialize below still releases it.
    }
    await p.deinitialize().catch(() => {});
  };

  const fail = (why: 'stalled' | 'error' | 'lost') => {
    save();
    failed.current = true;
    teardown();
    setRow(null);
    setPanel(null);
    setPhase(why);
  };
  /** It stopped moving, or failed. Once it has played its format is fine, so ask the hub before saying why. */
  const stopped = async (why: 'stalled' | 'error') => {
    if (!played.current) return fail(why);
    const p = player.current;
    if (!p || asking.current) return;
    asking.current = true;
    const answer = await knock(lanBase);
    asking.current = false;
    if (closed.current || player.current !== p) return;
    if (answer === 'unreachable') return fail('lost');
    if (why === 'error') return fail('error');
    // Paused meanwhile: it is watched again when it plays.
    if (p.paused) return;
    // A slow hub gets one more wait.
    if (++stalls.current < 2) watch(p);
    else fail('error');
  };
  const failWith = (e: unknown) => fail(e instanceof HubError && e.kind === 'unreachable' ? 'lost' : 'error');

  const close = () => {
    if (closed.current) return;
    closed.current = true;
    save();
    teardown();
    onClose(entry);
  };

  // Player set-up, in the order the spike proved: initialise, source, then surface handle and play once the surface exists.
  useEffect(() => {
    if (phase !== 'play') return;
    let cancelled = false;
    const startSec = startMs / 1000;
    const gone = () => cancelled || closed.current;
    const url = fileUrl(lanBase, entry.path);
    /** The film's own tracks, or null for one only the plain player may manage. */
    const read = () =>
      openFeed((at, n, signal) => requestBytes(url, token, at, n, signal), MediaSource as any).catch(e => {
        if (e instanceof HubError) throw e;
        return null;
      });
    const open = async (plain: boolean) => {
      const f = mkv && !plain ? await read() : null;
      if (gone()) return f?.close();
      place.current = createPlaceGuard(startSec);
      // Told as a jump, so a refusal is noticed. Only the plain player refuses.
      jumped.current = !f && startSec > 0;
      if (jumped.current) place.current.jump(startSec);
      played.current = false;
      target.current = null;
      setBuffering(true);
      const p = new W3CPlayer();
      await p.initialize();
      if (gone()) {
        f?.close();
        p.deinitialize().catch(() => {});
        return;
      }
      p.autoplay = false;
      // A player that was let go has nothing more to say.
      const on = (name: string, g: () => void) => p.addEventListener(name, () => player.current === p && g());
      on('loadedmetadata', () => {
        if (!f && startSec > 0) p.currentTime = startSec;
      });
      on('waiting', () => setBuffering(true));
      on('canplay', () => setBuffering(false));
      on('playing', () => {
        setBuffering(false);
        setPlaying(true);
        setOver(false);
        setOpened(true);
        p.playbackRate = kept.speed;
        // The remote's Play key while scanning (the system plays the film itself): it carries on from where it was.
        if (scan.active() && !p.paused) leaveScan('playing');
        // Resumed from a pause (our Select or the system's Play/Pause key): watch again from here.
        if (pausedByUser.current) watch(p);
        pausedByUser.current = false;
      });
      on('pause', () => {
        setPlaying(false);
        pausedByUser.current = true;
        watchdog.stop();
        save();
      });
      on('ended', () => {
        setPlaying(false);
        setOver(true);
        watchdog.stop();
        dropScan();
        jumped.current = false;
        setRow(null);
        setPanel(null);
        place.current.ended(p.currentTime, p.duration);
        save();
        if (closed.current) return;
        const dur = ms(p.duration);
        if (latest.current.upNext || (offered.current && !offersAgain(offerAt(series, entry.path, dur), dur))) return;
        setLeft(UP_NEXT_SECONDS);
        const next = latest.current.onNext?.(entry) ?? null;
        if (next && ++kept.unwatched >= UNWATCHED) setStill(next);
        else setUpNext(next);
      });
      on('error', () => {
        // It may still manage the file by itself, without jumps.
        if (!f || played.current) return stopped('error');
        teardown().then(() => open(true)).catch(onFail);
      });
      player.current = p;
      feed.current = f;
      if (f) {
        const names = trackLabels(f.audios);
        const same = f.audios[names.indexOf(kept.audio ?? '')];
        if (same) f.setAudio(same);
        setAudio(f.audio());
        setInside(insideSubs(f.texts));
        f.attach(p as any, startMs, e => player.current === p && failWith(e));
      } else p.setSrcWithCustomHeaders(url, {Authorization: `Bearer ${token}`});
      const go = () => {
        p.setSurfaceHandle(surface.current!);
        // Home was pressed during the wait: it starts paused, as when Home is pressed while it plays.
        if (away.current) {
          pausedByUser.current = true;
          setOpened(true);
          return;
        }
        p.play();
        watchdog.start(0, Date.now());
      };
      if (surface.current) go();
      else pendingPlay.current = go;
    };
    const onFail = (e: unknown) => {
      if (!cancelled) failWith(e);
    };
    // The wait of a replay shows as loading; the finished player goes first.
    setBuffering(true);
    teardown()
      .then(() => open(false))
      .catch(onFail);
    return () => {
      cancelled = true;
    };
    // Set up once per film, and again for a replay that needs a new player: the phase only reaches 'play' once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, round]);

  // Position, stall check and the 5 s save, every 500 ms.
  useEffect(() => {
    if (phase !== 'play') return;
    let ticks = 0;
    const t = setInterval(() => {
      const p = player.current;
      if (!p) return;
      const sec = p.currentTime;
      const now = Date.now();
      if (jumped.current && place.current.refused(p.ended)) {
        jumped.current = false;
        heading.current = null;
        setNote(NO_JUMP);
        setPoke(x => x + 1);
      }
      setPos(where(p));
      setDur(ms(p.duration));
      setReady(feed.current?.readyMs() ?? 0);
      // A jump (or the resume) landed: the picture has to start moving again from here.
      if (place.current.tick(sec, now) && !p.paused) watch(p);
      if (place.current.trusted()) {
        played.current = true;
        target.current = null;
        stalls.current = 0;
      }
      const at = where(p), dur = ms(p.duration);
      if (at < offerAt(series, entry.path, dur)) offered.current = false;
      else if (!offered.current && !p.paused && !p.ended && latest.current.free && !scan.active()) {
        const next = latest.current.onNext?.(entry) ?? null;
        // Whether anyone is still there is asked at the end.
        if (next && kept.unwatched + 1 < UNWATCHED) {
          offered.current = true;
          kept.unwatched++;
          setLeft(countFrom(at, dur));
          setUpNext(next);
        }
      }
      // A slow network is no format this TV can't play; the feed itself says when the hub is gone.
      if (feed.current?.starved() && !p.paused) watch(p);
      else if (watchdog.tick(sec, now)) return void stopped('stalled');
      if (!p.paused && ++ticks % 10 === 0) save();
    }, 500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  /** Every jump goes through here. The watchdog and the saved place go by what the player does next. */
  const jumpTo = (p: W3CPlayer, targetMs: number) => {
    const from = p.currentTime;
    target.current = feed.current ? targetMs : null;
    if (feed.current) feed.current.seek(targetMs);
    else p.currentTime = targetMs / 1000;
    place.current.jump(targetMs / 1000);
    jumped.current = !feed.current;
    // The plain player won't get there in an MKV, so its own time is the true one.
    heading.current = mkv && !feed.current ? null : {ms: targetMs, until: Date.now() + LAND_MS};
    setNote(null);
    setPos(targetMs);
    if (!p.paused && !p.ended) watchdog.start(from, Date.now());
  };

  // Subtitle files beside the film. A slow or failed listing costs at most 2 s of subtitles, never the film.
  useEffect(() => {
    let live = true;
    const folder = entry.path.slice(0, Math.max(entry.path.lastIndexOf('/'), 0));
    const wait = new Promise<null>(res => setTimeout(() => res(null), FOLDER_WAIT_MS));
    Promise.all([
      Promise.race([loadFolder(lanBase, token, folder).catch(() => null), wait]),
      get(SUBS_KEY).catch(() => null),
      get(SIZE_KEY).catch(() => null),
    ]).then(([list, was, size]) => {
      if (!live) return;
      setFiles(sidecars(entry.name, list ?? []));
      setChoice(was);
      if (size && size in CUE_SIZES) setCueSize(size as CueSize);
    });
    return () => {
      live = false;
    };
  }, [entry, lanBase, token]);

  // The chosen file's cues, fetched with the same Bearer token as the film.
  const file = chosen && !chosen.track ? chosen.path : null;
  useEffect(() => {
    setCues([]);
    if (!file) return;
    let live = true;
    requestText(fileUrl(lanBase, file), {token})
      .then(t => live && setCues(parseCues(t)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [file, lanBase, token]);

  // The cue on screen, checked more often than the 500 ms position poll so lines land on time.
  const track = chosen?.track;
  useEffect(() => {
    setCue(null);
    if (phase !== 'play' || (!track && !cues.length)) return;
    const t = setInterval(() => {
      const p = player.current;
      if (p) setCue(cueAt(track ? feed.current?.cues(track) ?? [] : cues, p.currentTime));
    }, 200);
    return () => clearInterval(t);
  }, [cues, track, phase]);

  // Up next: `left` down to 1, then the next film plays here. It waits while this one is paused.
  useEffect(() => {
    if (!upNext) return;
    let n = left;
    const t = setInterval(() => {
      const p = player.current;
      if (taking.current || (p?.paused && !p.ended)) return;
      if (--n > 0) setLeft(n);
      else {
        clearInterval(t);
        onAdvance(upNext);
      }
    }, 1000);
    return () => clearInterval(t);
    // `left` was set together with the card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upNext, onAdvance]);

  // Leaving by any route (unmount included) still saves and releases the player.
  useEffect(
    () => () => {
      if (!closed.current) save();
      closed.current = true;
      teardown();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Leaving the app (Home) pauses; the player's pause listener saves the place. No auto-resume on return.
  // A scan ends too: the film is already paused, and saved, where it began. So does up next, which would play on unseen.
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => {
      away.current = s !== 'active';
      if (!away.current) return;
      dropScan();
      setUpNext(null);
      if (!player.current || player.current.paused) return;
      player.current.pause();
      // Still opening: it waits paused behind the controls, not the opening screen, which takes no keys.
      setOpened(true);
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The controls go after a while with no key; the row of buttons gets longer to choose from.
  useEffect(() => {
    setBar(true);
    if (panel) return;
    const t = setTimeout(
      () => {
        setBar(false);
        setRow(null);
        setNote(null);
      },
      row ? ROW_MS : BAR_MS,
    );
    return () => clearTimeout(t);
  }, [poke, opened, row, panel]);

  // Paused and left alone: the pause screen.
  const rating = row === RATE;
  const idle = opened && !playing && !over && !mark && (!row || rating) && !panel;
  useEffect(() => {
    if (idle && rating) return;
    setResting(false);
    if (!idle) return;
    const t = setTimeout(() => setResting(true), REST_MS);
    return () => clearTimeout(t);
  }, [idle, poke, rating]);

  useEffect(() => {
    if (!puff) return;
    const t = setTimeout(() => setPuff(null), PUFF_MS);
    return () => clearTimeout(t);
  }, [puff]);

  const startAgain = () => {
    const p = player.current;
    if (!p) return;
    setRow(null);
    if (mkv && !feed.current) {
      // It can't jump, back to its start included.
      setStartMs(0);
      setPos(0);
      setRound(n => n + 1);
    } else {
      jumpTo(p, 0);
      p.play();
      watch(p);
    }
  };

  const toggle = () => {
    const p = player.current;
    if (!p) return;
    if (p.ended) return startAgain();
    setPuff({icon: p.paused ? 'play' : 'pause', side: 0, at: Date.now()});
    if (p.paused) p.play();
    else p.pause();
  };

  const seekDown = (k: string) => {
    if (!player.current) return;
    scan.down(k, SEEK_KEYS[k], Date.now());
    scanTimer.current ??= setInterval(() => {
      const p = player.current;
      if (!p) return;
      const film = () => ({posMs: where(p), durMs: ms(p.duration), playing: !p.paused && !p.ended});
      if (scan.tick(Date.now(), film)) p.pause();
      setMark(scan.view());
    }, SCAN_TICK_MS);
  };

  const seekUp = (k: string) => {
    const p = player.current;
    if (scan.up(k) === 'tap' && p) {
      const by = SEEK_KEYS[k] * TAP_MS;
      jumpTo(p, seekTarget(where(p), ms(p.duration), by));
      // Taps in a row add up.
      setPuff(was => {
        const run = was?.ms && Math.sign(was.ms) === Math.sign(by) && Date.now() - was.at < SAME_RUN_MS ? was.ms + by : by;
        return {icon: by < 0 ? 'rewind' : 'fast-forward', text: `${by < 0 ? '−' : '+'}${Math.abs(run) / 1000} s`, side: SEEK_KEYS[k], at: Date.now(), ms: run};
      });
    }
    if (!scan.holding()) stopScanTimer();
    setMark(scan.view());
    setPoke(x => x + 1);
  };

  /** Select goes to the marker and plays; Back carries on from where the film was, with no jump. */
  const leaveScan = (how: 'accept' | 'return' | 'playing') => {
    const p = player.current;
    const end = scan.end();
    stopScanTimer();
    setMark(null);
    setPoke(x => x + 1);
    if (!p || !end) return;
    if (how === 'accept') {
      jumpTo(p, end.markerMs);
      p.play();
      watch(p);
    } else if (how === 'return' && end.wasPlaying) p.play();
  };

  const openPanel = (name: PanelName) => {
    dropScan();
    setPuff(null);
    setPanel(name);
  };
  const closePanel = () => {
    setPanel(null);
    setPoke(x => x + 1);
  };

  const next = series ? onNext?.(entry) ?? null : null;
  const button = (id: string, icon: BarButton['icon'], label: string, onPress: () => void, right?: boolean): BarButton => ({id, icon, label, onPress, right});
  const buttons = [
    series && button('episodes', 'list', 'Episodes', () => openPanel('episodes')),
    button('sound', 'captions', 'Subtitles', () => openPanel('sound')),
    button('about', 'info', 'About', () => openPanel('about')),
    house && button('lights', 'lightbulb', 'Lights', () => openPanel('lights')),
    button('speed', 'gauge', 'Speed', () => openPanel('speed')),
    next && button('next', 'skip-forward', 'Next', () => onAdvance(next), true),
    button('again', 'rotate-ccw', 'Start over', startAgain, true),
  ]
    .filter(b => !!b)
    // Coming back from a panel, the button that opened it has the focus.
    .map((b): BarButton => ({...b, preferred: b.id === row, onPress: () => {
      setRow(b.id);
      b.onPress();
    }}));

  const rated = onRate && rateId?.(entry);
  const rates = rated
    ? ([1, -1] as const).map(v => {
        const picked = ratings?.[rated] === v;
        const label = v > 0 ? (picked ? 'Liked' : 'Like') : picked ? 'Disliked' : 'Dislike';
        return {...button(`${v}`, v > 0 ? 'thumbs-up' : 'thumbs-down', label, () => onRate(rated, picked ? 0 : v)), picked, preferred: v > 0};
      })
    : [];

  useRemote(e => {
    // Back is BackHandler's alone: cancelling up next here too would let it close the player as well.
    if (e.type === 'back') return;
    if (e.action === 1) {
      repeat.up();
      if (e.type === 'select' && taking.current) {
        taking.current = false;
        if (upNext) onAdvance(upNext);
        return;
      }
      return SEEK_KEYS[e.type] ? seekUp(e.type) : undefined;
    }
    const n = repeat.down(e.type);
    if (panel) {
      if (e.type === 'left' && n === 0 && !keepsLeft.current) closePanel();
      return;
    }
    if (row) {
      if (e.type === 'up' && n === 0) setRow(null);
      if (e.type === 'down' && n === 0 && rating) setRow(buttons[0].id);
      return setPoke(x => x + 1);
    }
    if (upNext) {
      if (e.type === 'select') {
        if (n === 0) taking.current = true;
        return;
      }
      // Any other key stays on this film and then does its usual job.
      setUpNext(null);
    }
    if (e.type === 'select') {
      if (n === 0) scan.active() ? leaveScan('accept') : toggle();
    } else if (SEEK_KEYS[e.type]) {
      // A repeat belongs to a key that did something else first, such as closing a panel.
      if (n === 0) seekDown(e.type);
    }
    else if (e.type === 'up' || e.type === 'down') {
      if (n === 0 && !scan.active() && !scan.holding()) {
        if (e.type === 'up' && resting && rates.length) setRow(RATE);
        else if (e.type === 'up') openPanel('sound');
        else setRow(buttons[0].id);
      }
    } else return;
    setPoke(x => x + 1);
  }, phase === 'play' && opened && !still);

  // Back goes one step at a time: the panel, the buttons, the card, the scan, the controls, then the film.
  useBack(() => {
    if (panel) closePanel();
    else if (row) setRow(null);
    else if (upNext) setUpNext(null);
    else if (still) setStill(null);
    else if (scan.active()) leaveScan('return');
    else if (phase === 'play' && opened && bar && playing) setBar(false);
    else close();
    return true;
  }, true);

  const begin = (atMs: number) => {
    setStartMs(atMs);
    setPhase('play');
  };
  const pickAudio = useCallback(
    (t: Track) => {
      const f = feed.current;
      if (!f) return;
      f.setAudio(t);
      kept.audio = trackLabels(f.audios)[f.audios.indexOf(t)];
      setAudio(t);
    },
    [kept],
  );

  const showing = phase === 'play' && opened;
  const ui = showing && !upNext && !still && (!!mark || !!row || !!panel || !playing || bar);
  const source = {lanBase, token};
  const word = title.episode ? 'episode' : 'film';

  return (
    <View style={styles.root}>
      {phase === 'play' && (
        <KeplerVideoSurfaceView
          style={styles.video}
          onSurfaceViewCreated={(h: string) => {
            surface.current = h;
            pendingPlay.current?.();
            pendingPlay.current = null;
          }}
          onSurfaceViewDestroyed={() => {
            surface.current = null;
            player.current?.clearSurfaceHandle('');
          }}
        />
      )}

      {(phase === 'loading' || (phase === 'play' && !opened)) && <Opening entry={entry} title={title} {...source} />}
      {showing && buffering && !mark && !over && <ActivityIndicator style={styles.spinner} size="large" color={ACCENT} />}
      {showing && cue && !mark && !resting && !(upNext && over) && !still && <CueText text={cue} size={cueSize} raised={(ui && !panel) || !!upNext} panel={!!panel} />}

      {ui && (
        <Controls
          entry={entry}
          title={title}
          {...source}
          posMs={pos}
          durMs={dur}
          readyMs={ready}
          speed={speed}
          mark={mark}
          note={note}
          buttons={buttons}
          rates={rates}
          rating={rating}
          row={!!row && !rating}
          panel={!!panel}
          resting={resting}
          nextLabel={next?.title.episode?.label ?? null}
        />
      )}
      {showing && puff && !panel && !upNext && <PuffView {...puff} />}

      {panel === 'speed' && (
        <SpeedPanel
          speed={speed}
          onPick={v => {
            kept.speed = v;
            setSpeed(v);
            if (player.current) player.current.playbackRate = v;
          }}
        />
      )}
      {panel === 'sound' && (
        <SoundPanel
          audios={feed.current?.audios ?? []}
          audio={audio}
          onAudio={pickAudio}
          subs={subs}
          chosen={chosen}
          onSubs={s => {
            setPicked(s);
            set(SUBS_KEY, subsChoice(s)).catch(() => {});
          }}
          size={cueSize}
          onSize={z => {
            setCueSize(z);
            set(SIZE_KEY, z).catch(() => {});
          }}
        />
      )}
      {panel === 'about' && <AboutPanel path={entry.path} {...source} />}
      {panel === 'lights' && <LightsPanel hubId={hubId} keepsLeft={keepsLeft} />}
      {panel === 'episodes' && series && (
        <EpisodesPanel
          series={series}
          path={entry.path}
          posMs={pos}
          durMs={dur}
          hubId={hubId}
          username={username}
          {...source}
          onPick={e => (e.entry.path === entry.path ? closePanel() : onAdvance({entry: e.entry, title: episodeTitle(series, e), startAtMs: null}))}
        />
      )}

      {showing && upNext && <NextCard entry={upNext.entry} title={upNext.title} left={left} {...source} />}

      {still && (
        <Ask
          title={`Still watching ${title.episode ? title.name : 'films'}?`}
          message={`${UNWATCHED} ${word}s have played with no button pressed.`}
          buttons={[
            {label: 'Keep watching', onPress: () => onAdvance(still)},
            {label: 'Stop here', onPress: close},
          ]}
        />
      )}
      {phase === 'warn' && (
        <Ask
          solid
          title="This may not play on this TV"
          message={`It looks like ${risks.join(' and ')}, which this TV often can't play.`}
          buttons={[
            {label: 'Try anyway', onPress: () => setPhase(saved ? 'ask' : 'play')},
            {label: 'Back', onPress: close, preferred: true},
          ]}
        />
      )}
      {phase === 'ask' && saved && (
        <ResumeAsk entry={entry} title={title} posMs={saved.pos} durMs={saved.dur} {...source} onResume={() => begin(saved.pos)} onAgain={() => begin(0)} />
      )}
      {phase === 'stalled' && (
        <Ask
          solid
          title={`This ${word} can't play on this TV`}
          message="Its picture or sound is in a format this TV can't play. A 1080p copy with AAC sound will play."
          buttons={[{label: 'Close', onPress: close}]}
        />
      )}
      {phase === 'error' && <Ask solid title={`Couldn't play this ${word}`} buttons={[{label: 'Close', onPress: close}]} />}
      {phase === 'lost' && (
        <Ask solid title="The hub stopped answering" message="Your place is kept. Try again in a moment." buttons={[{label: 'Close', onPress: close}]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: 'transparent'},
  video: {...StyleSheet.absoluteFillObject},
  spinner: {...StyleSheet.absoluteFillObject},
});
