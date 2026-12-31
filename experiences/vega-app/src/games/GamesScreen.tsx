// Game Nights: the hub's own page, so a game added on the hub is here without a new app.
import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {CookieManager, WebView} from '@amazon-devices/webview';
import {probe} from '../api/hub';
import {useBack, useKeepAwake, useRemote} from '../tv/keys';
import {Button} from '../ui/Button';
import {SAFE, useTheme} from '../ui/theme';
import {ALIVE_JS, answer, ASKED, BACK_JS, giveUpMs, inGames, openMs, stayMs} from './games';

const COOKIE = 'shc_session';
/** A web view that has died doesn't answer about its cookies either. */
const SIGN_IN_MS = 12000;
type Props = {address: string; token: string; onExit: () => void};

export function GamesScreen({address, token, onExit}: Props) {
  const s = useTheme();
  const web = useRef<React.ComponentRef<typeof WebView>>(null);
  // The page on show comes last. A stuck one stays behind it until the next has opened: with none left the web view's own
  // process ends, and now and then it doesn't start again until the whole app does.
  const [pages, setPages] = useState([0]);
  const turn = pages[pages.length - 1];
  /** The page that may load: its sign-in is set. */
  const [signedIn, setSignedIn] = useState(-1);
  const again = () => setPages((p) => [p[p.length - 1] + 1]);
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
  const asking = useRef<{since: number; runs: boolean; timer: ReturnType<typeof setInterval>} | null>(null);
  const settled = () => {
    if (asking.current) clearInterval(asking.current.timer);
    asking.current = null;
  };
  useRemote((e) => {
    if (e.action !== 0 || asking.current || !ASKED.includes(e.type)) return;
    const since = Date.now();
    const ask = () => {
      if (Date.now() - since < giveUpMs(asking.current?.runs ?? false)) return web.current?.injectJavaScript(ALIVE_JS);
      settled();
      setPages((p) => [...p.slice(-1), p[p.length - 1] + 1]);
    };
    asking.current = {since, runs: false, timer: setInterval(ask, 1000)};
  }, phase === 'open');
  const runs = useRef(false);
  useEffect(() => {
    if (phase !== 'loading') return;
    runs.current = false;
    const since = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - since < openMs(runs.current)) return web.current?.injectJavaScript(ALIVE_JS);
      clearInterval(timer);
      takeDown(again);
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, turn]);
  useEffect(
    () => () => {
      settled();
      if (goodbye.current) clearTimeout(goodbye.current.timer);
    },
    [],
  );

  // The page signs in with this person's session, for as long as this screen is open. Not taken back between two pages: the
  // web view is busy closing one and starting the other.
  useEffect(
    () => () => {
      CookieManager.set(address, {
        name: COOKIE,
        value: '',
        path: '/',
        expires: '2000-01-01T00:00:00Z',
      }).catch(() => {});
    },
    [address],
  );
  useEffect(() => {
    let live = true;
    const never = setTimeout(() => live && setPhase((p) => (p === 'signingIn' ? 'failed' : p)), SIGN_IN_MS);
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
          if (ok) {
            shownAt.current = Date.now();
            setSignedIn(turn);
          }
          setPhase(ok ? 'loading' : 'failed');
        },
        () => live && setPhase('failed'),
      );
    return () => {
      live = false;
      clearTimeout(never);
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
          Game Nights didn't open. Is the hub on? If it is, press Home and open
          this app again.
        </Text>
        <View style={styles.buttons}>
          <Button
            label="Try again"
            preferred
            onPress={again}
          />
          <Button label="Back" ghost onPress={onExit} />
        </View>
      </View>
    );
  return (
    <View style={styles.fill}>
      {pages.map((page) => page <= signedIn && (
        <WebView
          key={page}
          ref={page === turn ? web : null}
          style={StyleSheet.absoluteFill}
          hasTVPreferredFocus
          source={{uri: `${address}/games`}}
          javaScriptEnabled
          domStorageEnabled
          mediaPlaybackRequiresUserAction={false}
          allowsDefaultMediaControl={false}
          onShouldStartLoadWithRequest={(e) => {
            if (page !== turn || inGames(e.url, address)) return true;
            // Close was pressed on the page: its key-up must not press Game Nights again on the launcher.
            setTimeout(() => takeDown(onExit), 400);
            return false;
          }}
          onMessage={(e) => {
            if (page !== turn) return;
            runs.current = true;
            if (!asking.current) return;
            const said = answer(e.nativeEvent.data, asking.current.since);
            if (said === 'drew') settled();
            else if (said) asking.current.runs = true;
          }}
          onLoad={(e) => {
            if (page !== turn) return;
            setPages([turn]);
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
            page === turn && phase === 'loading' && takeDown(() => setPhase('failed'))
          }
          onHttpError={(e) =>
            page === turn && e.nativeEvent.isMainFrame && takeDown(() => setPhase('failed'))
          }
        />
      ))}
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
