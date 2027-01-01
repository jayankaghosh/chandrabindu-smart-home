// What the film player draws over the picture. It only shows what it is told; the keys and the film are VideoPlayer's.
// The picture is behind the app, so everything here is see-through but the opening screen.
import React, {useEffect, useRef, useState} from 'react';
import {Animated, Easing, Image, StyleSheet, Text, View} from 'react-native';
import {frameUrl, thumbUrl} from '../api/hub';
import {clockText} from '../home/Screensaver';
import {Focusable} from '../ui/Focusable';
import {Icon, IconName} from '../ui/Icon';
import {dark, SAFE, ThemeContext, Tw} from '../ui/theme';
import {authImageSource} from './authImage';
import {clock, minutesLeft, timeLeft} from './resume';
import {ScanView} from './scan';
import type {FilmTitle} from './series';
import type {DriveEntry} from './titles';

/** The blue of the logo's circuit. */
export const ACCENT = '#4C94FF';
const INK = '#0B0B0F';
const HOUSE = require('../../assets/player/house.png');
const CIRCUIT = require('../../assets/player/circuit.png');
/** The house's outline being drawn: 12 pictures side by side. */
const DRAWING = require('../../assets/player/house-draw.png');
const FRAMES = 12;
const FRAME_MS = 110;
const SCRIM_TOP = require('../../assets/player/scrim-top.png');
const SCRIM_BOTTOM = require('../../assets/player/scrim-bottom.png');
const RATIO = 320 / 300;
const LINE_W = 960 - 2 * SAFE.h;
const SHOT_W = 208;

const Picture = ({source, style, stretch}: {source: any; style: any; stretch?: boolean}) => (
  <Image accessible={false} aria-hidden source={source} resizeMode={stretch ? 'stretch' : 'cover'} style={style} />
);

function Logo({size}: {size: number}) {
  const box = {width: size, height: size * RATIO};
  return (
    <View style={box}>
      <Picture source={HOUSE} style={[styles.fill, box]} />
      <Picture source={CIRCUIT} style={[styles.fill, box]} />
    </View>
  );
}

/** The house draws itself, then its circuit lights up and glows until the film is ready. */
function DrawingLogo({size}: {size: number}) {
  const [frame, setFrame] = useState(0);
  const glow = useRef(new Animated.Value(0)).current;
  const drawn = frame === FRAMES - 1;
  useEffect(() => {
    const t = setInterval(() => setFrame(f => Math.min(f + 1, FRAMES - 1)), FRAME_MS);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!drawn) return;
    const to = (toValue: number) => Animated.timing(glow, {toValue, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true});
    const a = Animated.loop(Animated.sequence([to(1), to(0.35)]));
    a.start();
    return () => a.stop();
  }, [drawn, glow]);
  const box = {width: size, height: size * RATIO};
  return (
    <View style={[box, styles.clip]}>
      <Picture source={DRAWING} stretch style={{height: box.height, width: size * FRAMES, marginLeft: -frame * size}} />
      <Animated.Image accessible={false} aria-hidden source={CIRCUIT} style={[styles.fill, box, {opacity: glow}]} />
    </View>
  );
}

type Source = {lanBase: string; token: string};

/** In place of a spinner while the film gets ready. */
export const Opening = ({entry, title, lanBase, token}: Source & {entry: DriveEntry; title: FilmTitle}) => (
  <View style={[styles.fill, styles.opening]} aria-label={`Opening ${title.name}`}>
    <Picture source={authImageSource(thumbUrl(lanBase, entry.path), token)} style={[StyleSheet.absoluteFill, styles.dimmed]} />
    <DrawingLogo size={150} />
    <Text style={styles.openTitle} numberOfLines={2}>
      {title.name}
    </Text>
    {title.episode && <Text style={styles.openSub}>{`${title.episode.long}: ${title.episode.label}`}</Text>}
  </View>
);

/** The picture where the marker is. One is asked for at a time, so the hub makes only as many as can be seen. */
function ScanShot({entry, sec, lanBase, token}: Source & {entry: DriveEntry; sec: number}) {
  // Films have a keyframe every few seconds at most, so finer steps would show the same picture again.
  const want = Math.floor(sec / 5) * 5;
  const [shown, setShown] = useState<number | null>(null);
  const [asked, setAsked] = useState(want);
  const [none, setNone] = useState(false);
  const loading = asked !== shown;
  useEffect(() => {
    if (!loading) setAsked(want);
  }, [loading, want]);
  if (none) return null;
  return (
    <View style={styles.shot} aria-label={`Preview at ${clock(sec * 1000)}`}>
      {shown !== null && <Picture source={authImageSource(frameUrl(lanBase, entry.path, shown), token)} style={StyleSheet.absoluteFill} />}
      {loading && (
        <Image
          key={asked}
          accessible={false}
          aria-hidden
          source={authImageSource(frameUrl(lanBase, entry.path, asked), token)}
          style={[StyleSheet.absoluteFill, styles.hidden]}
          onLoad={() => setShown(asked)}
          // An older hub has no such pictures: the line and the times still show the place.
          onError={() => (shown === null ? setNone(true) : setShown(asked))}
        />
      )}
    </View>
  );
}

export type BarButton = {id: string; icon: IconName; label: string; onPress: () => void; right?: boolean; preferred?: boolean};

type ControlsProps = Source & {
  entry: DriveEntry;
  title: FilmTitle;
  posMs: number;
  durMs: number;
  readyMs: number;
  speed: number;
  mark: ScanView | null;
  note: string | null;
  buttons: BarButton[];
  /** Like and dislike, on the pause screen. None for someone's own video. */
  rates: (BarButton & {picked: boolean})[];
  /** The remote is on them. */
  rating: boolean;
  /** The remote is on the row of buttons. */
  row: boolean;
  /** A side panel is open: only the title stays. */
  panel: boolean;
  /** Paused for a while: the pause screen. */
  resting: boolean;
  nextLabel: string | null;
};

export function Controls(p: ControlsProps) {
  const {title, durMs, mark} = p;
  const at = mark?.markerMs ?? p.posMs;
  const along = (ms: number) => (durMs > 0 ? Math.min(ms / durMs, 1) : 0);
  const width = (ms: number) => ({width: along(ms) * LINE_W});
  // The time of day goes on while the film is paused.
  const [, turn] = useState(0);
  useEffect(() => {
    const t = setInterval(() => turn(n => n + 1), 10000);
    return () => clearInterval(t);
  }, []);
  const now = new Date();
  const left = Math.max(durMs - at, 0);
  const x = along(at) * LINE_W;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {p.resting ? <View style={[styles.fill, styles.shade]} /> : <Picture source={SCRIM_TOP} stretch style={styles.scrimTop} />}
      <Picture source={SCRIM_BOTTOM} stretch style={styles.scrimBottom} />
      <View style={styles.head}>
        <Logo size={42} />
        {!p.resting && (
          <View style={styles.grow}>
            <Text style={styles.name} numberOfLines={1}>
              {title.name}
            </Text>
            {title.episode && (
              <Text style={styles.sub} numberOfLines={1}>
                {`${title.episode.code}  ·  ${title.episode.label}`}
              </Text>
            )}
          </View>
        )}
        {p.resting && <View style={styles.grow} />}
        {!p.panel && (
          <View style={styles.clock}>
            <Text style={styles.name}>{clockText(now).time}</Text>
            {durMs > 0 && <Text style={styles.sub}>{`Ends at ${clockText(new Date(now.getTime() + left / p.speed)).time}`}</Text>}
          </View>
        )}
      </View>
      {p.resting && (
        <View style={[styles.rest, !!title.description && styles.restTold]}>
          <Text style={styles.restSoft}>You're watching</Text>
          <Text style={[styles.restName, !!title.description && styles.restNameTold]} numberOfLines={2}>
            {title.name}
          </Text>
          {title.episode && <Text style={styles.restLine} numberOfLines={title.description ? 1 : 2}>{`${title.episode.long}: ${title.episode.label}`}</Text>}
          {title.description ? (
            <Text style={styles.restAbout} numberOfLines={3}>
              {title.description}
            </Text>
          ) : null}
          <View style={styles.rates}>
            {p.rates.map(b =>
              p.rating ? (
                <Focusable key={b.id} label={b.label} preferred={b.preferred} radius={22} scale={1.04} onPress={b.onPress}>
                  {on => <Pill icon={b.icon} label={b.label} on={on} picked={b.picked} />}
                </Focusable>
              ) : (
                <Pill key={b.id} icon={b.icon} label={b.label} on={false} picked={b.picked} />
              ),
            )}
            {p.rates.length > 0 && !p.rating && <Text style={styles.rateHint}>Press Up to choose</Text>}
          </View>
          <Text style={styles.restFoot} numberOfLines={1}>
            {[durMs > 0 && `${minutesLeft(left)} min left`, p.nextLabel && `Next: ${p.nextLabel}`].filter(Boolean).join('  ·  ')}
          </Text>
        </View>
      )}
      {!p.panel && (
        <View style={styles.foot}>
          <View style={styles.times}>
            <Text style={styles.time}>
              <Text style={styles.timeNow}>{clock(at)}</Text>
              {p.speed !== 1 ? `  ·  ${p.speed}x speed` : ''}
            </Text>
            {/* The preview's stem would cross it near the end. */}
            <Text style={styles.time}>{durMs > 0 && !(mark && along(at) > 0.9) ? `-${clock(left)}` : ''}</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.line, styles.ready, width(p.readyMs)]} />
            <View style={[styles.line, styles.done, mark && styles.faint, width(mark?.fromMs ?? p.posMs)]} />
            {mark && (
              <>
                <View style={[styles.shotAt, {left: Math.min(Math.max(x, SHOT_W / 2), LINE_W - SHOT_W / 2) - SHOT_W / 2}]}>
                  <ScanShot entry={p.entry} sec={mark.markerMs / 1000} lanBase={p.lanBase} token={p.token} />
                </View>
                <View style={[styles.stem, {left: x - 2}]} />
              </>
            )}
            <View style={[styles.node, {left: x - 9}]} />
          </View>
          {mark ? (
            <View style={styles.hint}>
              {mark.gear && (
                <>
                  <Icon name={mark.dir < 0 ? 'rewind' : 'fast-forward'} size={22} />
                  <Text style={styles.gear}>{`${mark.gear}x`}</Text>
                </>
              )}
              <Text style={styles.hintText}>Select to play from here, Back to return</Text>
            </View>
          ) : p.note ? (
            <View style={styles.hint}>
              <Text style={styles.hintText}>{p.note}</Text>
            </View>
          ) : (
            <View style={styles.buttons}>
              {p.buttons.map((b, i) => (
                <View key={b.id} style={b.right && !p.buttons[i - 1]?.right && styles.pushed}>
                  {p.row ? (
                    <Focusable label={b.label} preferred={b.preferred} radius={22} scale={1.04} onPress={b.onPress}>
                      {on => <Pill icon={b.icon} label={b.label} on={on} />}
                    </Focusable>
                  ) : (
                    <Pill icon={b.icon} label={b.label} on={false} />
                  )}
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const Pill = ({icon, label, on, picked}: {icon?: IconName; label: string; on: boolean; picked?: boolean}) => (
  <View style={[styles.pill, picked && styles.pillPicked, on && styles.pillOn]}>
    {icon && <Icon name={icon} size={20} color={on ? Tw.slate900 : Tw.white} />}
    <Text style={[styles.pillText, on && styles.pillTextOn]}>{label}</Text>
  </View>
);

export type Puff = {icon: IconName; text?: string; side: -1 | 0 | 1};
/** What a key just did, big, where the eye is. */
export const PuffView = ({icon, text, side}: Puff) => (
  <View style={[styles.puff, {left: 480 + side * 270 - 66}]} pointerEvents="none">
    <Icon name={icon} size={text ? 38 : 54} />
    {text && <Text style={styles.puffText}>{text}</Text>}
  </View>
);

export const CUE_SIZES = {small: 24, medium: 32, large: 40};
export type CueSize = keyof typeof CUE_SIZES;

export const CueText = ({text, size, raised, panel}: {text: string; size: CueSize; raised: boolean; panel: boolean}) => (
  <View style={[styles.cueWrap, raised && styles.cueRaised, panel && styles.cueAside]} pointerEvents="none">
    <Text style={[styles.cue, {fontSize: CUE_SIZES[size], lineHeight: Math.round(CUE_SIZES[size] * 1.3)}]}>{text}</Text>
  </View>
);

export const NextCard = ({entry, title, left, lanBase, token}: Source & {entry: DriveEntry; title: FilmTitle; left: number}) => (
  <>
    <Picture source={SCRIM_BOTTOM} stretch style={styles.scrimBottom} />
    <View style={styles.next}>
      <Picture source={authImageSource(thumbUrl(lanBase, entry.path), token)} style={styles.nextPic} />
      <View style={styles.grow}>
        <Text style={styles.nextSmall}>{`${title.episode ? 'Next episode' : 'Up next'} in ${left}`}</Text>
        <Text style={styles.nextTitle} numberOfLines={2}>
          {title.episode?.label ?? title.name}
        </Text>
        <Text style={styles.nextSmall}>Select to play now, Back to stay</Text>
      </View>
    </View>
  </>
);

/** The film's own picture where it was left, with where that is and the way on. */
export const ResumeAsk = ({entry, title, posMs, durMs, lanBase, token, onResume, onAgain}: Source & {entry: DriveEntry; title: FilmTitle; posMs: number; durMs: number; onResume: () => void; onAgain: () => void}) => (
  <ThemeContext.Provider value={dark}>
    <View style={[styles.fill, styles.solid]}>
      <Picture source={authImageSource(thumbUrl(lanBase, entry.path, true), token)} style={StyleSheet.absoluteFill} />
      <Picture source={authImageSource(frameUrl(lanBase, entry.path, Math.floor(posMs / 1000), true), token)} style={StyleSheet.absoluteFill} />
      <Picture source={SCRIM_BOTTOM} stretch style={styles.scrimBottom} />
      <View style={styles.left}>
        <Text style={styles.sub}>You stopped here</Text>
        <Text style={styles.leftTitle} numberOfLines={2}>
          {title.name}
        </Text>
        {title.episode && <Text style={styles.sub} numberOfLines={1}>{`${title.episode.long}: ${title.episode.label}`}</Text>}
        <View style={styles.track}>
          <View style={[styles.line, styles.done, {width: `${Math.min(100, (posMs / durMs) * 100)}%`}]} />
        </View>
        <View style={styles.leftAt}>
          <Text style={[styles.time, styles.timeNow]}>{clock(posMs)}</Text>
          <Text style={styles.time}>{timeLeft(posMs, durMs)}</Text>
        </View>
        {[
          {icon: 'play' as const, label: `Resume from ${clock(posMs)}`, onPress: onResume},
          {icon: 'rotate-ccw' as const, label: 'Start over', onPress: onAgain},
        ].map((b, i) => (
          <Focusable key={b.label} label={b.label} radius={22} scale={1.03} preferred={i === 0} onPress={b.onPress}>
            {on => <Pill icon={b.icon} label={b.label} on={on} />}
          </Focusable>
        ))}
      </View>
    </View>
  </ThemeContext.Provider>
);

/** A question or a message over the picture. Its first button has the focus unless another asks for it. */
export const Ask = ({title, message, solid, plain, children, buttons}: {title: string; message?: string; /** No film behind it. */ solid?: boolean; /** Without the logo. */ plain?: boolean; children?: React.ReactNode; buttons: {label: string; onPress: () => void; preferred?: boolean}[]}) => (
  <ThemeContext.Provider value={dark}>
    <View style={[styles.fill, styles.ask, solid && styles.solid]}>
      {!plain && <Logo size={72} />}
      <Text style={styles.askTitle}>{title}</Text>
      {children}
      {message ? <Text style={styles.askText}>{message}</Text> : null}
      <View style={styles.askButtons}>
        {buttons.map((b, i) => (
          <Focusable key={b.label} label={b.label} radius={22} scale={1.04} preferred={b.preferred ?? (i === 0 && !buttons.some(x => x.preferred))} onPress={b.onPress}>
            {on => <Pill label={b.label} on={on} />}
          </Focusable>
        ))}
      </View>
    </View>
  </ThemeContext.Provider>
);

const styles = StyleSheet.create({
  fill: {position: 'absolute', left: 0, top: 0, right: 0, bottom: 0},
  clip: {overflow: 'hidden'},
  grow: {flex: 1},
  hidden: {opacity: 0},
  opening: {backgroundColor: INK, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 120},
  dimmed: {opacity: 0.28},
  openTitle: {color: Tw.white, fontSize: 46, lineHeight: 52, fontWeight: '800', textAlign: 'center', marginTop: 10, marginBottom: 6},
  openSub: {color: Tw.slate300, fontSize: 20, textAlign: 'center'},
  shade: {backgroundColor: 'rgba(5,5,9,0.6)'},
  scrimTop: {position: 'absolute', left: 0, right: 0, top: 0, width: '100%', height: 150},
  scrimBottom: {position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%', height: 270},
  head: {position: 'absolute', left: SAFE.h, right: SAFE.h, top: SAFE.v, flexDirection: 'row', alignItems: 'center', gap: 14},
  name: {color: Tw.white, fontSize: 22, lineHeight: 26, fontWeight: '700'},
  sub: {color: Tw.slate300, fontSize: 16, lineHeight: 21},
  clock: {alignItems: 'flex-end'},
  rest: {position: 'absolute', left: SAFE.h, top: 140, width: 620},
  restSoft: {color: Tw.slate300, fontSize: 22},
  restName: {color: Tw.white, fontSize: 56, lineHeight: 60, fontWeight: '800', marginTop: 6, marginBottom: 10},
  restLine: {color: Tw.white, fontSize: 22, lineHeight: 30},
  // Higher and smaller, so four lines on the film end above the bar.
  restTold: {top: 92},
  restNameTold: {fontSize: 44, lineHeight: 50},
  restAbout: {color: Tw.slate200, fontSize: 18, lineHeight: 24, marginTop: 10},
  rates: {flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12},
  rateHint: {color: Tw.slate300, fontSize: 15},
  restFoot: {color: Tw.slate300, fontSize: 18, marginTop: 10},
  foot: {position: 'absolute', left: SAFE.h, right: SAFE.h, bottom: SAFE.v},
  times: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12},
  time: {color: Tw.slate300, fontSize: 17},
  timeNow: {color: Tw.white, fontWeight: '600'},
  track: {height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.22)'},
  line: {position: 'absolute', left: 0, top: 0, height: 4, borderRadius: 2},
  ready: {backgroundColor: 'rgba(255,255,255,0.3)'},
  done: {backgroundColor: ACCENT},
  faint: {opacity: 0.45},
  node: {position: 'absolute', top: -7, width: 18, height: 18, borderRadius: 9, borderWidth: 4, borderColor: ACCENT, backgroundColor: INK},
  shotAt: {position: 'absolute', bottom: 30, width: SHOT_W},
  shot: {height: 120, borderRadius: 10, borderWidth: 3, borderColor: ACCENT, backgroundColor: INK, overflow: 'hidden'},
  stem: {position: 'absolute', bottom: 13, width: 4, height: 18, backgroundColor: ACCENT},
  hint: {height: 44, marginTop: 20, flexDirection: 'row', alignItems: 'center', gap: 8},
  hintText: {color: Tw.slate300, fontSize: 16},
  gear: {color: Tw.white, fontSize: 16, fontWeight: '700', marginRight: 6},
  buttons: {height: 44, marginTop: 20, flexDirection: 'row', gap: 10},
  pushed: {marginLeft: 'auto'},
  pill: {height: 44, borderRadius: 22, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.12)'},
  pillPicked: {backgroundColor: 'rgba(76,148,255,0.4)'},
  pillOn: {backgroundColor: Tw.white},
  pillText: {color: Tw.white, fontSize: 16, fontWeight: '500'},
  pillTextOn: {color: Tw.slate900},
  puff: {position: 'absolute', top: 204, width: 132, height: 132, borderRadius: 66, backgroundColor: 'rgba(5,5,9,0.62)', alignItems: 'center', justifyContent: 'center', gap: 2},
  puffText: {color: Tw.white, fontSize: 26, fontWeight: '700'},
  cueWrap: {position: 'absolute', left: 110, right: 110, bottom: SAFE.v + 20, alignItems: 'center'},
  cueRaised: {bottom: 168},
  cueAside: {left: 40, right: 420},
  cue: {
    color: Tw.white,
    textAlign: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 4,
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 2,
  },
  next: {
    position: 'absolute',
    right: SAFE.h,
    bottom: SAFE.v,
    width: 430,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 14,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: '#38BDF8',
    backgroundColor: 'rgba(11,11,15,0.94)',
  },
  nextPic: {width: 150, height: 84, borderRadius: 10, backgroundColor: '#1E293B'},
  nextSmall: {color: Tw.slate300, fontSize: 15},
  nextTitle: {color: Tw.white, fontSize: 21, lineHeight: 25, fontWeight: '700', marginTop: 2, marginBottom: 4},
  ask: {backgroundColor: 'rgba(5,5,9,0.78)', alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 200},
  solid: {backgroundColor: INK},
  left: {position: 'absolute', left: SAFE.h, bottom: SAFE.v, width: 420, padding: 24, gap: 10, borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', backgroundColor: 'rgba(13,13,19,0.86)'},
  leftTitle: {color: Tw.white, fontSize: 30, lineHeight: 35, fontWeight: '800'},
  leftAt: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4},
  askTitle: {color: Tw.white, fontSize: 30, lineHeight: 35, fontWeight: '700', textAlign: 'center'},
  askText: {color: Tw.slate300, fontSize: 18, lineHeight: 25, textAlign: 'center'},
  askButtons: {flexDirection: 'row', gap: 14, marginTop: 8},
});
