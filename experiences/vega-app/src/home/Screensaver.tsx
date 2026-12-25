// The idle screen: a clock and the house's own photos. Port of SleekScreensaver.kt.
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {Animated, AppState, Image, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {request} from '../api/hub';
import {get} from '../api/storage';
import {Session} from '../api/types';
import {authImageSource} from '../drive/authImage';
import {whatsOn} from '../shared';
import {useIdle, wakeGate} from '../tv/keys';
import {cover, firstStop, lastFocused} from '../ui/Focusable';
import {SAFE, Tw} from '../ui/theme';
import {houseBlocked} from './controls';
import {useSaverTimes} from './saverTimes';
import type {House} from './Tile';
import {timeFormat} from './timeFormat';

type Config = {idleSec: number; imageSec: number; images: string[]};

const RELOAD_MS = 300_000;
const FADE = require('../../assets/screensaver-fade.png');
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function clockText(d: Date): {time: string; date: string} {
  const h = d.getHours();
  const min = String(d.getMinutes()).padStart(2, '0');
  return {
    time: timeFormat() === '24' ? `${String(h).padStart(2, '0')}:${min}` : `${h % 12 || 12}:${min} ${h < 12 ? 'AM' : 'PM'}`,
    date: `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`,
  };
}

/** The picture after `last` (the last one tried), passing over the one on screen; null when there's no other. */
export function nextPicture(images: string[], last: string | null, shown: string | null): string | null {
  const from = last === null ? 0 : images.indexOf(last) + 1;
  return [...images.slice(from), ...images.slice(0, from)].find(id => id !== shown) ?? null;
}

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

type Props = {house: House; session: Session};

/** Watches for idleness. The app lock and the setup gate come first: it never covers them. */
export function Screensaver({house, session}: Props) {
  const {address, token} = session;
  const own = useSaverTimes();
  const [shared, setConfig] = useState<Config>({idleSec: 120, imageSec: 12, images: []});
  const config = {...shared, idleSec: own.idle ?? shared.idleSec, imageSec: own.photo ?? shared.imageSec};
  const [up, setUp] = useState(false);
  const blocked = houseBlocked(house);
  const want = useIdle(Math.max(10, config.idleSec) * 1000) && !blocked;

  // A failed read keeps the last settings and photos.
  useEffect(() => {
    let live = true;
    const load = () =>
      request<Partial<Config>>(address, '/api/screensaver', {token}).then(
        r => live && setConfig({idleSec: r.idleSec ?? 120, imageSec: r.imageSec ?? 12, images: Array.isArray(r.images) ? r.images : []}),
        () => {},
      );
    load();
    const t = setInterval(() => AppState.currentState === 'active' && load(), RELOAD_MS);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [address, token]);

  useEffect(() => {
    if (!want) return;
    let live = true;
    get('screensaver-on')
      .catch(() => null)
      .then(v => {
        if (!live || v === 'false') return;
        wakeGate.arm(true);
        setUp(true);
      });
    return () => {
      live = false;
      wakeGate.arm(false);
    };
  }, [want]);

  useEffect(() => {
    if (blocked) setUp(false);
  }, [blocked]);

  if (!up || blocked) return null;
  return <Overlay house={house} session={session} config={config} leaving={!want} onGone={() => setUp(false)} />;
}

type OverlayProps = Props & {config: Config; leaving: boolean; onGone: () => void};

/**
 * Holds the focus while it's up, so no key moves or presses anything behind it. On waking it fades at once, but
 * keeps the focus until the key comes up.
 */
function Overlay({house, session, config, leaving, onGone}: OverlayProps) {
  const [opacity] = useState(() => new Animated.Value(0));
  const focused = useRef(false);
  const gone = useRef(onGone);
  gone.current = onGone;

  // Before the focus moves here.
  useLayoutEffect(() => {
    cover.up = true;
    return () => {
      cover.up = false;
      cover.heir = null;
    };
  }, []);

  useEffect(() => {
    const fade = Animated.timing(opacity, {toValue: leaving ? 0 : 1, duration: leaving ? 500 : 800, useNativeDriver: true});
    let faded = false;
    fade.start(({finished}) => (faded = finished));
    if (!leaving) return;
    const t = setInterval(() => {
      if (wakeGate.pressed(Date.now())) return;
      // Something behind may have taken the focus meanwhile (an alert): then it stays there.
      cover.up = false;
      if (focused.current) {
        if (cover.heir) cover.heir();
        else (lastFocused.current ?? firstStop())?.requestTVFocus?.();
      }
      focused.current = false;
      if (faded) gone.current();
    }, 50);
    return () => clearInterval(t);
  }, [leaving, opacity]);

  const {rooms, statusByDevice} = house;
  const devices = rooms.reduce((n, r) => n + r.devices.length, 0);
  const on = whatsOn(rooms, statusByDevice).reduce((n, g) => n + g.rows.length, 0);
  return (
    <TVFocusGuideView style={StyleSheet.absoluteFill} trapFocusUp trapFocusDown trapFocusLeft trapFocusRight>
      <TouchableOpacity
        style={StyleSheet.absoluteFill}
        activeOpacity={1}
        aria-label="Screensaver"
        hasTVPreferredFocus
        onFocus={() => (focused.current = true)}
        onBlur={() => (focused.current = false)}>
        <Animated.View style={[styles.root, {opacity}]}>
          <Pictures images={config.images} seconds={Math.max(2, config.imageSec)} session={session} />
          <Image accessible={false} aria-hidden source={FADE} resizeMode="stretch" style={styles.fade} />
          <View style={styles.corner}>
            <Clock />
            <Text style={styles.counts}>{`${plural(rooms.length, 'room')} · ${plural(devices, 'device')} · ${on} on`}</Text>
          </View>
        </Animated.View>
      </TouchableOpacity>
    </TVFocusGuideView>
  );
}

/** Drawn once a minute. */
function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setTimeout(() => setNow(new Date()), 60_000 - (now.getTime() % 60_000));
    return () => clearTimeout(t);
  }, [now]);
  const {time, date} = clockText(now);
  return (
    <>
      <Text style={styles.time}>{time}</Text>
      <Text style={styles.date}>{date}</Text>
    </>
  );
}

/** Two pictures at most: the one on screen and the one fading in over it. The next is fetched only when its turn comes. */
function Pictures({images, seconds, session}: {images: string[]; seconds: number; session: Session}) {
  const [pics, setPics] = useState<{shown: string | null; coming: string | null}>({shown: null, coming: null});
  const last = useRef<string | null>(null);
  const list = images.join();
  useEffect(() => {
    if (pics.coming) return;
    const id = nextPicture(images, last.current, pics.shown);
    if (!id) {
      if (!images.length && pics.shown) setPics({shown: null, coming: null});
      return;
    }
    const t = setTimeout(
      () => {
        last.current = id;
        setPics(p => ({...p, coming: id}));
      },
      last.current === null ? 0 : seconds * 1000,
    );
    return () => clearTimeout(t);
    // `list` stands for `images`, which is a new array after every reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pics, list, seconds]);
  return (
    <>
      {[pics.shown, pics.coming].map(
        id =>
          id && (
            <Picture
              key={id}
              url={`${session.address}/api/screensaver/images/${encodeURIComponent(id)}`}
              token={session.token}
              onShown={() => setPics({shown: id, coming: null})}
              onError={() => setPics(p => ({...p, coming: null}))}
            />
          ),
      )}
    </>
  );
}

function Picture({url, token, onShown, onError}: {url: string; token: string; onShown: () => void; onError: () => void}) {
  const [opacity] = useState(() => new Animated.Value(0));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, {opacity}]}>
      <Image
        accessible={false}
        aria-hidden
        source={authImageSource(url, token)}
        resizeMode="cover"
        style={StyleSheet.absoluteFill}
        onLoad={() => Animated.timing(opacity, {toValue: 1, duration: 1200, useNativeDriver: true}).start(({finished}) => finished && onShown())}
        onError={onError}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: Tw.black},
  fade: {...StyleSheet.absoluteFillObject, width: '100%', height: '100%'},
  corner: {position: 'absolute', right: SAFE.h, bottom: SAFE.v, alignItems: 'flex-end', gap: 6},
  time: {color: Tw.white, fontSize: 72, fontWeight: '700'},
  date: {color: 'rgba(255,255,255,0.8)', fontSize: 20, fontWeight: '500'},
  counts: {
    color: Tw.white,
    fontSize: 14,
    fontWeight: '500',
    marginTop: 10,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: 18,
    overflow: 'hidden',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
});
