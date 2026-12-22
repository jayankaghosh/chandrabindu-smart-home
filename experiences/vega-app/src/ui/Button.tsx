// Sleek buttons: primary (white in dark, indigo in light) and ghost (glass).
import React from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {Focusable} from './Focusable';
import {Icon, IconName} from './Icon';
import {useTheme} from './theme';

type Props = {
  ref?: React.Ref<any>;
  label: string;
  /** What a screen reader says when the label alone isn't enough. */
  'aria-label'?: string;
  onPress: () => void;
  icon?: IconName;
  ghost?: boolean;
  preferred?: boolean;
  disabled?: boolean;
  /** Shows a spinner in place of the icon and ignores presses. */
  busy?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
};

export function Button({ref, label, 'aria-label': aria = label, onPress, icon, ghost, preferred, disabled, busy, onFocus, onBlur}: Props) {
  const idle = !disabled && !busy;
  const s = useTheme();
  const fg = ghost ? s.ghostFg : s.primaryFg;
  return (
    // Disabled still takes focus, so the remote doesn't jump away while a button is busy.
    <Focusable ref={ref} label={aria} onPress={() => idle && onPress()} onFocus={onFocus} onBlur={onBlur} preferred={preferred} radius={12} style={!idle && styles.off}>
      <View style={[styles.btn, ghost ? [styles.ghost, {backgroundColor: s.glassBg, borderColor: s.glassBorder}] : {backgroundColor: s.primaryBg}]}>
        {busy ? <ActivityIndicator size="small" color={fg} /> : icon && <Icon name={icon} size={20} color={fg} />}
        <Text style={[styles.text, {color: fg}]}>{label}</Text>
      </View>
    </Focusable>
  );
}

const styles = StyleSheet.create({
  btn: {flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10},
  ghost: {borderWidth: 1},
  off: {opacity: 0.5},
  text: {fontSize: 18, fontWeight: '500'},
});
