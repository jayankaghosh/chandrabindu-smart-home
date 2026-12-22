// Full-screen film player. Port of TvVideo in the Android TV app, plus what the stick taught us:
// the picture is drawn behind the app (so nothing here may be opaque), unsupported formats stall with
// no error (so a watchdog decides), `seeked` reports a stale time (so position is polled), and the
// remote's Play/Pause key is handled by the player itself (so JS only mirrors it). It also refuses every jump in an
// MKV, so those play in the hub's MP4 form when it has one.
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, AppState, StyleSheet, Text, View} from 'react-native';
import {KeplerVideoSurfaceView, VideoPlayer as W3CPlayer} from '@amazon-devices/react-native-w3cmedia';
import {fileUrl, HubError, playableAsMp4, requestText} from '../api/hub';
import {get, remove, resumeKey, set} from '../api/storage';
import {DriveEntry} from './titles';
import {Cue, cueAt, parseCues, pickSidecar, Sidecar, sidecars, subsChoice} from './subtitles';
import {loadFolder} from './useFolder';
import {clock, formatResume, parseResume, progressAction, seekTarget, shouldOffer} from './resume';
import {createScan, SCAN_TICK_MS, ScanView, TAP_MS} from './scan';
import {createPlaceGuard, createStallWatchdog, formatRisk} from './playability';
import {createRepeatCounter, useBack, useKeepAwake, useRemote} from '../tv/keys';
import {Button} from '../ui/Button';
import {Focusable} from '../ui/Focusable';
import {Icon} from '../ui/Icon';
import {Modal} from '../ui/Modal';
import {SAFE, Tw} from '../ui/theme';

type Props = {
  entry: DriveEntry;
  row: DriveEntry[];
  lanBase: string;
  token: string;
  hubId: string;
  username: string;
  startAtMs: number | null;
  title: string;
  onProgress?: (entry: DriveEntry, posMs: number, durMs: number) => void;
  onNext?: (entry: DriveEntry) => Next | null;
  /** An episode of a series: up next reads "Next episode". */
  series?: boolean;
  onClose: (lastEntry: DriveEntry) => void;
};

type Next = {entry: DriveEntry; title: string; startAtMs: number | null};

type Phase = 'loading' | 'warn' | 'ask' | 'play' | 'stalled' | 'error';

const BAR_MS = 4000;
const UP_NEXT_SECONDS = 10;
const SUBS_KEY = 'drive-subs';
const FOLDER_WAIT_MS = 2000;
const NO_JUMP = "Can't jump in this video";
const NOT_YET = "Can't jump yet. The hub is still preparing this film.";
// Android's caption size (5.33% of the screen height) times 1.3, on the 540 dp tall layout.
const CUE_SIZE = Math.round(540 * 0.0533 * 1.3);
const SEEK_KEYS: Record<string, 1 | -1> = {left: -1, skip_backward: -1, right: 1, skip_forward: 1};
const ms = (sec: number) => (Number.isFinite(sec) && sec > 0 ? Math.round(sec * 1000) : 0);

/**
 * Whether to open a film in the hub's MP4 form; null for files that need no asking, and an answer of null when the hub
 * gave none in time. `afresh`: don't go by an earlier answer.
 */
type AskMp4 = (entry: DriveEntry, afresh?: boolean) => Promise<boolean | null> | null;

/** Up next plays in the same screen: each film gets a fresh player, keyed by its path. */
export function VideoPlayer(props: Props) {
  const [cur, setCur] = useState<Next>({
    entry: props.entry,
    title: props.title,
    startAtMs: props.startAtMs,
  });
  const {lanBase, token} = props;
  // Paused too: on Android the player is a window of its own, above the screensaver.
  useKeepAwake(true);
  // The last film asked about: up next asks early, and the film that then opens takes the same answer.
  // An early failure is forgotten, so the film asks again when it opens. If it opened meanwhile, it asks when a jump is
  // refused or it is replayed.
  const asked = useRef<{path: string; mp4: Promise<boolean | null>; ctl: AbortController} | null>(null);
  const askMp4 = useCallback<AskMp4>(
    (entry, afresh = false) => {
      if (!/\.mkv$/i.test(entry.name)) return null;
      if (afresh || asked.current?.path !== entry.path) {
        asked.current?.ctl.abort();
        const ctl = new AbortController();
        const mp4 = playableAsMp4(lanBase, entry.path, token, ctl.signal).catch(e => {
          if (afresh && asked.current?.ctl === ctl) asked.current = null;
          // An older hub never will.
          return e instanceof HubError && e.status === 404 ? false : null;
        });
        asked.current = {path: entry.path, mp4, ctl};
      }
      return asked.current!.mp4;
    },
    [lanBase, token],
  );
  useEffect(
    () => () => {
      asked.current?.ctl.abort();
      asked.current = null;
    },
    [],
  );
  return <Film key={cur.entry.path} {...props} {...cur} askMp4={askMp4} onAdvance={setCur} />;
}

function Film(props: Props & {askMp4: AskMp4; onAdvance: (next: Next) => void}) {
  const {entry, lanBase, token, hubId, username, startAtMs, title, askMp4, onProgress, onNext, onAdvance, onClose} = props;
  const key = resumeKey(hubId, username, entry.path);
  const risks = useRef(formatRisk(entry.name)).current;
  const [phase, setPhase] = useState<Phase>('loading');
  const [saved, setSaved] = useState(0);
  const [startMs, setStartMs] = useState(startAtMs ?? 0);
  // Counts the replays and jumps that opened the film again.
  const [round, setRound] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  const [bar, setBar] = useState(true);
  const [poke, setPoke] = useState(0);

  const player = useRef<W3CPlayer | null>(null);
  const surface = useRef<string | null>(null);
  const pendingPlay = useRef<null | (() => void)>(null);
  const closed = useRef(false);
  // Nothing is saved until the film really plays on from there: a stalled or not-yet-seeked player reads 0,
  // and a refused jump isn't where it was sent.
  const place = useRef(createPlaceGuard(0));
  const failed = useRef(false);
  // An up next film can open just after Home was pressed.
  const away = useRef(AppState.currentState !== 'active');
  // The film has really played, so an error isn't the hub refusing to open it.
  const played = useRef(false);
  const asMp4 = useRef(false);
  /** The last position read, in seconds. */
  const reached = useRef(0);
  // The original was opened in the middle of a film the MP4 form had been playing.
  const carriedOn = useRef(false);
  const watchdog = useRef(createStallWatchdog()).current;
  const repeat = useRef(createRepeatCounter()).current;
  const pausedByUser = useRef(false);
  const scan = useRef(createScan()).current;
  const scanTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [mark, setMark] = useState<ScanView | null>(null);
  const [subs, setSubs] = useState<Sidecar[]>([]);
  const [chosen, setChosen] = useState<Sidecar | null>(null);
  const [cues, setCues] = useState<Cue[]>([]);
  const [cue, setCue] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  // A jump whose outcome isn't known yet, where the last one was heading, and the note when the player refused it.
  const jumped = useRef(false);
  const headingMs = useRef(0);
  // The last jump went to a place picked by scanning, not a few seconds on.
  const chosenPlace = useRef(false);
  const [noJump, setNoJump] = useState<string | null>(null);
  // After a refused jump: the question to the hub that is out, and its yes until the film can reopen.
  const asking = useRef<object | null>(null);
  const mp4Ready = useRef(false);
  // The MP4 form didn't open, so there is no use asking for it again.
  const mp4Failed = useRef(false);
  // Reopened for a jump, so the film had been playing.
  const midFilm = useRef(false);
  const [upNext, setUpNext] = useState<Next | null>(null);
  const [left, setLeft] = useState(UP_NEXT_SECONDS);
  // Select went down on the up next card. The next film waits for it to come up, or the release would answer its question.
  const taking = useRef(false);
  const latest = useRef({onProgress, onNext});
  latest.current = {onProgress, onNext};

  // Asked at once, so the wait also runs behind the questions below.
  useEffect(() => void askMp4(entry), [askMp4, entry]);

  // What to ask before the player exists: the format warning, then the resume question.
  useEffect(() => {
    let live = true;
    get(key)
      .catch(() => null)
      .then(raw => {
        if (!live) return;
        const r = parseResume(raw);
        const offer = startAtMs === null && r && shouldOffer(r.pos, r.dur) ? r.pos : 0;
        setSaved(offer);
        setPhase(risks.length ? 'warn' : offer ? 'ask' : 'play');
      });
    return () => {
      live = false;
    };
  }, [key, risks, startAtMs]);

  const save = () => {
    const p = player.current;
    if (!p || !place.current.trusted() || failed.current) return;
    const posMs = ms(p.currentTime), durMs = ms(p.duration);
    const action = progressAction(posMs, durMs, false);
    if (action === 'skip') return;
    (action === 'write' ? set(key, formatResume(posMs, durMs, Date.now())) : remove(key)).catch(() => {});
    latest.current.onProgress?.(entry, posMs, durMs);
  };

  /** Watch for a stall from here. Not once the film has ended: a refused jump leaves it standing there. */
  const watch = (p: W3CPlayer) => {
    if (!p.ended) watchdog.start(p.currentTime, Date.now());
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

  const forgetJump = () => {
    jumped.current = mp4Ready.current = false;
    asking.current = null;
  };

  const teardown = async () => {
    watchdog.stop();
    forgetJump();
    dropScan();
    pendingPlay.current = null;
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

  const fail = (why: 'stalled' | 'error') => {
    failed.current = true;
    teardown();
    setPhase(why);
  };

  const close = () => {
    if (closed.current) return;
    closed.current = true;
    save();
    teardown();
    onClose(entry);
  };

  // Player set-up, in the order the spike proved: initialise, source with the Bearer header, then
  // surface handle and play once the surface exists.
  useEffect(() => {
    if (phase !== 'play') return;
    let cancelled = false;
    const startSec = startMs / 1000;
    const open = async (mp4: boolean, carryOnSec: number | null = null) => {
      if (cancelled || closed.current) return;
      place.current = createPlaceGuard(startSec);
      const from = carryOnSec ?? startSec;
      // Told as a jump, so a refusal is noticed. Only the original refuses.
      jumped.current = !mp4 && from > 0;
      headingMs.current = ms(from);
      chosenPlace.current = false;
      if (jumped.current) place.current.jump(from);
      carriedOn.current = !!carryOnSec;
      asMp4.current = mp4;
      played.current = false;
      reached.current = 0;
      setBuffering(true);
      const p = new W3CPlayer();
      await p.initialize();
      if (cancelled || closed.current) {
        p.deinitialize().catch(() => {});
        return;
      }
      p.autoplay = false;
      // A player that was let go has nothing more to say.
      const on = (name: string, f: () => void) => p.addEventListener(name, () => player.current === p && f());
      on('loadedmetadata', () => {
        if (from > 0) p.currentTime = from;
      });
      on('waiting', () => setBuffering(true));
      on('canplay', () => setBuffering(false));
      on('playing', () => {
        setBuffering(false);
        setPlaying(true);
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
        watchdog.stop();
        dropScan();
        forgetJump();
        place.current.ended(p.currentTime, p.duration);
        save();
        if (!closed.current) {
          const next = latest.current.onNext?.(entry) ?? null;
          setUpNext(next);
          if (next) askMp4(next.entry, true);
        }
      });
      on('error', () => {
        // The hub can take back the MP4 form between its answer and here (409): play the file itself, once.
        if (!mp4 || played.current) return fail('error');
        mp4Failed.current = true;
        // After a refused resume it may have been playing for a while, from the start: then carry on from there.
        const at = reached.current;
        const carryOn = at >= 1 && Math.abs(at - startSec) >= 3 ? at : midFilm.current ? startSec : null;
        teardown().then(() => open(false, carryOn)).catch(onFail);
      });
      player.current = p;
      p.setSrcWithCustomHeaders(fileUrl(lanBase, entry.path, mp4), {Authorization: `Bearer ${token}`});
      const go = () => {
        p.setSurfaceHandle(surface.current!);
        // Home was pressed during the wait: it starts paused, as when Home is pressed while it plays.
        if (away.current) {
          pausedByUser.current = true;
          return;
        }
        p.play();
        watchdog.start(0, Date.now());
      };
      if (surface.current) go();
      else pendingPlay.current = go;
    };
    const onFail = () => {
      if (!cancelled) fail('error');
    };
    // The wait of a replay shows as loading; the finished player goes first.
    setBuffering(true);
    teardown()
      .then(() => askMp4(entry))
      .then(mp4 => open(mp4 === true))
      .catch(onFail);
    return () => {
      cancelled = true;
    };
    // Set up once per film, and again for a replay or a jump that needs a new player: the phase only reaches 'play' once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, round]);

  /** The player refused a jump: the hub may have the form that can by now. The film plays on meanwhile. */
  const jumpRefused = () => {
    if (asking.current) return;
    const say = (note: string) => {
      setNoJump(note);
      setPoke(x => x + 1);
    };
    const answer = asMp4.current || mp4Failed.current ? null : askMp4(entry, true);
    if (!answer) return say(NO_JUMP);
    const ask = (asking.current = {});
    answer.then(mp4 => {
      if (asking.current !== ask) return;
      asking.current = null;
      if (mp4) mp4Ready.current = true;
      else say(mp4 === null ? NOT_YET : NO_JUMP);
    });
  };

  // Position, stall check and the 5 s save, every 500 ms.
  useEffect(() => {
    if (phase !== 'play') return;
    let ticks = 0;
    const t = setInterval(() => {
      const p = player.current;
      if (!p) return;
      const sec = p.currentTime;
      setPos(ms(sec));
      setDur(ms(p.duration));
      reached.current = sec;
      const now = Date.now();
      // Not under a pause, a scan or a key that is down: the film reopens playing.
      if (mp4Ready.current && !p.paused && !scan.holding()) {
        mp4Ready.current = false;
        // `startMs` here is still where the film first opened: a refused resume isn't mid-film.
        // A tap before the film got there goes to it after all, or it would cost the saved place.
        const target = chosenPlace.current || ms(sec) >= startMs ? headingMs.current : Math.max(headingMs.current, startMs);
        midFilm.current = target !== startMs;
        setStartMs(target);
        setRound(n => n + 1);
        return;
      }
      // The original can't carry on where the MP4 form stopped: better to stop than to start the film again.
      if (carriedOn.current && place.current.refused(p.ended)) return fail('error');
      if (jumped.current && place.current.refused(p.ended)) {
        jumped.current = false;
        jumpRefused();
      }
      // A jump (or the resume) landed: the picture has to start moving again from here.
      if (place.current.tick(sec, now) && !p.paused) watch(p);
      if (place.current.trusted()) played.current = true;
      if (watchdog.tick(sec, now)) return fail('stalled');
      if (!p.paused && ++ticks % 10 === 0) save();
    }, 500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  /** Every jump goes through here. The player may refuse it, so the watchdog and the saved place go by what it does next. */
  const jumpTo = (p: W3CPlayer, targetMs: number, chosen = false) => {
    const from = p.currentTime;
    p.currentTime = targetMs / 1000;
    place.current.jump(targetMs / 1000);
    jumped.current = true;
    headingMs.current = targetMs;
    chosenPlace.current = chosen;
    setNoJump(null);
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
    ]).then(([list, choice]) => {
      if (!live) return;
      const found = sidecars(entry.name, list ?? []);
      setSubs(found);
      setChosen(pickSidecar(choice, found));
    });
    return () => {
      live = false;
    };
  }, [entry, lanBase, token]);

  // The chosen file's cues, fetched with the same Bearer token as the film.
  useEffect(() => {
    setCues([]);
    if (!chosen) return;
    let live = true;
    requestText(fileUrl(lanBase, chosen.path), {token})
      .then(t => live && setCues(parseCues(t)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [chosen, lanBase, token]);

  // The cue on screen, checked more often than the 500 ms position poll so lines land on time.
  useEffect(() => {
    setCue(null);
    if (phase !== 'play' || !cues.length) return;
    const t = setInterval(() => player.current && setCue(cueAt(cues, player.current.currentTime)), 200);
    return () => clearInterval(t);
  }, [cues, phase]);

  // Up next: 10 to 1, then the next film plays here.
  useEffect(() => {
    if (!upNext) return;
    let n = UP_NEXT_SECONDS;
    setLeft(n);
    const t = setInterval(() => {
      if (taking.current) return;
      if (--n > 0) setLeft(n);
      else {
        clearInterval(t);
        onAdvance(upNext);
      }
    }, 1000);
    return () => clearInterval(t);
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
      if (player.current && !player.current.paused) player.current.pause();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setBar(true);
    const t = setTimeout(() => {
      setBar(false);
      setNoJump(null);
    }, BAR_MS);
    return () => clearTimeout(t);
  }, [poke, phase]);

  const toggle = () => {
    const p = player.current;
    if (!p) return;
    if (p.ended && /\.mkv$/i.test(entry.name) && !asMp4.current) {
      // It can't jump, back to its start included. By now the hub may have the form that can.
      forgetJump();
      askMp4(entry, true);
      setStartMs(0);
      setPos(0);
      setRound(n => n + 1);
    } else if (p.ended) {
      jumpTo(p, 0, true);
      p.play();
      watch(p);
    } else if (p.paused) p.play();
    else p.pause();
  };

  const seekDown = (key: string) => {
    if (!player.current) return;
    scan.down(key, SEEK_KEYS[key], Date.now());
    scanTimer.current ??= setInterval(() => {
      const p = player.current;
      if (!p) return;
      const film = () => ({posMs: ms(p.currentTime), durMs: ms(p.duration), playing: !p.paused && !p.ended});
      if (scan.tick(Date.now(), film)) p.pause();
      setMark(scan.view());
    }, SCAN_TICK_MS);
  };

  const seekUp = (key: string) => {
    const p = player.current;
    if (scan.up(key) === 'tap' && p) jumpTo(p, seekTarget(ms(p.currentTime), ms(p.duration), SEEK_KEYS[key] * TAP_MS));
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
      jumpTo(p, end.markerMs, true);
      p.play();
      watch(p);
    } else if (how === 'return' && end.wasPlaying) p.play();
  };

  const choose = (s: Sidecar | null) => {
    setChosen(s);
    set(SUBS_KEY, subsChoice(s)).catch(() => {});
    setPicking(false);
  };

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
    } else if (SEEK_KEYS[e.type]) seekDown(e.type);
    else if (e.type === 'up') {
      if (n === 0 && !scan.active()) {
        dropScan();
        setPicking(true);
      }
    } else if (e.type !== 'down') return;
    setPoke(x => x + 1);
  }, phase === 'play' && !picking);

  // Back closes the subtitle panel, cancels up next or leaves scan mode before it closes the player.
  useBack(() => {
    if (picking) setPicking(false);
    else if (upNext) setUpNext(null);
    else if (scan.active()) leaveScan('return');
    else close();
    return true;
  }, true);

  const shown = mark?.markerMs ?? pos;
  const along = (at: number) => `${dur > 0 ? Math.min(at / dur, 1) * 100 : 0}%` as const;

  const begin = (atMs: number) => {
    setStartMs(atMs);
    setPhase('play');
  };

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

      {phase === 'play' && buffering && <ActivityIndicator style={styles.spinner} size="large" color={Tw.slate300} />}

      {phase === 'play' && cue && (
        <View style={[styles.cueWrap, (bar || !playing || mark) && !upNext && styles.cueRaised]} pointerEvents="none">
          <Text style={styles.cue}>{cue}</Text>
        </View>
      )}

      {phase === 'play' && (bar || !playing || mark) && !upNext && (
        <View style={styles.bar}>
          <View style={styles.barRow}>
            {mark?.gear ? (
              <Text style={styles.gear}>{`${mark.dir > 0 ? '▶▶' : '◀◀'} ${mark.gear}x`}</Text>
            ) : playing ? (
              <View style={styles.pause}>
                <View style={styles.pauseBar} />
                <View style={styles.pauseBar} />
              </View>
            ) : (
              <Icon name="play" size={28} />
            )}
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.time}>{dur > 0 ? `${clock(shown)} / ${clock(dur)}` : clock(shown)}</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, mark && styles.faint, {width: along(mark?.fromMs ?? pos)}]} />
            {mark && <View style={[styles.marker, {left: along(mark.markerMs)}]} />}
          </View>
          {mark ? (
            <Text style={styles.hint}>Select to play from here, Back to return</Text>
          ) : noJump ? (
            <Text style={styles.hint}>{noJump}</Text>
          ) : (
            subs.length > 0 && <Text style={styles.hint}>Up: subtitles ({chosen?.label ?? 'off'})</Text>
          )}
        </View>
      )}

      {phase === 'play' && picking && (
        <View style={styles.panel} pointerEvents="box-none">
          <View style={styles.panelBox}>
            <Text style={styles.panelTitle}>Subtitles</Text>
            {[null, ...subs].map(s => {
              const on = (s?.path ?? null) === (chosen?.path ?? null);
              return (
                <Focusable
                  key={s?.path ?? 'off'}
                  preferred={on}
                  scale={1.02}
                  radius={12}
                  style={[styles.row, on && styles.rowOn]}
                  onPress={() => choose(s)}>
                  <View style={styles.rowInner}>
                    <View style={!on && styles.hidden}>
                      <Icon name="check" size={18} />
                    </View>
                    <Text style={styles.rowText} numberOfLines={1}>
                      {s?.label ?? 'Off'}
                    </Text>
                  </View>
                </Focusable>
              );
            })}
            {subs.length === 0 && (
              <Text style={styles.empty}>This film has no subtitles. Put a .srt file in its folder.</Text>
            )}
          </View>
        </View>
      )}

      {phase === 'play' && upNext && (
        <View style={styles.next}>
          <Text style={styles.nextIn}>
            {props.series ? 'Next episode' : 'Up next'} in {left}
          </Text>
          <Text style={styles.nextTitle} numberOfLines={2}>
            {upNext.title}
          </Text>
          <Text style={styles.nextHint}>Select to play now, Back to stay here</Text>
        </View>
      )}

      {phase === 'warn' && (
        <Modal
          title="This may not play on this TV"
          message={`It looks like ${risks.join(' and ')}, which this TV often can't play.`}>
          <Button label="Try anyway" onPress={() => setPhase(saved ? 'ask' : 'play')} />
          <Button label="Back" ghost preferred onPress={close} />
        </Modal>
      )}

      {phase === 'ask' && (
        <Modal title={title}>
          <Button label={`Resume from ${clock(saved)}`} icon="play" preferred onPress={() => begin(saved)} />
          <Button label="Start over" ghost onPress={() => begin(0)} />
        </Modal>
      )}

      {phase === 'stalled' && (
        <Modal
          title="This video can't play on this TV"
          message="It may be 4K, or have AC3, DTS or TrueHD sound. A 1080p copy with AAC sound usually plays.">
          <Button label="Close" preferred onPress={close} />
        </Modal>
      )}

      {phase === 'error' && (
        <Modal title="Couldn't play this file">
          <Button label="Close" preferred onPress={close} />
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: 'transparent'},
  video: {...StyleSheet.absoluteFillObject},
  spinner: {...StyleSheet.absoluteFillObject},
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SAFE.h,
    paddingVertical: SAFE.v,
    gap: 10,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  barRow: {flexDirection: 'row', alignItems: 'center', gap: 14},
  pause: {width: 28, height: 28, flexDirection: 'row', justifyContent: 'center', gap: 6, paddingVertical: 4},
  pauseBar: {width: 6, backgroundColor: Tw.white, borderRadius: 1},
  title: {flex: 1, color: Tw.white, fontSize: 22},
  time: {color: Tw.slate300, fontSize: 18},
  track: {height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)'},
  fill: {height: 4, borderRadius: 2, backgroundColor: Tw.white},
  faint: {opacity: 0.4},
  marker: {position: 'absolute', top: -6, width: 6, height: 16, marginLeft: -3, borderRadius: 3, backgroundColor: Tw.white},
  gear: {color: Tw.white, fontSize: 20, fontWeight: '600'},
  hint: {color: Tw.slate300, fontSize: 16},
  cueWrap: {
    position: 'absolute',
    left: SAFE.h,
    right: SAFE.h,
    bottom: SAFE.v + 20,
    alignItems: 'center',
  },
  cueRaised: {bottom: 150},
  cue: {
    color: Tw.white,
    fontSize: CUE_SIZE,
    lineHeight: Math.round(CUE_SIZE * 1.25),
    textAlign: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 10,
    textShadowColor: '#000000',
    textShadowOffset: {width: 0, height: 0},
    textShadowRadius: 3,
  },
  panel: {
    position: 'absolute',
    right: SAFE.h,
    top: SAFE.v,
    bottom: SAFE.v,
    width: 360,
    justifyContent: 'center',
  },
  panelBox: {
    gap: 4,
    padding: 16,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.85)',
  },
  panelTitle: {color: Tw.slate300, fontSize: 16, fontWeight: '600', padding: 8},
  row: {paddingHorizontal: 12, paddingVertical: 10},
  rowOn: {backgroundColor: 'rgba(255,255,255,0.12)'},
  rowInner: {flexDirection: 'row', alignItems: 'center', gap: 10},
  rowText: {flex: 1, color: Tw.white, fontSize: 18},
  hidden: {opacity: 0},
  empty: {color: Tw.slate400, fontSize: 15, padding: 8},
  next: {
    position: 'absolute',
    right: SAFE.h,
    bottom: SAFE.v,
    width: 420,
    gap: 8,
    padding: 24,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.8)',
  },
  nextIn: {color: Tw.slate300, fontSize: 16},
  nextTitle: {color: Tw.white, fontSize: 24, fontWeight: '600'},
  nextHint: {color: Tw.slate400, fontSize: 15},
});
