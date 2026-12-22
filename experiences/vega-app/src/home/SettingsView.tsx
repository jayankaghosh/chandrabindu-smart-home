// This TV's own settings. The TV part of SleekSettings.kt; everything else is set on the phone or the web app.
import React, {useContext, useEffect, useState} from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {get, set} from '../api/storage';
import {Session} from '../api/types';
import {hostOf} from '../session/useSession';
import {Button} from '../ui/Button';
import {SetThemeContext, useTheme} from '../ui/theme';

/** Kept equal to manifest.toml by a test. */
export const VERSION = '1.0.0';

type Props = {session: Session; isAdmin: boolean; onChangeHub: () => void; onSignOut: () => Promise<void>; firstRef: React.Ref<any>};

export function SettingsView({session, isAdmin, onChangeHub, onSignOut, firstRef}: Props) {
  const s = useTheme();
  const setDark = useContext(SetThemeContext);
  const [saver, setSaver] = useState(true);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    get('screensaver-on').then(v => setSaver(v !== 'false'));
  }, []);

  const section = (title: string, head: string | null, note: string | null, action: React.ReactNode) => (
    <View>
      <Text style={[styles.label, {color: s.faint}]}>{title.toUpperCase()}</Text>
      <View style={[styles.card, {backgroundColor: s.glassBg, borderColor: s.glassBorder}]}>
        <View style={styles.text}>
          {head ? <Text style={[styles.head, {color: s.title}]}>{head}</Text> : null}
          {note ? <Text style={[styles.note, {color: s.muted}]}>{note}</Text> : null}
        </View>
        {action}
      </View>
    </View>
  );

  return (
    <ScrollView contentContainerStyle={styles.list}>
      <Text style={[styles.title, {color: s.title}]}>Settings</Text>
      {section('Home hub', hostOf(session.address), 'Only reachable on your home network.', <Button ref={firstRef} label="Change" ghost onPress={onChangeHub} />)}
      {section(
        'Appearance',
        s.dark ? 'Dark' : 'Light',
        null,
        <View style={styles.pair}>
          <Button label="Light" ghost={s.dark} onPress={() => setDark(false)} />
          <Button label="Dark" ghost={!s.dark} onPress={() => setDark(true)} />
        </View>,
      )}
      {section(
        'Screensaver',
        'Screensaver on this TV',
        'A clock and the house photos after a while with no remote presses. Any button wakes it.',
        <Button
          label={saver ? 'On' : 'Off'}
          aria-label={`Screensaver on this TV: ${saver ? 'On' : 'Off'}`}
          ghost={!saver}
          onPress={() => {
            setSaver(!saver);
            set('screensaver-on', String(!saver));
          }}
        />,
      )}
      {section(
        'Account',
        `Signed in as ${session.username}${isAdmin ? ' (admin)' : ''}`,
        null,
        <Button
          label="Sign out"
          ghost
          busy={leaving}
          onPress={() => {
            setLeaving(true);
            onSignOut();
          }}
        />,
      )}
      <Text style={[styles.note, styles.foot, {color: s.muted}]}>Settings for the house, rules, the assistant and voice are on your phone and the web app.</Text>
      <Text style={[styles.version, {color: s.faint}]}>{`Chandrabindu ${VERSION}`}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: {fontSize: 32, fontWeight: '600', marginBottom: 4},
  list: {paddingHorizontal: 10, paddingTop: 6, paddingBottom: 8},
  label: {fontSize: 13, fontWeight: '600', letterSpacing: 0.5, marginTop: 10, marginBottom: 6},
  card: {flexDirection: 'row', alignItems: 'center', gap: 20, borderRadius: 20, borderWidth: 1, paddingHorizontal: 20, paddingVertical: 10},
  text: {flex: 1},
  head: {fontSize: 18, fontWeight: '500'},
  note: {fontSize: 15},
  pair: {flexDirection: 'row', gap: 12},
  foot: {marginTop: 14},
  version: {fontSize: 14, marginTop: 4},
});
