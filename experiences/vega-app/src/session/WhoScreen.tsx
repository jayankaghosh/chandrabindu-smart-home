// "Who's watching?": everyone signed in on this TV, and a way to add someone. Port of TvWho (TvPeople.kt).
import React from 'react';
import {ActivityIndicator, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useBack} from '../tv/keys';
import {Button} from '../ui/Button';
import {Focusable} from '../ui/Focusable';
import {SAFE, Tw, useTheme} from '../ui/theme';
import {Avatar} from './me';
import {nameOf, Person} from './useSession';

type Props = {
  people: Person[];
  address: string;
  host: string;
  busy: boolean;
  error?: string;
  onPick: (username: string) => void;
  onAdd: () => void;
  onChangeHub: () => void;
};

const SIZE = 136;

export function WhoScreen({people, address, host, busy, error, onPick, onAdd, onChangeHub}: Props) {
  const s = useTheme();
  useBack(() => false, true);
  const last = people.reduce((a, b) => ((b.usedAt ?? 0) > (a.usedAt ?? 0) ? b : a), people[0]);
  const tile = (key: string, label: string, picture: React.ReactNode, preferred: boolean, onPress: () => void) => (
    <View key={key} style={styles.person}>
      <Focusable label={label} radius={SIZE * 0.22} scale={1.08} preferred={preferred} onPress={() => !busy && onPress()}>
        {picture}
      </Focusable>
      <Text style={[styles.name, {color: s.text}]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={[styles.title, {color: s.title}]}>Who's watching?</Text>
      <View style={styles.people}>
        {people.map(p => {
          const name = nameOf(p);
          return tile(p.username, name, <Avatar address={address} id={p.avatar} name={name} size={SIZE} />, p === last, () => onPick(p.username));
        })}
        {tile(
          '+',
          'Add user',
          <View style={[styles.add, {borderColor: s.glassBorder, backgroundColor: s.glassBg}]}>
            <Text aria-hidden style={[styles.plus, {color: s.muted}]}>
              +
            </Text>
          </View>,
          false,
          onAdd,
        )}
      </View>
      <View style={styles.line}>
        {busy ? <ActivityIndicator color={s.text} /> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <Button label={`Change hub (${host})`} ghost onPress={onChangeHub} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 28, paddingHorizontal: SAFE.h, paddingVertical: SAFE.v},
  title: {fontSize: 38, fontWeight: '600'},
  people: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 28},
  person: {width: SIZE, alignItems: 'center', gap: 12},
  name: {fontSize: 20, fontWeight: '500', textAlign: 'center'},
  add: {width: SIZE, height: SIZE, borderRadius: SIZE * 0.22, borderWidth: 2, alignItems: 'center', justifyContent: 'center'},
  plus: {fontSize: 56, fontWeight: '300', lineHeight: 64},
  line: {minHeight: 24, flexDirection: 'row', gap: 12, alignItems: 'center'},
  error: {color: Tw.rose400, fontSize: 17, textAlign: 'center'},
});
