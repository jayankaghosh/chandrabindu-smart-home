// The hub address: where to find the house. Port of SleekServerScreen (SleekLaunch.kt).
import React, {useState} from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {Button} from '../ui/Button';
import {Focusable} from '../ui/Focusable';
import {SAFE, Tw, useTheme} from '../ui/theme';
import {useBack} from '../tv/keys';
import {Field} from './Field';

type Props = {
  initial: string;
  history: string[];
  error?: string;
  onConnect: (address: string) => void;
  onCancel?: () => void;
};

export function AddressScreen({initial, history, error, onConnect, onCancel}: Props) {
  const s = useTheme();
  const [text, setText] = useState(initial);
  const go = () => text.trim() && onConnect(text.trim());
  useBack(() => {
    onCancel?.();
    return !!onCancel;
  }, true);
  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <View style={[styles.card, {backgroundColor: s.glassBg, borderColor: s.glassBorder}]}>
        <Text style={[styles.title, {color: s.title}]}>Your home hub</Text>
        <Text style={[styles.note, {color: s.muted}]}>Its address on your home Wi-Fi: an IP, a name, or a full https:// link.</Text>
        <Field value={text} onChangeText={setText} autoFocus keyboardType="url" returnKeyType="go" onSubmitEditing={go} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.buttons}>
          <Button label="Connect" onPress={go} />
        </View>
        {onCancel ? (
          <View style={styles.buttons}>
            <Button label="Cancel" ghost onPress={onCancel} />
          </View>
        ) : null}
        {history.length > 0 && (
          <>
            <Text style={[styles.label, {color: s.faint}]}>ADDRESSES YOU'VE USED</Text>
            {history.map(a => (
              <Focusable key={a} label={a} radius={12} scale={1} onPress={() => onConnect(a)}>
                <View style={[styles.row, {borderColor: s.glassBorder}]}>
                  <Text style={[styles.rowText, {color: s.text}]}>{a}</Text>
                </View>
              </Focusable>
            ))}
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SAFE.h, paddingVertical: SAFE.v},
  card: {width: 640, maxWidth: '100%', gap: 14, padding: 32, borderRadius: 24, borderWidth: 1},
  title: {fontSize: 32, fontWeight: '600'},
  note: {fontSize: 18},
  error: {color: Tw.rose400, fontSize: 16},
  buttons: {flexDirection: 'row', gap: 12},
  label: {fontSize: 14, fontWeight: '600', letterSpacing: 1, marginTop: 8},
  row: {borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10},
  rowText: {fontSize: 18},
});
