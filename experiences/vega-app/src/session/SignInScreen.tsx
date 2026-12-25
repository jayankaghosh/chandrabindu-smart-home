// Sign in with a pairing code, the only way in on a TV. Port of TvSignIn.kt.
import React, {useState} from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {Button} from '../ui/Button';
import {SAFE, Tw, useTheme} from '../ui/theme';
import {useBack, useRemote} from '../tv/keys';
import {Field} from './Field';
import {cleanCode, codeReady, digitOf} from './pairing';

type Props = {
  host: string;
  busy: boolean;
  error?: string;
  onCode: (code: string) => void;
  /** Back to the people already here. Without it Back leaves the app. */
  onCancel?: () => void;
  onChangeHub: () => void;
};

const STEPS = [
  'On your phone or the web app, open Settings, then Link a device.',
  'Choose Generate pairing code.',
  'Enter the 6 digits here. The code works once, for 5 minutes.',
];

export function SignInScreen({host, busy, error, onCode, onCancel, onChangeHub}: Props) {
  const s = useTheme();
  const [code, setCode] = useState('');
  const [typing, setTyping] = useState(false);
  useBack(() => {
    onCancel?.();
    return !!onCancel;
  }, true);
  // Digit keys on the remote fill the code unless the field itself has the keyboard.
  useRemote(e => {
    const d = digitOf(e.type);
    if (d && e.action === 0 && !typing) setCode(c => cleanCode(c + d));
  }, true);
  const submitCode = () => codeReady(code) && !busy && onCode(code);
  const spin = busy ? <ActivityIndicator color={s.primaryFg} /> : null;

  return (
    <View style={styles.screen}>
      <View style={[styles.card, {backgroundColor: s.glassBg, borderColor: s.glassBorder}]}>
        <View style={styles.two}>
          <View style={styles.left}>
            <Text style={[styles.title, {color: s.title}]}>Sign in with a code</Text>
            {STEPS.map((t, i) => (
              <Text key={t} style={[styles.step, {color: s.text}]}>{`${i + 1}. ${t}`}</Text>
            ))}
          </View>
          <View style={styles.right}>
            <Field
              value={code}
              onChangeText={t => setCode(cleanCode(t))}
              placeholder="6-digit code"
              autoFocus
              keyboardType="number-pad"
              secureTextEntry
              returnKeyType="go"
              onSubmitEditing={submitCode}
              onFocus={() => setTyping(true)}
              onBlur={() => setTyping(false)}
              style={styles.code}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.buttons}>
              <Button label="Sign in" onPress={submitCode} />
              {spin}
            </View>
            {onCancel ? <Button label="Back" ghost onPress={onCancel} /> : null}
            <Button label={`Change hub (${host})`} ghost onPress={onChangeHub} />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SAFE.h, paddingVertical: SAFE.v},
  card: {width: 860, maxWidth: '100%', padding: 40, borderRadius: 24, borderWidth: 1},
  two: {flexDirection: 'row', gap: 32},
  left: {flex: 1, gap: 14},
  right: {width: 320, gap: 12},
  title: {fontSize: 30, fontWeight: '600'},
  step: {fontSize: 18},
  code: {fontSize: 32, textAlign: 'center', letterSpacing: 6},
  error: {color: Tw.rose400, fontSize: 16},
  buttons: {flexDirection: 'row', alignItems: 'center', gap: 12},
});
