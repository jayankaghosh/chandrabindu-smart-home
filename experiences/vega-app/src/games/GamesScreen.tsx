// Game Nights: the hub works out every page and says what goes where (lib/tvScreens/README.md), and this draws it. A game
// added on the hub is here without a new app.
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ActivityIndicator, AppState, Image, StyleSheet, Text, useWindowDimensions, View} from 'react-native';
import {request, reportUnauthorized} from '../api/hub';
import {openEvents} from '../api/sse';
import {get, set} from '../api/storage';
import {useBack, useKeepAwake, useRemote} from '../tv/keys';
import {Button} from '../ui/Button';
import {SAFE, useTheme} from '../ui/theme';
import {FONTS} from './fonts';
import {createLeads} from './leads';
import {DeskContext, Thing} from './Page';
import {createSounds} from './sounds';
import {createStage, Dir, FromTv, pictures} from './stage';

const PATH = '/api/games/screen';
const KEEP = 'games-keep';
/** The hub says something every 10 s. */
const DEAD_MS = 25_000;
/** A page is shown without a picture that takes longer. */
const PICTURE_MS = 500;
/** How long a hub that isn't there is tried before saying so. */
const OPEN_MS = 10_000;
type Props = {address: string; token: string; onExit: () => void};
type Phase = 'loading' | 'open' | 'failed' | 'old' | 'full' | 'away';

const WORDS: Partial<Record<Phase, string>> = {
  failed: "Game Nights didn't open. Is the hub on?",
  old: 'Update the hub to play Game Nights here.',
  away: 'Game Nights only works on your home Wi-Fi.',
  full: 'Game Nights is already open on too many TVs.',
};

const REFUSED: Record<number, Phase> = {403: 'away', 404: 'old', 429: 'full'};

export function GamesScreen(props: Props) {
  const s = useTheme();
  const [turn, setTurn] = useState(0);
  const [phase, setPhase] = useState<Phase>('loading');
  const words = WORDS[phase];
  useBack(() => {
    props.onExit();
    return true;
  }, phase !== 'open');
  return (
    <View style={styles.fill}>
      {!words && <Night key={turn} {...props} phase={phase} setPhase={setPhase} />}
      {phase === 'loading' && (
        <View style={[StyleSheet.absoluteFill, styles.note]} pointerEvents="none">
          <ActivityIndicator size="large" color="#ffffff" />
        </View>
      )}
      {words && (
        <View style={[styles.note, {backgroundColor: s.bg}]}>
          <Text style={[styles.text, {color: s.text}]}>{words}</Text>
          <View style={styles.buttons}>
            <Button
              label="Try again"
              preferred
              onPress={() => {
                setPhase('loading');
                setTurn(t => t + 1);
              }}
            />
            <Button label="Back" ghost onPress={props.onExit} />
          </View>
        </View>
      )}
    </View>
  );
}

const DIRS = ['left', 'right', 'up', 'down'];

function Night({address, token, onExit, phase, setPhase}: Props & {phase: Phase; setPhase: (p: Phase) => void}) {
  const {width, height} = useWindowDimensions();
  const u = Math.min(width / 1280, height / 720);
  const stage = useRef(createStage()).current;
  const leads = useMemo(() => createLeads(stage), [stage]);
  useEffect(() => leads.close, [leads]);
  const sid = useRef(`vega-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`).current;
  const desk = useMemo(() => ({stage, leads, u, address, token}), [stage, leads, u, address, token]);
  const [soon, setSoon] = useState<{src: string[]; done: () => void} | null>(null);
  const [lost, setLost] = useState(false);
  const latest = useRef({onExit, setPhase});
  latest.current = {onExit, setPhase};

  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const reopen = useRef(() => {});
  const up = useRef(false);
  const lot = useRef(0);
  const send = useCallback(
    (what: object) => {
      const bye = 'bye' in what;
      if (!up.current && !bye) return;
      const mine = lot.current;
      // One after the other, so the hub hears presses in the order they were made.
      sending.current = sending.current
        .then(() => (bye || mine === lot.current ? request(address, PATH, {token, method: 'POST', body: {sid, ...what}, timeoutMs: 6000}) : Promise.reject(new Error('dropped'))))
        .catch(e => {
          if (bye) return;
          // No hub there, whether it is silent or what stands before it answers in its place.
          const gone = !e?.status || e.status >= 500;
          if (mine === lot.current && (gone || e.status === 404)) {
            // What was pressed while nobody listened must not all happen later.
            lot.current++;
            // The line that is open leads nowhere. After a 404 the hub is there again, with another page.
            reopen.current();
          }
          if (gone && 'back' in what) latest.current.onExit();
        });
    },
    [address, token, sid],
  );

  useEffect(() => {
    const sounds = createSounds(address, SILENT);
    const seen = new Set<string>();
    const queue: FromTv[] = [];
    const born = Date.now();
    let busy = false, over = false, opened = false, tries = 0;
    let stop = () => {};
    let retry: ReturnType<typeof setTimeout> | null = null;
    let late: ReturnType<typeof setTimeout> | null = null;

    const show = (m: FromTv) => {
      stage.apply(m, Date.now());
      if (!opened) {
        opened = true;
        latest.current.setPhase('open');
      }
    };
    const next = () => {
      if (busy || over) return;
      const m = queue.shift();
      if (!m) return;
      const src = pictures(m).filter(x => !seen.has(x));
      if (!src.length) {
        show(m);
        return next();
      }
      // The pictures first, out of sight, so that a page is there all at once.
      busy = true;
      let left = src.length;
      let gone = false;
      const go = () => {
        // A picture that comes after its time must not end the wait of the next message.
        if (gone || over) return;
        gone = true;
        busy = false;
        clearTimeout(timer);
        setSoon(null);
        show(m);
        next();
      };
      const timer = setTimeout(go, PICTURE_MS);
      src.forEach(x => seen.add(x));
      setSoon({src, done: () => --left <= 0 && go()});
    };
    const connect = async () => {
      const keep = (await get(KEEP).catch(() => null)) ?? '{}';
      if (over) return;
      const again = () => {
        up.current = false;
        if (over) return;
        if (!opened && Date.now() - born > OPEN_MS) return latest.current.setPhase('failed');
        late ??= setTimeout(() => setLost(true), OPEN_MS);
        retry = setTimeout(connect, Math.min(5000, 1000 * ++tries));
      };
      stop = openEvents(
        address,
        token,
        {
          onEvent: (name, data) => {
            tries = 0;
            up.current = true;
            if (late) clearTimeout(late);
            late = null;
            setLost(false);
            if (name === 'beat') send({here: 1});
            if (name !== 'message') return;
            const m = JSON.parse(data) as FromTv & {failed?: 1};
            if (m.failed) return latest.current.setPhase('failed');
            if (m.keep) set(KEEP, JSON.stringify(m.keep)).catch(() => {});
            // The press that closes it must not press Game Nights again on the launcher when the key comes up.
            if (m.leave) return void setTimeout(() => latest.current.onExit(), 400);
            sounds.hear(m);
            if (m.all || m.set || m.del || m.focus) queue.push(m);
            next();
          },
          onNoStream: again,
          onUnauthorized: () => reportUnauthorized(token),
          onClosed: status => {
            const no = status && REFUSED[status];
            if (no) latest.current.setPhase(no);
            else again();
          },
        },
        2_000_000,
        `${PATH}?sid=${sid}&keep=${encodeURIComponent(keep)}&fonts=${FONTS.join(',')}&can=lead`,
        DEAD_MS,
      );
    };
    void connect();
    reopen.current = () => {
      if (over) return;
      stop();
      up.current = false;
      late ??= setTimeout(() => setLost(true), OPEN_MS);
      if (retry) clearTimeout(retry);
      retry = setTimeout(connect, 0);
    };
    return () => {
      over = true;
      stop();
      if (retry) clearTimeout(retry);
      if (late) clearTimeout(late);
      sounds.close();
      send({bye: 1});
    };
  }, [address, token, sid, stage, send]);

  // Home was pressed: nobody hears or sees it. The hub keeps the game.
  useEffect(() => {
    const sub = AppState.addEventListener('change', a => a === 'background' && latest.current.onExit());
    return () => sub.remove();
  }, []);

  // Everyone looks at the TV and plays on their phones: no key comes for minutes.
  useKeepAwake(phase === 'open');
  const down = useRef(false);
  useRemote(e => {
    if (e.type === 'select') {
      const on = stage.focused();
      if (e.action === 0 && !down.current && on) send({press: on.id});
      down.current = e.action === 0;
    } else if (e.action === 0 && DIRS.includes(e.type)) {
      const to = stage.move(e.type as Dir);
      if (to) send({focus: to.id});
    }
  }, phase === 'open');
  useBack(() => {
    // Without a hub to ask, Back still leads out.
    if (up.current) send({back: 1});
    else onExit();
    return true;
  }, phase === 'open');

  return (
    <DeskContext.Provider value={desk}>
      <View style={{position: 'absolute', left: (width - 1280 * u) / 2, top: (height - 720 * u) / 2, width: 1280 * u, height: 720 * u}}>
        {phase === 'open' && <Thing id="top" />}
        {lost && <Text style={styles.lost}>Reconnecting</Text>}
      </View>
      {soon && (
        <View style={styles.soon} pointerEvents="none">
          {soon.src.map(x => (
            <Image key={x} source={{uri: address + x, headers: {Authorization: `Bearer ${token}`}}} style={styles.dot} fadeDuration={0} onLoad={soon.done} onError={soon.done} />
          ))}
        </View>
      )}
    </DeskContext.Provider>
  );
}

/** Set by a build that is tried out at night. */
const SILENT = false;

const styles = StyleSheet.create({
  fill: {flex: 1, backgroundColor: '#062f32'},
  note: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24, paddingHorizontal: SAFE.h, paddingVertical: SAFE.v},
  text: {fontSize: 22, textAlign: 'center'},
  buttons: {flexDirection: 'row', gap: 12},
  soon: {position: 'absolute', left: 0, top: 0, width: 1, height: 1, opacity: 0.01, overflow: 'hidden'},
  dot: {position: 'absolute', left: 0, top: 0, width: 1, height: 1},
  lost: {position: 'absolute', left: 20, bottom: 16, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000000B0', color: '#ffffff', fontSize: 14},
});
