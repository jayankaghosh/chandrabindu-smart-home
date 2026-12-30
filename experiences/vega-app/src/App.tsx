// The app shell: the session's phase picks the screen; once signed in, the launcher and its two sides.
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {request} from './api/hub';
import {get, set} from './api/storage';
import {Session} from './api/types';
import {DriveScreen} from './drive/DriveScreen';
import {GamesScreen} from './games/GamesScreen';
import {HomeControl} from './home/HomeControl';
import {HouseOverlays} from './home/Overlays';
import {Screensaver} from './home/Screensaver';
import {HouseContext} from './home/lights';
import {useHouse} from './home/useHouse';
import {AddressScreen} from './session/AddressScreen';
import {MeContext, useDescribeTv} from './session/me';
import {ProfileSetup} from './session/ProfileScreen';
import {SignInScreen} from './session/SignInScreen';
import {hostOf, nameOf, useSession} from './session/useSession';
import {WhoScreen} from './session/WhoScreen';
import {Launcher, Side} from './shell/Launcher';
import {useBack, useRemoteRoot} from './tv/keys';
import {Button} from './ui/Button';
import {dark, light, SAFE, SetThemeContext, ThemeContext, useTheme} from './ui/theme';
import {ToastProvider} from './ui/Toast';

export function App() {
  useRemoteRoot();
  const [theme, setTheme] = useState(dark);
  useEffect(() => {
    get('theme').then(t => t === 'light' && setTheme(light));
  }, []);
  const setDark = useCallback((isDark: boolean) => {
    setTheme(isDark ? dark : light);
    set('theme', isDark ? 'dark' : 'light');
  }, []);
  return (
    <View style={styles.root}>
      <ThemeContext.Provider value={theme}>
        <SetThemeContext.Provider value={setDark}>
          <ToastProvider>
            <Shell />
          </ToastProvider>
        </SetThemeContext.Provider>
      </ThemeContext.Provider>
    </View>
  );
}

function Shell() {
  const s = useTheme();
  const hub = useSession();
  const [busy, setBusy] = useState(false);
  const run = (f: () => Promise<unknown>) => {
    setBusy(true);
    return f().finally(() => setBusy(false));
  };
  const {phase, address, error} = hub;
  const back = () => run(() => hub.connect(address));
  let screen: React.ReactNode;
  switch (phase) {
    case 'ready':
      return <SignedIn hub={hub} />;
    case 'checking':
      screen = (
        <View style={[styles.fill, styles.center]}>
          <ActivityIndicator size="large" color={s.text} />
        </View>
      );
      break;
    case 'address':
    case 'unreachable':
    case 'notHub': {
      const away =
        phase === 'notHub'
          ? `Something else answered at ${hostOf(address)}. Has your hub moved, or do you have another address?`
          : `Can't reach your home at ${hostOf(address)}. Has it moved, or do you have another address?`;
      screen = (
        <AddressScreen
          key={phase}
          initial={address}
          history={hub.servers}
          error={error ?? (phase === 'address' ? undefined : away)}
          onConnect={a => run(() => hub.connect(a))}
          onCancel={phase === 'address' && hub.hubId ? back : undefined}
        />
      );
      break;
    }
    case 'notOnboarded':
      screen = <Note text="Finish setting up your hub on the web app first." onRetry={back} onChangeHub={hub.changeHub} />;
      break;
    case 'who':
      screen = (
        <WhoScreen
          people={hub.people}
          address={address}
          host={hostOf(address)}
          busy={busy}
          error={error}
          onPick={u => run(() => hub.pick(u))}
          onAdd={hub.addUser}
          onChangeHub={hub.changeHub}
        />
      );
      break;
    case 'profile':
      screen = (
        <ProfileSetup
          address={address}
          avatars={hub.avatars}
          name={hub.session?.name}
          avatar={hub.session?.avatar}
          busy={busy}
          error={error}
          onDone={p => run(() => hub.saveProfile(p))}
          onBack={hub.switchUser}
        />
      );
      break;
    case 'signIn':
      screen = (
        <SignInScreen
          address={address}
          busy={busy}
          error={error}
          onCode={c => run(() => hub.signInWithCode(c))}
          onCancel={hub.people.length ? hub.cancelSignIn : undefined}
          onChangeHub={hub.changeHub}
        />
      );
      break;
  }
  return <View style={[styles.fill, {backgroundColor: s.bg}]}>{screen}</View>;
}

function Note({text, onRetry, onChangeHub}: {text: string; onRetry: () => void; onChangeHub: () => void}) {
  const s = useTheme();
  useBack(() => false, true);
  return (
    <View style={styles.note}>
      <Text style={[styles.noteText, {color: s.text}]}>{text}</Text>
      <View style={styles.buttons}>
        <Button label="Try again" onPress={onRetry} preferred />
        <Button label="Change hub" ghost onPress={onChangeHub} />
      </View>
    </View>
  );
}

type Hub = ReturnType<typeof useSession>;

/** Signed in: the launcher, Home Control, Drive or Game Nights. The side last left is remembered for this run only. */
function SignedIn({hub}: {hub: Hub}) {
  const {address, hubId, lanBase, refreshLan} = hub;
  const {token, username, role, avatar} = hub.session!;
  const name = nameOf(hub.session!);
  const [side, setSide] = useState<Side | null>(null);
  const [lastSide, setLastSide] = useState<Side>('home');
  const [driveEnabled, setDriveEnabled] = useState<boolean | null>(null);

  // Asked on every launch and token change. A 401 here ends the session through the hub client.
  useEffect(() => {
    let live = true;
    setDriveEnabled(null);
    request<{enabled?: boolean}>(address, '/api/drive/status', {token}).then(
      r => live && setDriveEnabled(r.enabled === true),
      () => live && setDriveEnabled(false),
    );
    return () => {
      live = false;
    };
  }, [address, token]);

  const session: Session = useMemo(
    () => ({address, lanBase, token, hubId: hubId!, username, role}),
    [address, lanBase, token, hubId, username, role],
  );
  const house = useHouse(session);
  useDescribeTv(session, house.rooms);
  const {avatars, error, switchUser, saveProfile: save, clearError} = hub;
  const go = (to: Side | null) => {
    if (side) setLastSide(side);
    if (to === 'drive') refreshLan();
    setSide(to);
  };

  let screen: React.ReactNode;
  if (side === 'drive')
    screen = (
      <HouseContext.Provider value={house}>
        <DriveScreen session={session} refreshLan={refreshLan} onHome={() => go('home')} onExit={() => go(null)} />
      </HouseContext.Provider>
    );
  else if (side === 'games') screen = <GamesScreen address={address} token={token} onExit={() => go(null)} />;
  else if (side === 'home')
    screen = (
      <HomeControl
        house={house}
        session={session}
        driveEnabled={driveEnabled}
        onDrive={() => go('drive')}
        onExit={() => go(null)}
        onChangeHub={hub.changeHub}
        onSignOut={hub.signOut}
      />
    );
  else screen = <Launcher houseName={house.houseName} driveEnabled={driveEnabled} lastSide={lastSide} onPick={go} />;
  return (
    <MeContext.Provider value={{name, avatar, address, avatars, error, switchUser, save, clearError}}>
      <HouseOverlays house={house} busy={side === 'drive' || side === 'games'}>
        {screen}
      </HouseOverlays>
      <Screensaver house={house} session={session} />
    </MeContext.Provider>
  );
}

// Transparent: the screens paint their own background, so a playing video's plane shows through.
const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: 'transparent'},
  fill: {flex: 1},
  center: {alignItems: 'center', justifyContent: 'center'},
  note: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24, paddingHorizontal: SAFE.h, paddingVertical: SAFE.v},
  noteText: {fontSize: 22, textAlign: 'center'},
  buttons: {flexDirection: 'row', gap: 12},
});
