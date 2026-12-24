// A whole page of one kind of card: films, series, photos, music, text files, and what a search found. Port of TvGrid in TvLibrary.kt.
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FlatList, StyleSheet, Text, View} from 'react-native';
import {lastFocused} from '../ui/Focusable';
import {Tw, useTheme} from '../ui/theme';
import {Card} from './Card';
import {cardId, describe, DriveCard, Places} from './library';
import {Guide, LEFT} from './Rows';

const PAD = 12;
const WORDS = 46;

export type Shape = {columns: number; width: number; height: number; gap: number; /** The title and a line under each card. */ words?: boolean};
export const POSTERS: Shape = {columns: 6, width: 120, height: 180, gap: 20};
export const PICTURES: Shape = {columns: 4, width: 188, height: 114, gap: 20};
/** A frame says nothing about whose video it is, so the name is under it. */
export const FRAMES: Shape = {...PICTURES, words: true};
export const COVERS: Shape = {columns: 5, width: 144, height: 144, gap: 22, words: true};
export const FOUND: Shape = {columns: 3, width: 164, height: 92, gap: 18, words: true};

type Props = {
  cards: DriveCard[];
  shape: Shape;
  places: Places;
  /** The card that takes the focus as the page shows. Null leaves the focus alone. */
  start: string | null;
  /** How many rows stay above the focused one. */
  above?: number;
  onOpen: (card: DriveCard) => void;
  onHold: (card: DriveCard, opener: 'hold' | 'menu') => void;
  onFocus?: (card: DriveCard) => void;
};

export function Grid({cards, shape, places, start, above = 0, onOpen, onHold, onFocus}: Props) {
  const {columns, width, height, gap, words} = shape;
  const step = height + gap + (words ? WORDS : 0);
  const rows = useMemo(() => Array.from({length: Math.ceil(cards.length / columns)}, (_, r) => cards.slice(r * columns, (r + 1) * columns)), [cards, columns]);
  const list = useRef<FlatList<DriveCard[]>>(null);
  const guide = useRef<Guide>(null);
  // Dropped after a second, so a card scrolled back into view later never grabs focus.
  const [target, setTarget] = useState(() => start && (cards.some(c => cardId(c) === start) ? start : cards[0] && cardId(cards[0])));
  const first = Math.max(0, Math.floor(cards.findIndex(c => cardId(c) === target) / columns) - above);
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
        getItemLayout={(_, i) => ({length: step, offset: PAD + step * i, index: i})}
        initialScrollIndex={first || undefined}
        initialNumToRender={4}
        windowSize={5}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
        renderItem={({item: row, index: r}) => (
          <View style={[styles.row, {gap, height: step}]}>
            {row.map(card => {
              const d = describe(card, places);
              return (
                <Card
                  key={cardId(card)}
                  card={card}
                  width={width}
                  height={height}
                  under={words ? d.under : null}
                  progress={d.progress}
                  preferred={cardId(card) === target}
                  onPress={() => onOpen(card)}
                  onHold={o => onHold(card, o)}
                  onFocus={() => {
                    guide.current?.setDestinations([lastFocused.current]);
                    list.current?.scrollToOffset({offset: Math.max(0, r - above) * step});
                    onFocus?.(card);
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

type PageProps = Omit<Props, 'above' | 'onFocus' | 'start'> & {title: string; count: string; start: string | null; /** The focused film or series is described at the foot. */ told?: boolean};

/** A page of the menu: its name, how many there are, and the grid. */
export function GridPage({title, count, told, ...grid}: PageProps) {
  const s = useTheme();
  const [focused, setFocused] = useState(() => grid.cards.find(c => cardId(c) === grid.start) ?? grid.cards[0]);
  const about = told && focused ? describe(focused, grid.places) : null;
  return (
    <View style={styles.fill}>
      <View style={styles.top}>
        <Text style={[styles.h1, {color: s.title}]}>{title}</Text>
        <Text style={[styles.count, {color: s.muted}]}>{count}</Text>
      </View>
      <View style={styles.grid}>
        <Grid {...grid} start={grid.start ?? cardId(grid.cards[0])} above={told ? 0 : 1} onFocus={setFocused} />
      </View>
      {about ? (
        <View style={styles.about}>
          <View style={styles.name}>
            <Text style={styles.title} numberOfLines={2}>
              {about.title}
            </Text>
            <Text style={styles.info} numberOfLines={1}>
              {about.info}
            </Text>
          </View>
          <Text style={styles.text} numberOfLines={3}>
            {about.about}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {flex: 1},
  top: {flexDirection: 'row', alignItems: 'baseline', gap: 14, paddingLeft: LEFT, paddingTop: 31, height: 72},
  h1: {fontSize: 30, lineHeight: 36, fontWeight: '700'},
  count: {fontSize: 17},
  grid: {flex: 1, marginLeft: LEFT - PAD},
  list: {paddingTop: PAD, paddingBottom: 48},
  row: {flexDirection: 'row', paddingLeft: PAD},
  about: {height: 116, marginLeft: LEFT, marginRight: 48, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.14)', paddingTop: 12, flexDirection: 'row', gap: 28},
  name: {width: 250},
  title: {color: Tw.white, fontSize: 20, lineHeight: 24, fontWeight: '700'},
  info: {color: Tw.slate400, fontSize: 15, lineHeight: 22},
  text: {flex: 1, color: Tw.slate200, fontSize: 17, lineHeight: 23},
});
