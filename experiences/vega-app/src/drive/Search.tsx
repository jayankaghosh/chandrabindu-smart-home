// Search: a keyboard on the left, what it finds so far on the right. All of it is looked up on the TV; "Search with AI" asks
// the hub, which keeps what it finds, so the TV then finds it too. Port of TvSearch in TvLibrary.kt.
import React, {useMemo, useRef, useState} from 'react';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {errorText} from '../api/hub';
import {Focusable, lastFocused} from '../ui/Focusable';
import {Icon} from '../ui/Icon';
import {Tw} from '../ui/theme';
import {useToast} from '../ui/Toast';
import {FOUND, Grid} from './Grid';
import {DriveCard, findCards, foundText, Places} from './library';
import {Guide, LEFT} from './Rows';
import {Drive} from './useDrive';

const LETTERS = [...'abcdefghijklmnopqrstuvwxyz1234567890'];
const WORDS = ['Space', 'Delete', 'Clear'];
const MOST = 40;

/** The query after one key of the keyboard. */
export function typed(q: string, key: string): string {
  if (key === 'Space') return q && !q.endsWith(' ') ? `${q} ` : q;
  if (key === 'Delete') return q.slice(0, -1);
  if (key === 'Clear') return '';
  return (q + key).slice(0, MOST);
}

type Props = {
  q: string;
  onQ: (q: string) => void;
  drive: Drive;
  places: Places;
  start: string | null;
  onOpen: (card: DriveCard, cards: DriveCard[]) => void;
  onHold: (card: DriveCard, opener: 'hold' | 'menu') => void;
};

export function Search({q, onQ, drive, places, start, onOpen, onHold}: Props) {
  const cards = useMemo(() => findCards(q, drive.library, drive), [q, drive]);
  const keys = useRef<Guide>(null);
  // Only as the page shows: typing afterwards keeps the focus on the keyboard.
  const [from, setFrom] = useState(start);
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const askAi = () => {
    if (asking) return;
    setFrom(null);
    setAsking(true);
    drive
      .askAi(q)
      .then(f => toast(foundText(f)), e => toast(errorText(e)))
      .finally(() => setAsking(false));
  };
  const key = (k: string) => (
    <Focusable
      key={k}
      label={k}
      radius={10}
      preferred={!start && k === 'a'}
      onPress={() => {
        setFrom(null);
        onQ(typed(q, k));
      }}
      onFocus={() => keys.current?.setDestinations([lastFocused.current])}
      style={k.length > 1 ? styles.word : styles.letter}>
      <Text style={k.length > 1 ? styles.wordText : styles.letterText}>{k}</Text>
    </Focusable>
  );
  return (
    <View style={styles.page}>
      <View style={styles.left}>
        <Text style={styles.h1}>Search</Text>
        <Text style={[styles.query, !q && styles.empty]} numberOfLines={1} aria-label={q ? `Searching for ${q}` : undefined}>
          {q || 'Title, genre or year'}
        </Text>
        <TVFocusGuideView ref={keys} autoFocus trapFocusUp trapFocusDown style={styles.keys}>
          {LETTERS.map(key)}
          {WORDS.map(key)}
          {q.trim() ? (
            // Here and not under the results: those can be twenty rows long.
            <Focusable label={asking ? 'Searching with AI' : 'Search with AI'} radius={10} onPress={askAi} onFocus={() => keys.current?.setDestinations([lastFocused.current])} style={styles.ai}>
              {asking ? <ActivityIndicator size="small" color={Tw.amber300} /> : <Icon name="sparkles" size={20} color={Tw.amber300} />}
              <Text style={styles.wordText}>{asking ? 'Searching…' : 'Search with AI'}</Text>
            </Focusable>
          ) : null}
        </TVFocusGuideView>
      </View>
      <View style={styles.found}>
        {cards.length ? (
          <Grid key={q} cards={cards} shape={FOUND} places={places} start={from} above={1} onOpen={c => onOpen(c, cards)} onHold={onHold} />
        ) : (
          <Text style={styles.none}>Nothing on the drive matches that</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {flex: 1, flexDirection: 'row'},
  left: {width: 272, marginLeft: LEFT, paddingTop: 31},
  h1: {color: Tw.white, fontSize: 30, lineHeight: 36, fontWeight: '700'},
  query: {color: Tw.white, fontSize: 22, lineHeight: 30, marginTop: 16, paddingBottom: 6, borderBottomWidth: 2, borderBottomColor: 'rgba(255,255,255,0.3)', width: 258},
  empty: {color: Tw.slate400},
  keys: {flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 18, width: 258},
  letter: {width: 38, height: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)'},
  letterText: {color: Tw.white, fontSize: 19, fontWeight: '500'},
  word: {width: 82, height: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)'},
  wordText: {color: Tw.white, fontSize: 16, fontWeight: '500'},
  ai: {width: 258, height: 44, marginTop: 4, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)'},
  found: {flex: 1, paddingTop: 84},
  none: {color: Tw.slate400, fontSize: 19, paddingLeft: 12, paddingTop: 12},
});
