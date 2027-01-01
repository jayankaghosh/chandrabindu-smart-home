// Draws what stage.ts holds, thing by thing. Each one listens for its own changes, so a new score is one line drawn anew.
import React, {createContext, memo, useContext, useEffect, useMemo, useReducer, useRef, useState} from 'react';
import {Animated, Easing, Image, Text, View, ViewStyle} from 'react-native';
import type {Way} from '../../../../lib/tvScreens/nodes';
import type {Leads} from './leads';
import {GroupNode, Node, Pose, Stage, Track} from './stage';

/** What every thing needs to draw itself: `u` is the TV's size of one of the page's pixels. */
export type Desk = {stage: Stage; leads: Leads; u: number; address: string; token: string};
export const DeskContext = createContext<Desk>(null as never);

function useNode(id: string): Node | undefined {
  const {stage} = useContext(DeskContext);
  const [, again] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const drawn = stage.get(id);
    const stop = stage.watch(id, again);
    if (stage.get(id) !== drawn) again();
    return stop;
  }, [stage, id]);
  return stage.get(id);
}

type P = {id: string; /** The colour of the letters of a button the remote is on. */ ink?: string; /** The colour of its box. */ bg?: string};
export const Thing = memo(function Thing({id, ink, bg}: P) {
  const n = useNode(id);
  const {u} = useContext(DeskContext);
  if (!n) return null;
  switch (n.k) {
    case 'box': {
      const c = bg ?? n.c;
      return <View style={[at(n, u), c ? {backgroundColor: c} : null, n.r ? {borderRadius: n.r * u} : null, n.b ? {borderWidth: n.b[0] * u, borderColor: n.b[1]} : null]} />;
    }
    case 'img':
      return bg ? <View style={[at(n, u), {backgroundColor: bg, borderRadius: (n.r ?? 0) * u}]} /> : <Pic src={n.src} box={[at(n, u), n.r ? {borderRadius: n.r * u} : null]} />;
    case 'text': {
      // The TV's letters may be a hair wider than the hub worked out: a line never breaks or ends in dots for that.
      const more = n.z;
      const x = n.a === 'c' ? n.x - more : n.a === 'r' ? n.x - 2 * more : n.x;
      return (
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          ellipsizeMode="clip"
          style={{position: 'absolute', left: x * u, top: n.y * u, width: (n.w + 2 * more) * u, fontFamily: n.f, fontSize: n.z * u, lineHeight: n.h * u, color: ink ?? n.c, textAlign: n.a === 'c' ? 'center' : n.a === 'r' ? 'right' : 'left', letterSpacing: n.e ? n.e * u : undefined}}>
          {n.s}
        </Text>
      );
    }
    case 'ink':
      return (
        <View style={at(n, u)}>
          {n.src ? <Pic src={n.src} box={{position: 'absolute', left: 0, top: 0, width: n.w * u, height: n.h * u}} /> : null}
          {n.l.map((l, i) => (
            <Stroke key={i} l={l} u={u} n={l.length} />
          ))}
        </View>
      );
    case 'g':
      return <Group id={id} n={n} ink={ink} />;
    default:
      return null;
  }
});
const at = (n: {x: number; y: number; w: number; h: number}, u: number) => ({position: 'absolute', left: n.x * u, top: n.y * u, width: n.w * u, height: n.h * u} as const);

/** The old picture stays until the new one is there. */
function Pic({src, box}: {src: string; box: React.ComponentProps<typeof Image>['style']}) {
  const {address, token} = useContext(DeskContext);
  const [shown, setShown] = useState<string | null>(null);
  const source = (s: string) => ({uri: address + s, headers: {Authorization: `Bearer ${token}`}});
  return (
    <>
      {shown && shown !== src ? <Image key={shown} source={source(shown)} style={box} fadeDuration={0} resizeMode="cover" /> : null}
      <Image key={src} source={source(src)} style={box} fadeDuration={0} resizeMode="cover" onLoad={() => setShown(src)} />
    </>
  );
}

/** A stroke of a pen: a round-ended bar from each point to the next. */
const Stroke = memo(
  function Stroke({l, u}: {l: (string | number)[]; u: number; n: number}) {
    const [c, wide, ...p] = l as [string, number, ...number[]];
    const w = wide * u;
    const bars = [];
    for (let i = 0; i < Math.max(2, p.length - 2); i += 2) {
      const x = p[i] * u, y = p[i + 1] * u, x2 = (p[i + 2] ?? p[i]) * u, y2 = (p[i + 3] ?? p[i + 1]) * u, long = Math.hypot(x2 - x, y2 - y) + w;
      bars.push(<View key={i} style={{position: 'absolute', left: (x + x2) / 2 - long / 2, top: (y + y2) / 2 - w / 2, width: long, height: w, borderRadius: w / 2, backgroundColor: c, transform: [{rotate: `${Math.atan2(y2 - y, x2 - x)}rad`}]}} />);
    }
    return <>{bars}</>;
  },
  // Points are only ever added to a stroke.
  (a, b) => a.n === b.n && a.u === b.u && a.l[0] === b.l[0] && a.l[2] === b.l[2] && a.l[3] === b.l[3],
);

function Group({id, n, ink}: {id: string; n: GroupNode; ink?: string}) {
  const {u, stage} = useContext(DeskContext);
  const on = !!n.go && String(stage.focused()?.id) === id;
  const kids = n.kids.map(k => <Thing key={k} id={k} ink={on && n.go!.ink ? n.go!.ink : ink} bg={on && n.go!.bg && k === `${id}b` ? n.go!.bg : undefined} />);
  const ring = on ? n.go!.ring : undefined;
  const style: ViewStyle[] = [at(n, u)];
  if (n.clip) style.push({overflow: 'hidden', borderRadius: (n.r ?? 0) * u});
  const inside = (
    <>
      {n.scroll ? <Glide to={-stage.offset(id) * u} w={n.w * u} h={n.scroll * u}>{kids}</Glide> : kids}
      {ring ? <View style={{position: 'absolute', left: ring[0] * u, top: ring[1] * u, width: ring[2] * u, height: ring[3] * u, borderRadius: ring[4] * u, borderWidth: ring[5] * u, borderColor: ring[6]}} /> : null}
    </>
  );
  if (n.way) return <Led way={n.way} u={u} style={style}>{inside}</Led>;
  if (n.t) return <Moving t={n.t} skew={stage.skew()} u={u} style={style}>{inside}</Moving>;
  if (n.m) style.push(posed(n.m, u));
  return <View style={style}>{inside}</View>;
}
const posed = (m: Pose, u: number): ViewStyle => ({opacity: m[5], transform: [{translateX: m[0] * u}, {translateY: m[1] * u}, {rotate: `${m[4]}deg`}, {scaleX: m[2]}, {scaleY: m[3]}]});

/** What scrolls goes softly to its new place. */
function Glide({to, w, h, children}: {to: number; w: number; h: number; children: React.ReactNode}) {
  const v = useRef(new Animated.Value(to)).current;
  useEffect(() => {
    Animated.timing(v, {toValue: to, duration: 160, easing: Easing.out(Easing.quad), useNativeDriver: true}).start();
  }, [v, to]);
  return <Animated.View style={{position: 'absolute', left: 0, top: 0, width: w, height: h, transform: [{translateY: v}]}}>{children}</Animated.View>;
}

/** At `f[i]` when `v` is at `places[i]`. */
function posing(v: Animated.Value, places: number[], f: Pose[], u: number) {
  const line = (i: number, by = 1) => v.interpolate({inputRange: places, outputRange: f.map(p => p[i] * by), extrapolate: 'clamp'});
  const varies = (i: number) => f.some(p => p[i] !== f[0][i]);
  const one = (i: number, by = 1) => (varies(i) ? line(i, by) : f[0][i] * by);
  const turn = varies(4) ? v.interpolate({inputRange: places, outputRange: f.map(p => `${p[4]}deg`), extrapolate: 'clamp'}) : `${f[0][4]}deg`;
  return {opacity: one(5), transform: [{translateX: one(0, u)}, {translateY: one(1, u)}, {rotate: turn}, {scaleX: one(2)}, {scaleY: one(3)}]};
}

/** Moves after something else, so nothing here is made anew when that goes on. */
function Led({way, u, style, children}: {way: Way; u: number; style: ViewStyle[]; children: React.ReactNode}) {
  const {leads} = useContext(DeskContext);
  const key = JSON.stringify(way);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const move = useMemo(() => posing(leads.get(way.by), way.at, way.f, u), [key, leads, u]);
  return <Animated.View style={[style, move as object]}>{children}</Animated.View>;
}

/** The whole way is given to the TV at once, so it goes on evenly whatever else the app is doing. */
function Moving({t, skew, u, style, children}: {t: Track; skew: number; u: number; style: ViewStyle[]; children: React.ReactNode}) {
  const key = JSON.stringify(t);
  const [v, move] = useMemo(() => {
    const clock = new Animated.Value(0);
    // Two moments can't be the same one.
    let last = -1;
    const times = t.t.map(x => (last = Math.max(x, last + 0.01)));
    if (times.length < 2) return [clock, posed(t.f[0], u)] as const;
    return [clock, posing(clock, times, t.f, u)] as const;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, u]);
  useEffect(() => {
    const end = t.t[t.t.length - 1];
    if (t.t.length < 2) return;
    const gone = Date.now() - skew - t.t0;
    const from = t.loop ? ((gone % end) + end) % end : gone;
    v.setValue(Math.min(from, end));
    const rest = (toValue: number, duration: number) => Animated.timing(v, {toValue, duration, easing: Easing.linear, useNativeDriver: true});
    if (from >= end) return;
    let stop = false;
    const run = rest(end, end - from);
    run.start(({finished}) => {
      if (!finished || stop || !t.loop) return;
      v.setValue(0);
      Animated.loop(rest(end, end)).start();
    });
    return () => {
      stop = true;
      v.stopAnimation();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, v, u]);
  return <Animated.View style={[style, move as object]}>{children}</Animated.View>;
}
