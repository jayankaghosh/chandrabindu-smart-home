// Game Nights: the hub's own page, so a game added on the hub is here without a new app.
import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {CookieManager, WebView} from '@amazon-devices/webview';
import {probe} from '../api/hub';
import {useBack, useKeepAwake, useRemote} from '../tv/keys';
import {Button} from '../ui/Button';
import {SAFE, useTheme} from '../ui/theme';
import {ALIVE_JS, alive, ASKED, BACK_JS, inGames, STUCK_MS, stayMs} from './games';

const COOKIE = 'shc_session';
type Props = {address: string; token: string; onExit: () => void};

export function GamesScreen({address, token, onExit}: Props) {
  const s = useTheme();
  const web = useRef<React.ComponentRef<typeof WebView>>(null);
  const [turn, setTurn] = useState(0);
  const [phase, setPhase] = useState<
    'signingIn' | 'loading' | 'open' | 'failed'
  >('signingIn');
  const shownAt = useRef<number | null>(null);
  const loaded = useRef(false);
  const goodbye = useRef<{
    then: () => void;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);

  // Whatever takes the web view down goes through here.
  const takeDown = (then: () => void) => {
    if (goodbye.current) return;
    const run = () => {
      goodbye.current = null;
      shownAt.current = null;
      then();
    };
    const ms = stayMs(shownAt.current, loaded.current, Date.now());
    if (ms) goodbye.current = {then: run, timer: setTimeout(run, ms)};
    else run();
  };
  // The TV can stop drawing the page, or stop giving it the remote, with nothing said about it. So each press is followed
  // up, and a page that doesn't answer is opened again: the hub has the game, so it goes on where it was.
  const asking = useRef<{since: number; timer: ReturnType<typeof setInterval>} | null>(null);
  const settled = () => {
    if (asking.current) clearInterval(asking.current.timer);
    asking.current = null;
  };
  useRemote((e) => {
    if (e.action !== 0 || asking.current || !ASKED.includes(e.type)) return;
    const since = Date.now();
    const ask = () => {
      if (Date.now() - since < STUCK_MS) return web.current?.injectJavaScript(ALIVE_JS);
      settled();
      takeDown(() => setTurn((n) => n + 1));
    };
    asking.current = {since, timer: setInterval(ask, 1000)};
  }, phase === 'open');
  useEffect(
    () => () => {
      settled();
      if (goodbye.current) clearTimeout(goodbye.current.timer);
    },
    [],
  );

  // The page signs in with this person's session, for as long as it is open.
  useEffect(() => {
    let live = true;
    loaded.current = false;
    setPhase('signingIn');
    probe(address)
      .then(
        (hub) =>
          hub !== null &&
          CookieManager.set(address, {
            name: COOKIE,
            value: token,
            path: '/',
            httpOnly: true,
          }),
      )
      .then(
        (ok) => {
          if (!live) return;
          if (ok) shownAt.current = Date.now();
          setPhase(ok ? 'loading' : 'failed');
        },
        () => live && setPhase('failed'),
      );
    return () => {
      live = false;
      CookieManager.set(address, {
        name: COOKIE,
        value: '',
        path: '/',
        expires: '2000-01-01T00:00:00Z',
      }).catch(() => {});
    };
  }, [address, token, turn]);

  // Everyone looks at the TV and plays on their phones: no key comes for minutes.
  useKeepAwake(phase === 'open');
  useBack(() => {
    if (phase === 'open') web.current?.injectJavaScript(BACK_JS);
    else takeDown(onExit);
    return true;
  }, true);

  if (phase === 'failed')
    return (
      <View style={[styles.note, {backgroundColor: s.bg}]}>
        <Text style={[styles.text, {color: s.text}]}>
          Game Nights didn't open. Is the hub on?
        </Text>
        <View style={styles.buttons}>
          <Button
            label="Try again"
            preferred
            onPress={() => setTurn((n) => n + 1)}
          />
          <Button label="Back" ghost onPress={onExit} />
        </View>
      </View>
    );
  return (
    <View style={styles.fill}>
      {phase !== 'signingIn' && (
        <WebView
          ref={web}
          style={styles.fill}
          hasTVPreferredFocus
          source={{uri: `${address}/games`}}
          javaScriptEnabled
          domStorageEnabled
          mediaPlaybackRequiresUserAction={false}
          allowsDefaultMediaControl={false}
          onShouldStartLoadWithRequest={(e) => {
            if (inGames(e.url, address)) return true;
            // Close was pressed on the page: its key-up must not press Game Nights again on the launcher.
            setTimeout(() => takeDown(onExit), 400);
            return false;
          }}
          onMessage={(e) => {
            if (asking.current && alive(e.nativeEvent.data, asking.current.since)) settled();
          }}
          onLoad={(e) => {
            settled();
            loaded.current = true;
            const leaving = goodbye.current;
            if (leaving) {
              clearTimeout(leaving.timer);
              leaving.then();
            } else if (inGames(e.nativeEvent.url, address))
              setPhase((p) => (p === 'loading' ? 'open' : p));
            else takeDown(onExit);
          }}
          onError={() =>
            phase === 'loading' && takeDown(() => setPhase('failed'))
          }
          onHttpError={(e) =>
            e.nativeEvent.isMainFrame && takeDown(() => setPhase('failed'))
          }
        />
      )}
      {phase !== 'open' && (
        <View
          style={[StyleSheet.absoluteFill, styles.note]}
          pointerEvents="none">
          <ActivityIndicator size="large" color="#ffffff" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {flex: 1, backgroundColor: '#062f32'},
  note: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    paddingHorizontal: SAFE.h,
    paddingVertical: SAFE.v,
  },
  text: {fontSize: 22, textAlign: 'center'},
  buttons: {flexDirection: 'row', gap: 12},
});
