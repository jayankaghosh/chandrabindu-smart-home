// One control for the remote, and the grid that lays tiles out. Port of TvControlTile and TvTileGrid (TvTiles.kt).
import React, {useEffect, useRef, useState} from 'react';
import {findNodeHandle, StyleSheet, Text, View} from 'react-native';
import {isOn, valueLabel} from '../shared';
import type {DeviceFunction, Room, UiDevice} from '../shared';
import {createSelectHold, useRemote} from '../tv/keys';
import {Focusable} from '../ui/Focusable';
import {Icon, IconName} from '../ui/Icon';
import {Tw, useTheme} from '../ui/theme';
import {Block, blockHint, blockOf, primaryValue, scheduleTarget, stepValue, tileColumns} from './controls';
import type {useHouse} from './useHouse';

export type House = ReturnType<typeof useHouse>;
export type ControlRef = {room: Room; device: UiDevice; fn: DeviceFunction};
export type MenuOpener = 'hold' | 'menu';

/** What the tiles share: the house, the protected-aware send, and the one tile menu. */
export type TileCtx = {
  house: House;
  act: (ref: ControlRef, value: unknown) => void;
  openMenu: (ref: ControlRef, opener: MenuOpener) => void;
  menuOpen: boolean;
  /** The tile focused last, so closing an overlay can hand focus back to it: its own ref, empty once the tile has gone. */
  lastTile: React.RefObject<React.RefObject<any> | null>;
};

const GAP = 16;
const STEP_SEND_MS = 450;
const HOLD_TICK_MS = 100;

type Kind = {icon: IconName; from: string};
const KINDS: Record<string, Kind> = {
  light: {icon: 'lightbulb', from: '#FBBF24'},
  fan: {icon: 'fan', from: '#38BDF8'},
  socket: {icon: 'plug', from: '#34D399'},
  lock: {icon: 'lock', from: '#FB7185'},
  switch: {icon: 'power', from: '#818CF8'},
};

/** The web's tile kind from a control's name and code (webKind in SleekStyle.kt). */
export function kindOf(fn: DeviceFunction): Kind {
  const s = `${fn.name} ${fn.code}`.toLowerCase();
  if (/\bfan/.test(s)) return KINDS.fan;
  if (/sock|plug|outlet|power/.test(s)) return KINDS.socket;
  if (s.includes('lock')) return KINDS.lock;
  if (/light|lamp|bulb|strip|chandelier|led|spot|down/.test(s)) return KINDS.light;
  return KINDS.switch;
}

export const blockFor = (house: House, ref: ControlRef): Block =>
  blockOf(
    {appLocked: house.appLocked, setupIncomplete: house.setupIncomplete, isAdmin: house.isAdmin, offline: house.statusByDevice[ref.device.id]?.reachable === false},
    ref.room,
    ref.device,
    ref.fn,
  );

/** Tiles in rows that fill the width. Fans and dimmers take a whole row: left / right change their level. */
export function TileGrid({refs, ctx, captions, firstRef}: {refs: ControlRef[]; ctx: TileCtx; captions?: boolean; firstRef?: React.Ref<any>}) {
  const [width, setWidth] = useState(0);
  const cols = tileColumns(width, 170, GAP);
  // A hair under the exact share, so rounding never wraps the last tile.
  const w = (width - GAP * (cols - 1)) / cols - 1;
  return (
    <View style={styles.grid} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 &&
        refs.map((ref, i) => (
          <Tile
            key={`${ref.device.id}:${ref.fn.code}`}
            ref={i === 0 ? firstRef : undefined}
            control={ref}
            ctx={ctx}
            width={ref.fn.type === 'Boolean' ? w : width}
            caption={captions ? `${ref.room.name} · ${ref.device.name}` : undefined}
          />
        ))}
    </View>
  );
}

type TileProps = {ref?: React.Ref<any>; control: ControlRef; ctx: TileCtx; width: number; caption?: string};

function Tile({ref, control, ctx, width, caption}: TileProps) {
  const s = useTheme();
  const {house, act, openMenu, menuOpen} = ctx;
  const {device, fn} = control;
  const actual = house.statusByDevice[device.id]?.values[fn.code];
  // Left / right build up a value first, so a burst of presses sends one command.
  const [draft, setDraft] = useState<{value: unknown} | null>(null);
  const value = draft ? draft.value : actual;
  const on = isOn(fn, value);
  const block = blockFor(house, control);
  const usable = block === 'none';
  const stepper = fn.type !== 'Boolean' && usable;
  const [focused, setFocused] = useState(false);
  const hold = useRef(createSelectHold()).current;
  const holdTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const self = useRef<any>(null);
  const [handle, setHandle] = useState<number | undefined>();

  useEffect(() => {
    setHandle(findNodeHandle(self.current) ?? undefined);
  }, []);
  // Read when the timer fires: a re-render (a live update) must not restart the 450 ms wait.
  const latest = useRef({act, control});
  latest.current = {act, control};
  useEffect(() => {
    if (!draft) return;
    const t = setTimeout(() => {
      latest.current.act(latest.current.control, draft.value);
      setDraft(null);
    }, STEP_SEND_MS);
    return () => clearTimeout(t);
  }, [draft]);
  useEffect(() => () => {
    if (holdTimer.current) clearInterval(holdTimer.current);
  }, []);

  const stopHold = () => {
    if (holdTimer.current) clearInterval(holdTimer.current);
    holdTimer.current = null;
  };
  const click = () => {
    if (!usable) return;
    setDraft(null);
    const v = primaryValue(fn, value);
    if (v !== null) act(control, v);
  };

  useRemote(e => {
    if (e.type === 'select') {
      if (e.action === 0) {
        hold.down(Date.now());
        if (!holdTimer.current) {
          holdTimer.current = setInterval(() => {
            if (hold.tick(Date.now()) === 'menu') {
              stopHold();
              setDraft(null);
              openMenu(control, 'hold');
            }
          }, HOLD_TICK_MS);
        }
      } else {
        stopHold();
        if (hold.up(Date.now()) === 'click') click();
      }
    } else if (e.type === 'menu' && e.action === 0) {
      setDraft(null);
      openMenu(control, 'menu');
    } else if ((e.type === 'left' || e.type === 'right') && e.action === 0 && stepper) {
      const next = stepValue(fn, value, e.type === 'right' ? 1 : -1);
      if (next !== null) setDraft({value: next});
    }
  }, focused && !menuOpen);

  // Focus stays on the tile while a key can still step; at either end it moves on.
  const keep = (dir: 1 | -1) => (stepper && stepValue(fn, value, dir) !== null ? handle : undefined);

  const lit = on && !fn.protected;
  const kind = kindOf(fn);
  const fg = lit ? (s.dark ? Tw.slate900 : Tw.white) : s.title;
  const hint = blockHint(block);
  const label = hint && !on ? hint : valueLabel(fn, value) + (hint ? ` · ${hint}` : '');
  const target = scheduleTarget(device, fn);
  const scheduled = target ? house.schedules.filter(x => x.deviceId === device.id && x.code === target.code).length : 0;
  const isFav = house.favourites.some(f => f.deviceId === device.id && f.code === fn.code);
  const dim = !usable && block !== 'appLocked' && block !== 'setup';

  return (
    <View style={{width}}>
      {caption ? (
        <Text style={[styles.caption, {color: s.muted}]} numberOfLines={2}>
          {caption}
        </Text>
      ) : null}
      <Focusable
        ref={(r: any) => {
          self.current = r;
          if (typeof ref === 'function') ref(r);
          else if (ref) (ref as React.RefObject<any>).current = r;
        }}
        label={fn.name}
        radius={26}
        // A whole-row tile grows less, so it stays inside the content area.
        scale={fn.type === 'Boolean' ? 1.05 : 1.02}
        onPress={() => {}}
        onFocus={() => {
          setFocused(true);
          ctx.lastTile.current = self;
        }}
        onBlur={() => {
          setFocused(false);
          // A hold that opened the menu never sees its key-up here.
          stopHold();
          hold.up(Date.now());
        }}
        nextFocusLeft={keep(-1)}
        nextFocusRight={keep(1)}>
        <View style={[styles.tile, lit ? {backgroundColor: s.dark ? Tw.white : kind.from} : off(s.dark), dim && styles.dim]}>
          <View style={styles.top}>
            <View style={[styles.iconBox, {backgroundColor: lit ? 'rgba(255,255,255,0.25)' : s.dark ? 'rgba(255,255,255,0.1)' : 'rgba(226,232,240,0.7)'}]}>
              <Icon name={fn.superProtected ? 'shield-check' : kind.icon} size={26} color={lit ? fg : s.dark ? Tw.slate300 : Tw.slate500} />
            </View>
            <View style={styles.grow} />
            {isFav && <Icon name="star" size={20} color="#FBBF24" />}
          </View>
          <View style={styles.grow} />
          <Text style={[styles.name, {color: fg}]} numberOfLines={3}>
            {fn.name}
          </Text>
          <View style={styles.valueRow}>
            <Text style={[styles.value, {color: lit ? fg : s.muted}]} numberOfLines={1}>
              {label}
            </Text>
            {fn.type !== 'Boolean' && focused && usable && <Text style={[styles.arrows, {color: lit ? fg : s.faint}]}>◀ ▶</Text>}
          </View>
          {fn.type !== 'Boolean' && <Level fn={fn} value={value} lit={lit} />}
          {scheduled > 0 && (
            <View style={[styles.badge, {backgroundColor: s.dark ? '#1E293B' : Tw.white}]}>
              <Icon name="clock" size={12} color={s.dark ? '#7DD3FC' : '#0284C7'} />
              <Text style={[styles.badgeText, {color: s.dark ? '#7DD3FC' : '#0284C7'}]}>{scheduled}</Text>
            </View>
          )}
        </View>
      </Focusable>
    </View>
  );
}

const off = (dark: boolean) =>
  dark ? {backgroundColor: 'rgba(255,255,255,0.05)', borderColor: 'rgba(255,255,255,0.10)', borderWidth: 1} : {backgroundColor: 'rgba(255,255,255,0.40)', borderColor: 'rgba(255,255,255,0.55)', borderWidth: 1};

/** A thin bar for how far up a fan or dimmer is. */
function Level({fn, value, lit}: {fn: DeviceFunction; value: unknown; lit: boolean}) {
  const s = useTheme();
  let frac: number;
  if (fn.type === 'Enum') {
    const range = fn.range ?? [];
    const i = Math.max(0, range.indexOf(String(value ?? '')));
    frac = range.length > 1 ? i / (range.length - 1) : 0;
  } else {
    const low = fn.min ?? 0;
    const high = Math.max(fn.max ?? 100, low + 1);
    const n = Number(value);
    frac = Math.min(Math.max(((Number.isFinite(n) && value != null ? n : low) - low) / (high - low), 0), 1);
  }
  const track = lit ? 'rgba(0,0,0,0.15)' : s.dark ? 'rgba(255,255,255,0.12)' : Tw.slate200;
  const fill = lit ? (s.dark ? Tw.slate900 : Tw.white) : Tw.brand500;
  return (
    <View style={[styles.track, {backgroundColor: track}]}>
      <View style={[styles.fill, {width: `${frac * 100}%`, backgroundColor: fill}]} />
    </View>
  );
}

const styles = StyleSheet.create({
  // A caption can take two lines: the tiles still line up.
  grid: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: GAP},
  caption: {fontSize: 14, marginLeft: 4, marginBottom: 6},
  tile: {height: 172, borderRadius: 26, padding: 18, overflow: 'hidden'},
  dim: {opacity: 0.55},
  top: {flexDirection: 'row', alignItems: 'center'},
  iconBox: {width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center'},
  grow: {flex: 1},
  name: {fontSize: 17, lineHeight: 21, fontWeight: '600'},
  valueRow: {flexDirection: 'row', alignItems: 'center'},
  value: {flex: 1, fontSize: 16},
  arrows: {fontSize: 15},
  track: {marginTop: 8, height: 6, borderRadius: 3, overflow: 'hidden'},
  fill: {height: 6, borderRadius: 3},
  badge: {position: 'absolute', right: 12, bottom: 12, height: 24, borderRadius: 12, paddingHorizontal: 6, flexDirection: 'row', alignItems: 'center', gap: 2},
  badgeText: {fontSize: 11, fontWeight: '700'},
});
