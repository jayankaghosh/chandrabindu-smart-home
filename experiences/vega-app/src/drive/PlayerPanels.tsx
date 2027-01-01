// The player's side panels: Episodes, Audio and subtitles, About, Speed and Lights. The film goes on beside them.
import React, {useContext, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, FlatList, Image, StyleSheet, Text, View} from 'react-native';
import {request, thumbUrl} from '../api/hub';
import {entries, resumeKey} from '../api/storage';
import {blockHint, houseBlocked, primaryValue, stepValue} from '../home/controls';
import {HouseContext, lightsFor, pickableRooms} from '../home/lights';
import {blockFor, ControlRef, kindOf} from '../home/Tile';
import {useTvRoom} from '../home/tvRoom';
import {isOn, valueLabel} from '../shared';
import {useRemote} from '../tv/keys';
import {Focusable} from '../ui/Focusable';
import {Icon, IconName} from '../ui/Icon';
import {SAFE, Tw} from '../ui/theme';
import {About, ABOUT_LOST, ABOUT_NONE, AboutPart, aboutParts, aboutUrl, isBare, madeLine, Person} from './about';
import {authImageSource} from './authImage';
import {Track} from './mkv/mkv';
import {ACCENT, CueSize} from './PlayerParts';
import {minutesLeft, parseResume, shouldOffer} from './resume';
import {Episode, episodeLabel, seasonLabel, seasonsOf, Series} from './series';
import {Sidecar, trackLabels} from './subtitles';

type RowProps = {
  label: string;
  small?: string | null;
  /** What a screen reader adds to the label. */
  says?: string;
  icon?: IconName;
  /** Ticked, or not; left out for rows that aren't a choice. */
  on?: boolean;
  /** An on/off switch at the end. */
  sw?: boolean;
  /** A heading that opens and closes what is under it. */
  open?: boolean;
  now?: boolean;
  dim?: boolean;
  preferred?: boolean;
  left?: React.ReactNode;
  /** Left out for rows that are only read. */
  onPress?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
};

const Row = ({label, small, says, icon, on, sw, open, now, dim, preferred, left, onPress, onFocus, onBlur}: RowProps) => {
  const state = sw !== undefined ? (sw ? 'on' : 'off') : open !== undefined ? (open ? 'open' : 'closed') : on ? 'chosen' : null;
  return (
    <Focusable
      label={[label, says ?? small, state, now && 'playing now'].filter(Boolean).join(', ')}
      radius={14}
      scale={1}
      preferred={preferred}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}>
      {focused => (
        <View style={[styles.row, focused && styles.rowOn, dim && styles.dim]}>
          {left}
          {icon && <Icon name={icon} size={24} />}
          {on !== undefined && (
            <View style={!on && styles.hidden}>
              <Icon name="check" size={20} />
            </View>
          )}
          <View style={styles.grow}>
            <Text style={styles.label} numberOfLines={2}>
              {label}
            </Text>
            {now ? <Text style={styles.now}>Playing now</Text> : small ? <Text style={styles.small}>{small}</Text> : null}
          </View>
          {sw !== undefined && (
            <View style={[styles.sw, sw && styles.swOn]}>
              <View style={[styles.knob, sw && styles.knobOn]} />
            </View>
          )}
          {open !== undefined && (
            <View style={{transform: [{rotate: open ? '90deg' : '0deg'}]}}>
              <Icon name="chevron-right" size={22} color={Tw.slate400} />
            </View>
          )}
        </View>
      )}
    </Focusable>
  );
};

const Section = ({text}: {text: string}) => <Text style={styles.section}>{text}</Text>;

export const Panel = ({title, small, children}: {title: string; small?: string; children: React.ReactNode}) => (
  <View style={styles.panel}>
    <Text style={styles.title} numberOfLines={1}>
      {title}
      {small ? <Text style={styles.titleSmall}>{`   ${small}`}</Text> : null}
    </Text>
    {children}
  </View>
);

/** Rows that scroll with the focus. A new `from` goes back to the top. */
const List = ({children, from}: {children: React.ReactNode[]; from?: string | null}) => {
  const list = useRef<FlatList>(null);
  useEffect(() => {
    if (from !== undefined) list.current?.scrollToOffset({offset: 0, animated: false});
  }, [from]);
  return (
    <FlatList
      ref={list}
      data={(children as any[]).flat(2).filter(Boolean)}
      keyExtractor={(x: any, i) => x.key ?? `${i}`}
      renderItem={({item}) => item as React.ReactElement}
      contentContainerStyle={styles.list}
      initialNumToRender={20}
      showsVerticalScrollIndicator={false}
    />
  );
};

export const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
export const SpeedPanel = ({speed, onPick}: {speed: number; onPick: (v: number) => void}) => (
  <Panel title="Speed">
    <List>{SPEEDS.map(v => <Row key={v} label={v === 1 ? 'Normal' : `${v}x`} on={v === speed} preferred={v === speed} onPress={() => onPick(v)} />)}</List>
  </Panel>
);

type SoundProps = {
  audios: Track[];
  audio: Track | null;
  onAudio: (t: Track) => void;
  subs: Sidecar[];
  chosen: Sidecar | null;
  onSubs: (s: Sidecar | null) => void;
  size: CueSize;
  onSize: (s: CueSize) => void;
};
export function SoundPanel({audios, audio, onAudio, subs, chosen, onSubs, size, onSize}: SoundProps) {
  const names = trackLabels(audios);
  return (
    <Panel title="Audio and subtitles">
      <List>
        {audios.length > 0 && <Section key="audio" text="Audio" />}
        {audios.map((t, i) => <Row key={`a${t.no}`} label={names[i]} on={t === audio} onPress={() => onAudio(t)} />)}
        <Section key="subs" text="Subtitles" />
        {[null, ...subs].map(s => {
          const on = (s?.path ?? null) === (chosen?.path ?? null);
          return <Row key={s?.path ?? 'off'} label={s?.label ?? 'Off'} on={on} preferred={on} onPress={() => onSubs(s)} />;
        })}
        {subs.length === 0 && (
          <Text key="none" style={styles.note}>
            This film has no subtitles. Put a .srt file in its folder.
          </Text>
        )}
        {subs.length > 0 && <Section key="size" text="Subtitle size" />}
        {subs.length > 0 &&
          (['small', 'medium', 'large'] as CueSize[]).map(k => <Row key={k} label={k[0].toUpperCase() + k.slice(1)} on={k === size} onPress={() => onSize(k)} />)}
      </List>
    </Panel>
  );
}

/** Words to read: in focus they are lit, so that the remote can go down the panel. */
const Words = ({head, text}: {head?: string; text: string}) => (
  <Focusable label={[head, text].filter(Boolean).join('. ')} radius={14} scale={1}>
    {focused => (
      <View style={[styles.words, focused && styles.rowOn]}>
        {!!head && <Text style={styles.made}>{head}</Text>}
        {!!text && <Text style={styles.text}>{text}</Text>}
      </View>
    )}
  </Focusable>
);

/** The person's icon stays when there is no photo, or it doesn't load. */
const Face = ({person, lanBase, token}: {person: Person; lanBase: string; token: string}) => (
  <View style={styles.face}>
    <Icon name="user" size={26} color={Tw.slate400} />
    {!!person.photo && <Image accessible={false} aria-hidden source={authImageSource(thumbUrl(lanBase, person.photo), token)} resizeMode="cover" style={StyleSheet.absoluteFill} />}
  </View>
);

export function AboutPanel({path, lanBase, token}: {path: string; lanBase: string; token: string}) {
  const [about, setAbout] = useState<About | null>();
  const [lost, setLost] = useState(false);
  // One part at a time. Undefined until one is pressed: the first is open.
  const [picked, setPicked] = useState<AboutPart | null>();
  useEffect(() => {
    let live = true;
    request<{about: About | null}>(lanBase, aboutUrl(path), {token}).then(
      r => live && setAbout(r.about ?? null),
      () => live && setLost(true),
    );
    return () => {
      live = false;
    };
  }, [path, lanBase, token]);
  if (lost || about === undefined || isBare(about))
    return (
      <Panel key="wait" title="About">
        {!lost && about === undefined ? <ActivityIndicator color={ACCENT} /> : <Text style={styles.note}>{lost ? ABOUT_LOST : ABOUT_NONE}</Text>}
      </Panel>
    );
  const a = about!;
  const parts = aboutParts(a);
  const open = picked === undefined ? parts[0] : picked;
  const inside = {
    Story: [<Words key="story" head={madeLine(a)} text={a.description} />],
    Cast: a.cast.map((p, i) => <Row key={`c${i}`} label={p.name} small={p.character} left={<Face person={p} lanBase={lanBase} token={token} />} />),
    Trivia: a.trivia.map((t, i) => <Words key={`t${i}`} text={t} />),
  };
  return (
    <Panel key="about" title="About">
      <List from={open}>
        {parts.map((p, i) => [
          <Row key={p} label={p} open={p === open} preferred={i === 0} onPress={() => setPicked(p === open ? null : p)} />,
          ...(p === open ? inside[p] : []),
        ])}
      </List>
    </Panel>
  );
}

const EPISODE_H = 78;
const SECTION_H = 34;

type EpisodesProps = {series: Series; path: string; posMs: number; durMs: number; hubId: string; username: string; lanBase: string; token: string; onPick: (e: Episode) => void};
export function EpisodesPanel({series, path, posMs, durMs, hubId, username, lanBase, token, onPick}: EpisodesProps) {
  const [saved, setSaved] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    entries(resumeKey(hubId, username, '')).then(
      s => live && setSaved(s),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [hubId, username]);
  const seasons = seasonsOf(series);
  const items = useRef(seasons.flatMap((n): (number | Episode)[] => [...(seasons.length > 1 ? [n] : []), ...series.episodes.filter(e => e.season === n)])).current;
  const heights = items.map(x => (typeof x === 'number' ? SECTION_H : EPISODE_H));
  const at = items.findIndex(x => typeof x !== 'number' && x.entry.path === path);
  const [focused, setFocused] = useState(items[at] as Episode | undefined);
  return (
    <Panel title="Episodes" small={seasons.length > 1 ? series.title : seasonLabel(seasons[0])}>
      <FlatList
        data={items}
        keyExtractor={x => (typeof x === 'number' ? `season-${x}` : x.entry.path)}
        getItemLayout={(_, i) => ({length: heights[i], offset: heights.slice(0, i).reduce((s, h) => s + h, 0), index: i})}
        initialScrollIndex={Math.max(at - 1, 0)}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
        renderItem={({item}) => {
          if (typeof item === 'number') return <Section text={seasonLabel(item)} />;
          const now = item.entry.path === path;
          const r = now ? {pos: posMs, dur: durMs} : parseResume(saved[item.entry.path]);
          const part = r && r.dur > 0 ? Math.min(r.pos / r.dur, 1) : 0;
          const over = !now && !!r && r.pos >= 30000 && !shouldOffer(r.pos, r.dur);
          return (
            <View style={styles.episode}>
              <Row
                label={`${item.number}. ${episodeLabel(item)}`}
                small={over ? 'Watched' : r && part > 0 ? `${minutesLeft(r.dur - r.pos)} min left` : null}
                now={now}
                preferred={now}
                onPress={() => onPick(item)}
                onFocus={() => setFocused(item)}
                left={
                  <View style={styles.pic}>
                    <Image accessible={false} aria-hidden source={authImageSource(thumbUrl(lanBase, item.entry.path), token)} style={StyleSheet.absoluteFill} />
                    <View style={[styles.seen, {width: `${(over ? 1 : part) * 100}%`}]} />
                  </View>
                }
              />
            </View>
          );
        }}
      />
      {series.episodes.some(e => e.description) && (
        <Text style={styles.about} numberOfLines={6}>
          {focused?.description}
        </Text>
      )}
    </Panel>
  );
}

/** This TV's room, favourites from the others, and the routines. `keepsLeft`: the fan or dimmer Left is turning down, so it must not close the panel. */
export function LightsPanel({hubId, keepsLeft}: {hubId: string; keepsLeft: React.RefObject<string | null>}) {
  const house = useContext(HouseContext);
  const [roomId, pickRoom] = useTvRoom(hubId);
  const [choosing, setChoosing] = useState(false);
  if (!house) return null;
  if (choosing)
    return (
      <Panel key="rooms" title="Which room is this TV in?">
        <List>
          {pickableRooms(house.rooms).map((r, i) => (
            <Row
              key={r.id}
              label={r.name}
              on={r.id === roomId}
              preferred={roomId ? r.id === roomId : i === 0}
              onPress={() => {
                pickRoom(r.id);
                setChoosing(false);
              }}
            />
          ))}
        </List>
      </Panel>
    );
  const {room, here, favourites} = lightsFor(house, roomId);
  const blocked = houseBlocked(house);
  const nothing = !here.length && !favourites.length && !house.routines.length;
  return (
    <Panel key="lights" title="Lights" small="without leaving the film">
      <List>
        {!room && <Row key="choose" icon="house" label="Choose this TV's room" small="Its lights and fans will be here" preferred onPress={() => setChoosing(true)} />}
        {room && <Section key="here" text={room.name} />}
        {here.map((c, i) => <ControlRow keepsLeft={keepsLeft} key={`${c.device.id}:${c.fn.code}`} control={c} preferred={i === 0} />)}
        {favourites.length > 0 && <Section key="favs" text="Favourites" />}
        {favourites.map((c, i) => <ControlRow keepsLeft={keepsLeft} key={`${c.device.id}:${c.fn.code}`} control={c} where={c.room.name} preferred={!!room && !here.length && i === 0} />)}
        {house.routines.length > 0 && <Section key="routines" text="Routines" />}
        {house.routines.map((r, i) => (
          <Row
            key={`r${r.id}`}
            icon="wand-sparkles"
            label={r.name}
            small={house.runningRoutines[r.id] ? 'Running' : house.routineResults[r.id]}
            dim={blocked}
            preferred={!!room && !here.length && !favourites.length && i === 0}
            onPress={() => !blocked && !house.runningRoutines[r.id] && house.runRoutine(r.id)}
          />
        ))}
        {nothing && room && (
          <Text key="none" style={styles.note}>
            Nothing to switch in this room.
          </Text>
        )}
      </List>
    </Panel>
  );
}

const STEP_SEND_MS = 450;

/** Select switches it, or steps a fan. Left and right set the level of a fan or dimmer. */
function ControlRow({control, where, preferred, keepsLeft}: {control: ControlRef; where?: string; preferred?: boolean; keepsLeft: React.RefObject<string | null>}) {
  const house = useContext(HouseContext)!;
  const {device, fn} = control;
  const [focused, setFocused] = useState(false);
  // Presses in a row build the level up first, so one command goes out.
  const [draft, setDraft] = useState<{value: unknown} | null>(null);
  const value = draft ? draft.value : house.statusByDevice[device.id]?.values[fn.code];
  const block = blockFor(house, control);
  const {send} = house;
  useEffect(() => {
    if (!draft) return;
    const t = setTimeout(() => {
      send(device.id, fn.code, draft.value);
      setDraft(null);
    }, STEP_SEND_MS);
    return () => clearTimeout(t);
  }, [draft, send, device.id, fn.code]);
  // Closing the panel straight after a press still sends it.
  const waiting = useRef<{value: unknown} | null>(null);
  waiting.current = draft;
  useEffect(
    () => () => {
      if (waiting.current) send(device.id, fn.code, waiting.current.value);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useRemote(e => {
    if (e.action !== 0 || (e.type !== 'left' && e.type !== 'right') || fn.type === 'Boolean' || block !== 'none') return;
    const next = stepValue(fn, value, e.type === 'right' ? 1 : -1);
    if (next !== null) setDraft({value: next});
  }, focused);
  const own = `${device.id}:${fn.code}`;
  const letGo = () => {
    if (keepsLeft.current === own) keepsLeft.current = null;
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => letGo, []);
  const level = fn.type === 'Boolean' ? null : valueLabel(fn, value);
  return (
    <Row
      icon={kindOf(fn).icon}
      label={fn.name}
      small={[blockHint(block) ?? level, where].filter(Boolean).join('  ·  ') || null}
      sw={isOn(fn, value)}
      dim={block !== 'none'}
      preferred={preferred}
      onFocus={() => {
        setFocused(true);
        keepsLeft.current = fn.type === 'Boolean' ? null : own;
      }}
      onBlur={() => {
        setFocused(false);
        letGo();
      }}
      onPress={() => {
        if (block !== 'none') return;
        const next = primaryValue(fn, value);
        if (next === null) return;
        // A fan's steps wait like the arrow keys' do; a switch goes at once, in place of a step still waiting.
        if (fn.type === 'Enum') return setDraft({value: next});
        setDraft(null);
        send(device.id, fn.code, next);
      }}
    />
  );
}

const styles = StyleSheet.create({
  panel: {position: 'absolute', right: 0, top: 0, bottom: 0, width: 400, paddingTop: SAFE.v, paddingRight: 34, paddingLeft: 18, backgroundColor: 'rgba(11,11,15,0.94)'},
  title: {color: Tw.white, fontSize: 24, lineHeight: 30, fontWeight: '700', marginBottom: 8, marginLeft: 6},
  titleSmall: {color: Tw.slate400, fontSize: 16, fontWeight: '400'},
  // Room for the focus ring, which the list would cut off.
  list: {paddingHorizontal: 6, paddingTop: 4, paddingBottom: SAFE.v},
  section: {height: SECTION_H, color: Tw.slate400, fontSize: 15, paddingHorizontal: 10, paddingTop: 11},
  row: {minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7, marginVertical: 2},
  rowOn: {backgroundColor: 'rgba(255,255,255,0.1)'},
  dim: {opacity: 0.45},
  hidden: {opacity: 0},
  grow: {flex: 1},
  label: {color: Tw.white, fontSize: 18, lineHeight: 22},
  small: {color: Tw.slate400, fontSize: 14, lineHeight: 18},
  now: {color: ACCENT, fontSize: 14, lineHeight: 18, fontWeight: '600'},
  words: {borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, marginVertical: 2},
  made: {color: Tw.slate400, fontSize: 15, lineHeight: 20, marginBottom: 6},
  text: {color: Tw.slate300, fontSize: 16, lineHeight: 22},
  face: {width: 52, height: 52, borderRadius: 26, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#1E293B'},
  note: {color: Tw.slate400, fontSize: 15, padding: 10},
  episode: {height: EPISODE_H, justifyContent: 'center'},
  // The episode in focus, under the list: always this tall, so the list never moves.
  about: {height: 6 * 20 + 12 + SAFE.v, paddingTop: 12, paddingBottom: SAFE.v, paddingHorizontal: 10, color: Tw.slate300, fontSize: 15, lineHeight: 20},
  pic: {width: 104, height: 59, borderRadius: 8, overflow: 'hidden', backgroundColor: '#1E293B'},
  seen: {position: 'absolute', left: 0, bottom: 0, height: 4, backgroundColor: ACCENT},
  sw: {width: 46, height: 26, borderRadius: 13, backgroundColor: '#3A3A45', padding: 3},
  swOn: {backgroundColor: ACCENT},
  knob: {width: 20, height: 20, borderRadius: 10, backgroundColor: Tw.white},
  knobOn: {marginLeft: 20},
});
