// The second sign-in step: an authenticator code or a backup code. Port of SleekTwoFactor.kt (verify step).
import React, {useState} from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {Button} from '../ui/Button';
import {SAFE, Tw, useTheme} from '../ui/theme';
import {useBack} from '../tv/keys';
import {Field} from './Field';

type Props = {error?: string; busy: boolean; onVerify: (code: string) => void; onBack: () => void};

export function TwoFactorScreen({error, busy, onVerify, onBack}: Props) {
  const s = useTheme();
  const [code, setCode] = useState('');
  useBack(() => {
    onBack();
    return true;
  }, true);
  const go = () => code.trim() && !busy && onVerify(code.trim());
  return (
    <View style={styles.screen}>
      <View style={[styles.card, {backgroundColor: s.glassBg, borderColor: s.glassBorder}]}>
        <Text style={[styles.title, {color: s.title}]}>One more step</Text>
        <Text style={[styles.note, {color: s.muted}]}>Type the 6-digit code from your authenticator app. Lost your phone? Use a backup code.</Text>
        <Field value={code} onChangeText={setCode} placeholder="123456 or backup code" autoFocus returnKeyType="go" onSubmitEditing={go} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.buttons}>
          <Button label="Verify" onPress={go} />
          {busy ? <ActivityIndicator color={s.text} /> : null}
        </View>
        <View style={styles.buttons}>
          <Button label="Back" ghost onPress={onBack} />
        </View>
      </View>
    </View>
  );
}

/** A hub asking for first-time authenticator setup: that happens on a phone or the web app, not here. */
export function TwoFactorSetupNote({onBack}: {onBack: () => void}) {
  const s = useTheme();
  useBack(() => {
    onBack();
    return true;
  }, true);
  return (
    <View style={styles.screen}>
      <View style={[styles.card, {backgroundColor: s.glassBg, borderColor: s.glassBorder}]}>
        <Text style={[styles.note, {color: s.text}]}>Finish setting up two-factor sign-in on your phone or the web app, then sign in here again.</Text>
        <View style={styles.buttons}>
          <Button label="Back" onPress={onBack} preferred />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SAFE.h, paddingVertical: SAFE.v},
  card: {width: 640, maxWidth: '100%', gap: 14, padding: 32, borderRadius: 24, borderWidth: 1},
  title: {fontSize: 32, fontWeight: '600'},
  note: {fontSize: 18},
  error: {color: Tw.rose400, fontSize: 16},
  buttons: {flexDirection: 'row', alignItems: 'center', gap: 12},
});
