// What the TV asks after a sign-in, and what Settings opens again later: a name, then a picture. Port of TvPeople.kt.
import React, {useState} from 'react';
import {ActivityIndicator, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useBack} from '../tv/keys';
import {Button} from '../ui/Button';
import {Focusable} from '../ui/Focusable';
import {SAFE, Tw, useTheme} from '../ui/theme';
import {Field} from './Field';
import {Avatar} from './me';
import {AvatarChoice, NAME_MAX} from './useSession';

type NameProps = {initial: string; done: string; busy: boolean; error?: string; onDone: (name: string) => void; onBack: () => void};

export function NameStep({initial, done, busy, error, onDone, onBack}: NameProps) {
  const s = useTheme();
  const [name, setName] = useState(initial);
  useBack(() => {
    onBack();
    return true;
  }, true);
  const go = () => name.trim() && !busy && onDone(name.trim());
  return (
    <View style={[styles.fill, styles.center, {backgroundColor: s.bg}]}>
      <View style={[styles.card, {backgroundColor: s.glassBg, borderColor: s.glassBorder}]}>
        <Text style={[styles.title, {color: s.title}]}>What should we call you?</Text>
        <Text style={[styles.note, {color: s.muted}]}>This is the name the TVs show. You can change it later in Settings.</Text>
        <Field value={name} onChangeText={setName} placeholder="Your name" autoFocus autoCapitalize="words" maxLength={NAME_MAX} returnKeyType="next" onSubmitEditing={go} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.buttons}>
          <Button label={done} disabled={!name.trim()} busy={busy} onPress={go} />
          <Button label="Back" ghost onPress={onBack} />
        </View>
      </View>
    </View>
  );
}

type AvatarProps = {address: string; avatars: AvatarChoice[]; current?: string; busy: boolean; error?: string; onPick: (id: string) => void; onBack: () => void};

export function AvatarStep({address, avatars, current, busy, error, onPick, onBack}: AvatarProps) {
  const s = useTheme();
  useBack(() => {
    onBack();
    return true;
  }, true);
  const first = avatars.some(a => a.id === current) ? current : avatars[0]?.id;
  return (
    <View style={[styles.fill, {backgroundColor: s.bg}]}>
      <View style={styles.head}>
        <Text style={[styles.title, {color: s.title}]}>Choose your avatar</Text>
        {busy ? <ActivityIndicator color={s.text} /> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      {avatars.length === 0 ? (
        <View style={styles.empty}>
          <Text style={[styles.note, {color: s.muted}]}>The avatars couldn't be loaded from your hub. Try again in a moment.</Text>
          <Button label="Back" preferred onPress={onBack} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.grid}>
          {avatars.map(a => (
            <Focusable key={a.id} label={a.id === current ? `${a.name}, chosen` : a.name} radius={SIZE * 0.22} scale={1.1} preferred={a.id === first} onPress={() => !busy && onPick(a.id)}>
              <Avatar address={address} id={a.id} name={a.name} size={SIZE} />
            </Focusable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

type SetupProps = {address: string; avatars: AvatarChoice[]; name?: string; avatar?: string; busy: boolean; error?: string; onDone: (p: {name: string; avatar: string}) => void; onBack: () => void};

/** Both, one after the other. */
export function ProfileSetup({name: before, avatar, onDone, onBack, ...rest}: SetupProps) {
  const [name, setName] = useState(before ?? '');
  const [step, setStep] = useState<'name' | 'avatar'>('name');
  if (step === 'name')
    return (
      <NameStep
        initial={name}
        done="Next"
        busy={false}
        onBack={onBack}
        onDone={n => {
          setName(n);
          setStep('avatar');
        }}
      />
    );
  return <AvatarStep {...rest} current={avatar} onPick={id => onDone({name, avatar: id})} onBack={() => setStep('name')} />;
}

const SIZE = 84;
const styles = StyleSheet.create({
  fill: {flex: 1, paddingHorizontal: SAFE.h, paddingTop: SAFE.v},
  center: {alignItems: 'center', justifyContent: 'center', paddingBottom: SAFE.v},
  card: {width: 640, maxWidth: '100%', gap: 14, padding: 32, borderRadius: 24, borderWidth: 1},
  title: {fontSize: 32, fontWeight: '600'},
  note: {fontSize: 18},
  error: {color: Tw.rose400, fontSize: 16},
  // One under the other: side by side, Down from the name lands on Back.
  buttons: {alignItems: 'flex-start', gap: 12},
  head: {flexDirection: 'row', alignItems: 'center', gap: 20, paddingBottom: 12, paddingLeft: 6},
  // The rows keep room for the focused picture to grow.
  grid: {flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 6, paddingTop: 8, paddingBottom: SAFE.v + 8},
  empty: {alignItems: 'flex-start', gap: 16, paddingLeft: 6},
});
