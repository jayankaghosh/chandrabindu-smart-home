// A centred card over whatever is behind it (the video plane included): title, optional message, buttons.
import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {dark, ThemeContext, Tw} from './theme';

type Props = {title: string; message?: string; children?: React.ReactNode};

export const Modal = ({title, message, children}: Props) => (
  <View style={styles.scrim} pointerEvents="box-none">
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {/* The card is dark in both themes, so its buttons are too. */}
      {children ? (
        <ThemeContext.Provider value={dark}>
          <View style={styles.buttons}>{children}</View>
        </ThemeContext.Provider>
      ) : null}
    </View>
  </View>
);

const styles = StyleSheet.create({
  scrim: {...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center'},
  card: {maxWidth: 560, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.8)', padding: 32, alignItems: 'center', gap: 20},
  title: {color: Tw.white, fontSize: 22, fontWeight: '600', textAlign: 'center'},
  message: {color: Tw.slate300, fontSize: 17, textAlign: 'center', lineHeight: 24},
  buttons: {flexDirection: 'row', gap: 16},
});
