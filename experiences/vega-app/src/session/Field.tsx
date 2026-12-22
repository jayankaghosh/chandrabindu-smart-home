// A text field with the remote's focus ring. Typing in it counts as use: the keyboard may keep its keys to itself.
import React, {useState} from 'react';
import {StyleSheet, TextInput, TextInputProps} from 'react-native';
import {touchIdle} from '../tv/keys';
import {useFocusStop} from '../ui/Focusable';
import {FOCUS_RING, useTheme} from '../ui/theme';

export function Field({ref, onFocus, onBlur, onChangeText, style, ...rest}: TextInputProps & {ref?: React.Ref<TextInput>}) {
  const s = useTheme();
  const [focused, setFocused] = useState(false);
  const stop = useFocusStop(ref);
  return (
    <TextInput
      ref={stop.setNode}
      placeholderTextColor={s.muted}
      autoCapitalize="none"
      autoCorrect={false}
      {...rest}
      onChangeText={t => {
        touchIdle();
        onChangeText?.(t);
      }}
      onFocus={e => {
        stop.focused(e);
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={e => {
        setFocused(false);
        onBlur?.(e);
      }}
      style={[styles.field, {color: s.text, backgroundColor: s.glassBg, borderColor: focused ? FOCUS_RING : s.glassBorder}, style]}
    />
  );
}

const styles = StyleSheet.create({
  field: {borderWidth: 2, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10, fontSize: 20},
});
