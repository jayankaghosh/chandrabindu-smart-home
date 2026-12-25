// What a search found, three to a row. Port of TvGrid in TvLibrary.kt.
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FlatList, StyleSheet, View} from 'react-native';
import {lastFocused} from '../ui/Focusable';
import {Card} from './Card';
import {cardId, describe, DriveCard, Places} from './library';
import {Guide} from './Rows';

const PAD = 12;
const WORDS = 46;

const COLUMNS = 3, WIDTH = 164, HEIGHT = 92, GAP = 18;
const STEP = HEIGHT + GAP + WORDS;
/** How many rows stay above the focused one. */
const ABOVE = 1;

type Props = {
  cards: DriveCard[];
  places: Places;
  /** The card that takes the focus as the page shows. Null leaves the focus alone. */
  start: string | null;
  onOpen: (card: DriveCard) => void;
  onHold: (card: DriveCard, opener: 'hold' | 'menu') => void;
};

export function Grid({cards, places, start, onOpen, onHold}: Props) {
  const rows = useMemo(() => Array.from({length: Math.ceil(cards.length / COLUMNS)}, (_, r) => cards.slice(r * COLUMNS, (r + 1) * COLUMNS)), [cards]);
  const list = useRef<FlatList<DriveCard[]>>(null);
  const guide = useRef<Guide>(null);
  // Dropped after a second, so a card scrolled back into view later never grabs focus.
  const [target, setTarget] = useState(() => start && (cards.some(c => cardId(c) === start) ? start : cards[0] && cardId(cards[0])));
  const first = Math.max(0, Math.floor(cards.findIndex(c => cardId(c) === target) / COLUMNS) - ABOVE);
  useEffect(() => {
    const t = setTimeout(() => setTarget(null), 1000);
    return () => clearTimeout(t);
  }, []);
  return (
    <TVFocusGuideView ref={guide} autoFocus trapFocusUp trapFocusDown trapFocusRight style={styles.fill}>
      <FlatList
        ref={list}
        data={rows}
        keyExtractor={r => cardId(r[0])}
        getItemLayout={(_, i) => ({length: STEP, offset: PAD + STEP * i, index: i})}
        initialScrollIndex={first || undefined}
        initialNumToRender={4}
        windowSize={5}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
        renderItem={({item: row, index: r}) => (
          <View style={styles.row}>
            {row.map(card => {
              const d = describe(card, places);
              return (
                <Card
                  key={cardId(card)}
                  card={card}
                  width={WIDTH}
                  height={HEIGHT}
                  under={d.under}
                  progress={d.progress}
                  preferred={cardId(card) === target}
                  onPress={() => onOpen(card)}
                  onHold={o => onHold(card, o)}
                  onFocus={() => {
                    guide.current?.setDestinations([lastFocused.current]);
                    list.current?.scrollToOffset({offset: Math.max(0, r - ABOVE) * STEP});
                  }}
                />
              );
            })}
          </View>
        )}
      />
    </TVFocusGuideView>
  );
}

const styles = StyleSheet.create({
  fill: {flex: 1},
  list: {paddingTop: PAD, paddingBottom: 48},
  row: {flexDirection: 'row', paddingLeft: PAD, gap: GAP, height: STEP},
});
