// Music: the row's songs as a playlist, from the chosen one, advancing on its own. Port of TvAudio in TvPlayer.kt.
// No surface: w3cmedia's AudioPlayer takes the same Bearer-header source call as the video player.
import React, {useEffect, useRef, useState} from 'react';
import {AppState, Image, StyleSheet, Text, View} from 'react-native';
import {AudioPlayer as W3CAudio} from '@amazon-devices/react-native-w3cmedia';
import {fileUrl, thumbUrl} from '../api/hub';
import {Session} from '../api/types';
import {createRepeatCounter, useBack, useKeepAwake, useRemote} from '../tv/keys';
import {Icon} from '../ui/Icon';
import {SAFE, Tw, useTheme} from '../ui/theme';
import {authImageSource} from './authImage';
import {tileColor} from './Card';
import {clock, previousAction, seekStep, seekTarget} from './resume';
import {createStallWatchdog} from './playability';
import {cleanTitle, DriveEntry} from './titles';

type Props = {row: DriveEntry[]; entry: DriveEntry; session: Session; onClose: () => void};

const SEEK_KEYS: Record<string, number> = {left: -1, skip_backward: -1, right: 1, skip_forward: 1};
const ms = (sec: number) => (Number.isFinite(sec) && sec > 0 ? Math.round(sec * 1000) : 0);
const HINT = 'Up and down change song, left and right seek';

export function AudioPlayer({row, entry, session, onClose}: Props) {
  const songs = useRef(row.filter(e => e.kind === 'audio')).current;
  const [index, setIndex] = useState(Math.max(songs.findIndex(e => e.path === entry.path), 0));
  const go = (i: number) => i >= 0 && i < songs.length && setIndex(i);
  useBack(() => {
    onClose();
    return true;
  }, true);
  // One player per song, keyed by path, so a failure or a restart never leaks into the next one.
  return (
    <Song
      key={songs[index]?.path ?? entry.path}
      song={songs[index] ?? entry}
      index={index}
      count={Math.max(songs.length, 1)}
      session={session}
      onGo={go}
    />
  );
}

const play = (p: W3CAudio, watchdog: ReturnType<typeof createStallWatchdog>) => {
  p.play();
  watchdog.start(p.currentTime, Date.now());
};

function Song({song, index, count, session, onGo}: {song: DriveEntry; index: number; count: number; session: Session; onGo: (i: number) => void}) {
  const s = useTheme();
  const {lanBase, token} = session;
  const title = cleanTitle(song.name);
  const player = useRef<W3CAudio | null>(null);
  const watchdog = useRef(createStallWatchdog()).current;
  const repeat = useRef(createRepeatCounter()).current;
  const [failed, setFailed] = useState(!lanBase);
  const [coverFailed, setCoverFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  useKeepAwake(playing);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  const latest = useRef({index, count, onGo});
  latest.current = {index, count, onGo};
  // A song can end, and the next one open, just as Home is pressed.
  const away = useRef(AppState.currentState !== 'active');

  // Leaving the app (Home) pauses, as in a film. No auto-resume on return.
  useEffect(() => {
    const sub = AppState.addEventListener('change', st => {
      away.current = st !== 'active';
      if (away.current && player.current && !player.current.paused) player.current.pause();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!lanBase) return;
    let cancelled = false;
    const fail = () => !cancelled && setFailed(true);
    (async () => {
      const p = new W3CAudio();
      await p.initialize();
      if (cancelled) {
        p.deinitialize().catch(() => {});
        return;
      }
      p.autoplay = false;
      // A player that was let go has nothing more to say.
      const on = (name: string, f: () => void) => p.addEventListener(name, () => player.current === p && f());
      on('playing', () => setPlaying(true));
      on('pause', () => {
        setPlaying(false);
        watchdog.stop();
      });
      on('ended', () => {
        setPlaying(false);
        watchdog.stop();
        latest.current.onGo(latest.current.index + 1);
      });
      on('error', fail);
      player.current = p;
      p.setSrcWithCustomHeaders(fileUrl(lanBase, song.path), {Authorization: `Bearer ${token}`});
      if (!away.current) play(p, watchdog);
    })().catch(fail);
    const t = setInterval(() => {
      const p = player.current;
      if (!p) return;
      setPos(ms(p.currentTime));
      setDur(ms(p.duration));
      if (watchdog.tick(p.currentTime, Date.now())) fail();
    }, 500);
    return () => {
      cancelled = true;
      clearInterval(t);
      watchdog.stop();
      const p = player.current;
      player.current = null;
      try {
        p?.pause();
      } catch {
        // Already torn down by the platform: deinitialize below still releases it.
      }
      p?.deinitialize().catch(() => {});
    };
  }, [lanBase, token, song.path, watchdog]);

  useRemote(e => {
    if (e.type === 'back') return;
    if (e.action === 1) return repeat.up();
    const n = repeat.down(e.type);
    const p = player.current;
    if (e.type === 'down') return n === 0 ? onGo(index + 1) : undefined;
    if (e.type === 'up') {
      if (n !== 0) return;
      if (previousAction(p ? ms(p.currentTime) : 0, index) === 'previous') onGo(index - 1);
      else if (p) p.currentTime = 0;
      return;
    }
    if (!p) return;
    // The system media session already toggles on the remote's Play/Pause key; JS only handles Select.
    if (e.type === 'select' && n === 0) {
      if (p.ended) p.currentTime = 0;
      p.paused || p.ended ? play(p, watchdog) : p.pause();
    } else if (SEEK_KEYS[e.type]) {
      const step = seekStep(n);
      if (step) {
        const target = seekTarget(ms(p.currentTime), ms(p.duration), SEEK_KEYS[e.type] * step);
        p.currentTime = target / 1000;
        setPos(target);
      }
    }
  }, true);

  return (
    <View style={[styles.root, {backgroundColor: s.bg}]}>
      <View style={[styles.cover, {backgroundColor: tileColor(title)}]}>
        <Icon name="music" size={72} color="rgba(255,255,255,0.7)" />
        {lanBase && !coverFailed ? (
          <Image
            accessible={false}
            aria-hidden
            source={authImageSource(thumbUrl(lanBase, song.path), token)}
            resizeMode="cover"
            style={StyleSheet.absoluteFill}
            onError={() => setCoverFailed(true)}
          />
        ) : null}
      </View>
      <View style={styles.info}>
        <Text style={[styles.title, {color: s.title}]} numberOfLines={2}>
          {title}
        </Text>
        <Text style={[styles.count, {color: s.muted}]}>
          Song {index + 1} of {count}
        </Text>
        <View style={styles.track}>
          <View style={[styles.fill, {width: `${dur > 0 ? Math.min(pos / dur, 1) * 100 : 0}%`}]} />
        </View>
        <Text style={[styles.count, {color: s.muted}]}>{dur > 0 ? `${clock(pos)} / ${clock(dur)}` : clock(pos)}</Text>
        {!playing && !failed && <Icon name="play" size={36} color={s.title} />}
        <Text style={[styles.hint, {color: failed ? Tw.rose400 : s.muted}]}>{failed ? "Couldn't play this song" : HINT}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, flexDirection: 'row', alignItems: 'center', gap: 48, paddingHorizontal: SAFE.h, paddingVertical: SAFE.v},
  cover: {width: 320, height: 320, borderRadius: 20, overflow: 'hidden', alignItems: 'center', justifyContent: 'center'},
  info: {flex: 1, gap: 14},
  title: {fontSize: 34, fontWeight: '600'},
  count: {fontSize: 18},
  track: {height: 6, borderRadius: 3, backgroundColor: 'rgba(128,128,128,0.35)', overflow: 'hidden'},
  fill: {height: 6, backgroundColor: Tw.brand400},
  hint: {fontSize: 16},
});
