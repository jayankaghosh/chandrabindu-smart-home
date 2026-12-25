// This TV's own settings. The TV part of SleekSettings.kt; everything else is set on the phone or the web app.
import React, {useContext, useEffect, useRef, useState} from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {request} from '../api/hub';
import {get, set} from '../api/storage';
import {Session} from '../api/types';
import {Avatar, useMe} from '../session/me';
import {hostOf} from '../session/useSession';
import {Button} from '../ui/Button';
import {IDLE_CHOICES, PHOTO_CHOICES, setSaverTime, timeLabel, useSaverTimes} from './saverTimes';
import type {Room} from '../shared';
import {pickableRooms} from './lights';
import {setTimeFormat, TimeFormat, useTimeFormat} from './timeFormat';
import {useTvRoom} from './tvRoom';
import {useToast} from '../ui/Toast';
import {SetThemeContext, useTheme} from '../ui/theme';

/** Kept equal to manifest.toml by a test. */
export const VERSION = '1.0.0';

type Props = {session: Session; rooms: Room[]; isAdmin: boolean; onChangeHub: () => void; onSignOut: () => Promise<void>; onEdit: (what: 'name' | 'avatar', opener: any) => void; firstRef: React.Ref<any>};

export function SettingsView({session, rooms, isAdmin, onChangeHub, onSignOut, onEdit, firstRef}: Props) {
  const s = useTheme();
  const me = useMe();
  const nameButton = useRef<any>(null);
  const pictureButton = useRef<any>(null);
  const setDark = useContext(SetThemeContext);
  const [saver, setSaver] = useState(true);
  const times = useSaverTimes();
  const format = useTimeFormat();
  const toast = useToast();
  const pickFormat = async (f: TimeFormat) => {
    setTimeFormat(f);
    try {
      await request(session.address, '/api/profile', {method: 'PUT', token: session.token, body: {timeFormat: f}});
    } catch {
      setTimeFormat(format);
      toast("That couldn't be saved. Try again.");
    }
  };
  const [room, setRoom] = useTvRoom(session.hubId);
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

  const saverTime = (key: 'idle' | 'photo', head: string, choices: number[]) => (
    <View style={[styles.card, styles.more, {backgroundColor: s.glassBg, borderColor: s.glassBorder}]}>
      <View>
        <Text style={[styles.head, {color: s.title}]}>{head}</Text>
        {times[key] === null ? <Text style={[styles.note, {color: s.muted}]}>Follows the house until you pick one.</Text> : null}
      </View>
      <View style={styles.pair}>
        {choices.map(sec => (
          <Button key={sec} label={timeLabel(sec)} aria-label={`${head} ${timeLabel(sec)}`} ghost={times[key] !== sec} onPress={() => setSaverTime(key, sec)} />
        ))}
      </View>
    </View>
  );

  return (
    <ScrollView contentContainerStyle={styles.list}>
      <Text style={[styles.title, {color: s.title}]}>Settings</Text>
      <Text style={[styles.label, {color: s.faint}]}>YOU</Text>
      <View style={[styles.card, styles.more, {backgroundColor: s.glassBg, borderColor: s.glassBorder}]}>
        <View style={styles.me}>
          <Avatar address={me.address} id={me.avatar} name={me.name} size={56} />
          <View>
            <Text style={[styles.head, {color: s.title}]}>{me.name}</Text>
            {isAdmin ? <Text style={[styles.note, {color: s.muted}]}>Admin</Text> : null}
          </View>
        </View>
        <View style={styles.rooms}>
          <Button ref={firstRef} label="Switch user" onPress={me.switchUser} />
          <Button ref={nameButton} label="Change name" ghost onPress={() => onEdit('name', nameButton.current)} />
          <Button ref={pictureButton} label="Change avatar" ghost onPress={() => onEdit('avatar', pictureButton.current)} />
          <Button
            label="Sign out"
            ghost
            busy={leaving}
            onPress={() => {
              setLeaving(true);
              onSignOut();
            }}
          />
        </View>
        <Text style={[styles.note, {color: s.muted}]}>Signing out takes only you off this TV.</Text>
      </View>
      {section('Home hub', hostOf(session.address), 'Only reachable on your home network.', <Button label="Change" ghost onPress={onChangeHub} />)}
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
        'Time format',
        format === '24' ? '24-hour, like 18:30' : '12-hour, like 6:30 PM',
        'For you, on every TV and on the web.',
        <View style={styles.pair}>
          <Button label="12-hour" ghost={format !== '12'} onPress={() => pickFormat('12')} />
          <Button label="24-hour" ghost={format !== '24'} onPress={() => pickFormat('24')} />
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
      {saver && saverTime('idle', 'Starts after', IDLE_CHOICES)}
      {saver && saverTime('photo', 'Photo changes every', PHOTO_CHOICES)}
      <Text style={[styles.label, {color: s.faint}]}>THIS TV'S ROOM</Text>
      <View style={[styles.card, styles.more, {backgroundColor: s.glassBg, borderColor: s.glassBorder}]}>
        <Text style={[styles.note, {color: s.muted}]}>Its lights and fans are in the player's Lights, so you can switch them without leaving a film.</Text>
        <View style={styles.rooms}>
          {pickableRooms(rooms).map(r => (
            <Button key={r.id} label={r.name} aria-label={`This TV's room: ${r.name}${r.id === room ? ', chosen' : ''}`} ghost={r.id !== room} onPress={() => setRoom(r.id)} />
          ))}
        </View>
      </View>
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
  more: {marginTop: 8, flexDirection: 'column', alignItems: 'flex-start', gap: 8},
  text: {flex: 1},
  head: {fontSize: 18, fontWeight: '500'},
  note: {fontSize: 15},
  pair: {flexDirection: 'row', gap: 8},
  me: {flexDirection: 'row', alignItems: 'center', gap: 16},
  rooms: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  foot: {marginTop: 14},
  version: {fontSize: 14, marginTop: 4},
});
