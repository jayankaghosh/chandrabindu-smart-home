// Sign in: a pairing code first, username and password as the fallback. Port of TvSignIn.kt.
import React, {useRef, useState} from 'react';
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
  onPassword: (username: string, password: string) => void;
  onChangeHub: () => void;
};

const STEPS = [
  'On your phone or the web app, open Settings, then Link a device.',
  'Choose Generate pairing code.',
  'Enter the 6 digits here. The code works once, for 5 minutes.',
];

export function SignInScreen({host, busy, error, onCode, onPassword, onChangeHub}: Props) {
  const s = useTheme();
  const [withPassword, setWithPassword] = useState(false);
  const [code, setCode] = useState('');
  const [typing, setTyping] = useState(false);
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const passField = useRef<any>(null);
  // The password never waits on screen for the next visit to this form.
  const toCode = () => {
    setPass('');
    setWithPassword(false);
  };
  // Back on the password form returns to the code form; on the code form it exits.
  useBack(() => {
    if (!withPassword) return false;
    toCode();
    return true;
  }, true);
  // Digit keys on the remote fill the code unless the field itself has the keyboard.
  useRemote(e => {
    const d = digitOf(e.type);
    if (d && e.action === 0 && !typing) setCode(c => cleanCode(c + d));
  }, !withPassword);
  const submitCode = () => codeReady(code) && !busy && onCode(code);
  const submitPassword = () => user.trim() && pass && !busy && onPassword(user.trim(), pass);
  const spin = busy ? <ActivityIndicator color={s.primaryFg} /> : null;

  return (
    <View style={styles.screen}>
      <View style={[styles.card, withPassword && styles.cardNarrow, {backgroundColor: s.glassBg, borderColor: s.glassBorder}]}>
        {withPassword ? (
          <View style={styles.form}>
            <Text style={[styles.title, {color: s.title}]}>Sign in to Chandrabindu</Text>
            <Text style={[styles.note, {color: s.muted}]}>Use the same account as the web app.</Text>
            <Field value={user} onChangeText={setUser} placeholder="Username" autoFocus returnKeyType="next" onSubmitEditing={() => passField.current?.focus()} />
            <Field ref={passField} value={pass} onChangeText={setPass} placeholder="Password" secureTextEntry returnKeyType="go" onSubmitEditing={submitPassword} />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.buttons}>
              <Button label="Sign in" onPress={submitPassword} />
              {spin}
            </View>
            <Button label="Use a pairing code" ghost onPress={toCode} />
            <Button label={`Change hub (${host})`} ghost onPress={onChangeHub} />
          </View>
        ) : (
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
              <Button label="Use username and password" ghost onPress={() => setWithPassword(true)} />
              <Button label={`Change hub (${host})`} ghost onPress={onChangeHub} />
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SAFE.h, paddingVertical: SAFE.v},
  card: {width: 860, maxWidth: '100%', padding: 40, borderRadius: 24, borderWidth: 1},
  cardNarrow: {width: 520},
  two: {flexDirection: 'row', gap: 32},
  left: {flex: 1, gap: 14},
  right: {width: 320, gap: 12},
  form: {gap: 12},
  title: {fontSize: 30, fontWeight: '600'},
  note: {fontSize: 18},
  step: {fontSize: 18},
  code: {fontSize: 32, textAlign: 'center', letterSpacing: 6},
  error: {color: Tw.rose400, fontSize: 16},
  buttons: {flexDirection: 'row', alignItems: 'center', gap: 12},
});
