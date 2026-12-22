// A short message at the bottom of the screen for 3.5 s, as the Android app's SleekToast.
import React, {createContext, useCallback, useContext, useEffect, useRef, useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';

const ToastContext = createContext<(message: string) => void>(() => {});

/** `show(message)`: replaces any toast already showing. */
export const useToast = () => useContext(ToastContext);

export function ToastProvider({children}: {children: React.ReactNode}) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((m: string) => {
    if (timer.current) clearTimeout(timer.current);
    setMessage(m);
    timer.current = setTimeout(() => setMessage(null), 3500);
  }, []);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      <View style={styles.fill}>
        {children}
        {message ? (
          <View pointerEvents="none" style={styles.wrap}>
            <Text style={styles.toast}>{message}</Text>
          </View>
        ) : null}
      </View>
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  fill: {flex: 1},
  wrap: {position: 'absolute', left: 24, right: 24, bottom: 100, alignItems: 'center'},
  toast: {
    color: '#FFFFFF',
    fontSize: 16,
    textAlign: 'center',
    backgroundColor: 'rgba(15,23,42,0.9)',
    borderRadius: 16,
    overflow: 'hidden',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
});
