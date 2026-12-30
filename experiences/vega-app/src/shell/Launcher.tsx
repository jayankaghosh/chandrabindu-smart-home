// The first screen after sign-in: Home Control, Drive or Game Nights. Back here leaves the app. Port of TvLauncher (TvApp.kt).
import React from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import {Avatar, useMe} from '../session/me';
import {useBack} from '../tv/keys';
import {Focusable} from '../ui/Focusable';
import {Icon, IconName} from '../ui/Icon';
import {SAFE, Tw, useTheme} from '../ui/theme';

export type Side = 'home' | 'drive' | 'games';

/** Drive can be picked only once the hub says it's set up; `enabled` is null while that's being asked. */
export function driveNote(enabled: boolean | null): string {
  if (enabled === null) return 'Checking the drive';
  return enabled ? 'Films and series' : "The drive isn't set up on this hub";
}

type Props = {houseName: string; driveEnabled: boolean | null; lastSide: Side; onPick: (side: Side) => void};

export function Launcher({houseName, driveEnabled, lastSide, onPick}: Props) {
  const s = useTheme();
  const me = useMe();
  useBack(() => false, true);
  return (
    <View style={[styles.screen, {backgroundColor: s.bg}]}>
      <View style={styles.head}>
        <Image source={require('../../assets/image/icon.png')} style={styles.logo} aria-label="Chandrabindu" />
        <Text style={[styles.house, {color: s.title}]} numberOfLines={1}>
          {houseName}
        </Text>
      </View>
      <View style={styles.row}>
        <Choice icon="house" title="Home Control" note="Rooms, favourites, routines and the rest of the house" enabled preferred={lastSide === 'home' || (lastSide === 'drive' && driveEnabled !== true)} onPress={() => onPick('home')} />
        <Choice icon="hard-drive" title="Drive" note={driveNote(driveEnabled)} enabled={driveEnabled === true} preferred={lastSide === 'drive' && driveEnabled === true} onPress={() => onPick('drive')} />
        <Choice icon="dices" title="Game Nights" note="Play together on this TV, with phones in hand" enabled preferred={lastSide === 'games'} onPress={() => onPick('games')} />
      </View>
      <View style={styles.me}>
        <Focusable label={`${me.name}, switch user`} radius={16} onPress={me.switchUser}>
          <View style={styles.person}>
            <Avatar address={me.address} id={me.avatar} name={me.name} size={40} />
            <Text style={[styles.name, {color: s.text}]} numberOfLines={1}>
              {me.name}
            </Text>
            <Text style={[styles.note, {color: s.muted}]}>Switch user</Text>
          </View>
        </Focusable>
      </View>
    </View>
  );
}

type ChoiceProps = {icon: IconName; title: string; note: string; enabled: boolean; preferred: boolean; onPress: () => void};

function Choice({icon, title, note, enabled, preferred, onPress}: ChoiceProps) {
  const s = useTheme();
  const card = (
    <View style={[styles.card, {backgroundColor: s.glassBg, borderColor: s.glassBorder}, !enabled && styles.off]}>
      <Icon name={icon} size={48} color={enabled ? (s.dark ? Tw.white : Tw.brand500) : s.muted} />
      <View style={styles.grow} />
      <Text style={[styles.title, {color: s.title}]}>{title}</Text>
      <Text style={[styles.note, {color: s.muted}]} numberOfLines={2}>
        {note}
      </Text>
    </View>
  );
  // A disabled choice isn't focusable, so the remote can't land on it.
  if (!enabled) return card;
  return (
    <Focusable label={title} radius={24} preferred={preferred} onPress={onPress}>
      {card}
    </Focusable>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SAFE.h, paddingVertical: SAFE.v},
  head: {flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 40},
  logo: {width: 56, height: 56, borderRadius: 14},
  house: {fontSize: 34, fontWeight: '600'},
  row: {flexDirection: 'row', gap: 24},
  card: {width: 272, height: 236, padding: 24, gap: 12, borderRadius: 24, borderWidth: 1},
  off: {opacity: 0.5},
  grow: {flex: 1},
  title: {fontSize: 28, fontWeight: '600'},
  note: {fontSize: 17, lineHeight: 24},
  me: {marginTop: 28},
  person: {flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 8, paddingRight: 18, paddingVertical: 8},
  name: {fontSize: 20, fontWeight: '600', maxWidth: 260},
});
