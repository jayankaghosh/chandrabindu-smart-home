// A remote focus stop: the sky ring and a 1.05 scale while focused.
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle} from 'react-native';
import {useSelectHold, wakeGate} from '../tv/keys';
import {FOCUS_RING} from './theme';

/**
 * The last one that took the focus, or null once it has gone, so the screensaver can give it back.
 * (FocusManager.getFocused answers nothing here.)
 */
export const lastFocused: {current: any} = {current: null};

type Stop = {node: any; /** What its last focus event named. */ target?: any; preferred?: boolean};
/** Everything on screen that can take the focus, oldest first. */
const stops = new Set<Stop>();

/** The newest screen's or sheet's own first choice, else the first control there is. */
export function firstStop(): any {
  const all = [...stops];
  return (all.reverse().find(s => s.preferred) ?? all[all.length - 1])?.node;
}

/** The same, leaving out a menu beside the page: where Right goes back to from it. */
export const lastInPage: {current: any} = {current: null};

/** `up` while the screensaver holds the focus. What's behind it then names who gets the focus on waking. */
export const cover: {up: boolean; heir: (() => void) | null} = {up: false, heir: null};

/** Counts a view among the focus stops. Give it the returned ref, and its focus events to `focused`. */
export function useFocusStop(ref: React.Ref<any> | undefined, preferred?: boolean, aside?: boolean) {
  const stop = useRef<Stop>({node: null}).current;
  stop.preferred = preferred;
  useEffect(() => {
    stops.add(stop);
    return () => {
      stops.delete(stop);
      if (lastFocused.current === stop.target) lastFocused.current = null;
      if (lastInPage.current === stop.target) lastInPage.current = null;
    };
  }, [stop]);
  const setNode = useCallback(
    (n: any) => {
      if (typeof ref === 'function') ref(n);
      else if (ref) ref.current = n;
      if (n) stop.node = n;
    },
    [ref, stop],
  );
  return {
    setNode,
    focused: (e: {currentTarget: any}) => {
      lastFocused.current = stop.target = e.currentTarget;
      if (!aside) lastInPage.current = e.currentTarget;
    },
  };
}

type Props = {
  ref?: React.Ref<any>;
  label?: string;
  onPress?: () => void;
  /** Holding Select, or the Menu key. A press then counts on its release. */
  onHold?: (opener: 'hold' | 'menu') => void;
  onFocus?: () => void;
  onBlur?: () => void;
  preferred?: boolean;
  disabled?: boolean;
  /** In a menu beside the page. */
  aside?: boolean;
  radius?: number;
  scale?: number;
  style?: StyleProp<ViewStyle>;
  /** A node handle; its own handle keeps focus here while a key steps a value. */
  nextFocusLeft?: number;
  nextFocusRight?: number;
  children: React.ReactNode | ((focused: boolean) => React.ReactNode);
};

export function Focusable({ref, label, onPress, onHold, onFocus, onBlur, preferred, disabled, aside, radius = 14, scale = 1.05, style, nextFocusLeft, nextFocusRight, children}: Props) {
  const [focused, setFocused] = useState(false);
  const stop = useFocusStop(ref, preferred, aside);
  useSelectHold(focused, onPress, onHold);
  return (
    <TouchableOpacity
      ref={stop.setNode}
      activeOpacity={1}
      role="button"
      aria-label={label}
      hasTVPreferredFocus={preferred}
      disabled={disabled}
      nextFocusLeft={nextFocusLeft}
      nextFocusRight={nextFocusRight}
      onPress={onHold ? () => {} : onPress && (() => wakeGate.blocks(Date.now()) || onPress())}
      onFocus={e => {
        stop.focused(e);
        setFocused(true);
        onFocus?.();
      }}
      onBlur={() => {
        setFocused(false);
        onBlur?.();
      }}
      style={[{borderRadius: radius}, style, focused && {transform: [{scale}]}]}>
      {typeof children === 'function' ? children(focused) : children}
      {focused && <View pointerEvents="none" style={[styles.ring, {borderRadius: radius + 3}]} />}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  ring: {position: 'absolute', top: -3, left: -3, right: -3, bottom: -3, borderWidth: 3, borderColor: FOCUS_RING},
});
