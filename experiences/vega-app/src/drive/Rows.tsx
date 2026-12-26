// Home's rows of cards. Exactly one whole row shows at a time, always in the same place, with the next one's name below it.
// Port of TvRows in TvLibrary.kt. Only the row in focus and its two neighbours, where Up and Down lead, are drawn: a Fire TV Stick
// has 1 GB for everything, and with all of them (35 rows, some 470 posters) the app was closed for not answering.
import React, {memo, useEffect, useMemo, useRef, useState} from 'react';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FlatList, ScrollView, StyleSheet, Text, View} from 'react-native';
import {lastFocused} from '../ui/Focusable';
import {useTheme} from '../ui/theme';
import {Card} from './Card';
import {cardId, describe, DriveCard, pickIn, Places, Restore, Row} from './library';

const GAP = 16;
/** Where rows start: clear of the menu. */
export const LEFT = 100;
/** How tall a row is: its name, a standing poster and room for the focus growth and ring. */
export const PAGE = 244;
export const NEXT = 24;
const PAD = 8;

/** A focus group, which can be told where the focus goes when it enters. */
export type Guide = React.ComponentRef<typeof TVFocusGuideView>;

type Common = {
  places: Places;
  onOpen: (card: DriveCard, row: Row) => void;
  onHold: (card: DriveCard, opener: 'hold' | 'menu') => void;
  onFocus: (card: DriveCard, row: Row) => void;
};

/** Continue watching lies down, as it shows how far in you are; every other row stands. */
const sizeOf = (row: Row) => (row.key === 'continue' ? {width: 212, height: 119} : {width: 120, height: 180});

export function Rows({rows, places, restore, onFocus, onOpen, onHold}: Common & {rows: Row[]; restore: Restore | null}) {
  // Chosen once per mount, then dropped, so a card scrolled back into view later never grabs focus.
  const [target, setTarget] = useState<Restore | null>(() => {
    const p = pickIn(rows, restore);
    return p && {row: p.row.key, path: cardId(p.card)};
  });
  const [active, setActive] = useState(target?.row);
  const column = useRef<ScrollView>(null);
  const at = useRef<{row: string; r: number; path: string; i: number} | null>(null);
  const cards = useRef(new Map<string, any>());
  /** The card last focused in each row, by the row's key: a row is taken away and drawn again as the focus moves. */
  const left = useRef(new Map<string, string>()).current;
  useEffect(() => {
    const t = setTimeout(() => setTarget(null), 1000);
    return () => clearTimeout(t);
  }, []);
  // A like can bring a row in above this one, and a dislike can take the focused card away.
  useEffect(() => {
    const now = at.current;
    if (!now) return;
    const r = rows.findIndex(x => x.key === now.row);
    if (r >= 0) column.current?.scrollTo({y: r * PAGE, animated: false});
    if (r >= 0 && rows[r].cards.some(c => cardId(c) === now.path)) return;
    const row = rows[r] ?? rows[Math.min(now.r, rows.length - 1)];
    const card = row?.cards[Math.min(now.i, row.cards.length - 1)];
    const t = setTimeout(() => card && cards.current.get(`${row.key}|${cardId(card)}`)?.requestTVFocus?.(), 60);
    return () => clearTimeout(t);
  }, [rows]);

  // The page gives new functions each time it's drawn; the rows keep the same ones, or every card would be drawn again.
  const latest = useRef({rows, onFocus, onOpen, onHold});
  latest.current = {rows, onFocus, onOpen, onHold};
  const open = useRef((card: DriveCard, row: Row) => latest.current.onOpen(card, row)).current;
  const hold = useRef((card: DriveCard, opener: 'hold' | 'menu') => latest.current.onHold(card, opener)).current;
  const focused = useRef((card: DriveCard, i: number, key: string) => {
    const all = latest.current.rows;
    const r = all.findIndex(x => x.key === key);
    if (r < 0) return;
    at.current = {row: key, r, path: cardId(card), i};
    left.set(key, cardId(card));
    // Said outright: the platform scrolls only as far as the card needs, which would slice the rows.
    column.current?.scrollTo({y: r * PAGE});
    setActive(key);
    latest.current.onFocus(card, all[r]);
  }).current;

  const found = rows.findIndex(r => r.key === active);
  // Its row has gone: the one that takes the focus instead.
  const here = found >= 0 ? found : Math.min(at.current?.r ?? 0, rows.length - 1);
  return (
    <ScrollView ref={column} style={styles.page} contentContainerStyle={styles.column} showsVerticalScrollIndicator={false}>
      {rows.map((row, r) =>
        Math.abs(r - here) > 1 ? (
          <View key={row.key} style={styles.row} />
        ) : (
          <RowView
            key={row.key}
            row={row}
            places={places}
            // The focus may not go to a row that isn't drawn yet either: it would end up in the menu.
            first={r === 0 || r < here}
            last={r === rows.length - 1 || r > here}
            active={row.key === active}
            target={target?.row === row.key ? target.path : null}
            left={left}
            cards={cards.current}
            onCard={focused}
            onOpen={open}
            onHold={hold}
          />
        ),
      )}
    </ScrollView>
  );
}

type RowProps = Omit<Common, 'onFocus'> & {
  row: Row;
  first: boolean;
  last: boolean;
  active: boolean;
  target: string | null;
  left: Map<string, string>;
  cards: Map<string, any>;
  onCard: (card: DriveCard, i: number, row: string) => void;
};

const RowView = memo(({row, first, last, active, target, left, cards, places, onCard, onOpen, onHold}: RowProps) => {
  const s = useTheme();
  const list = useRef<FlatList>(null);
  const guide = useRef<Guide>(null);
  const size = sizeOf(row);
  const step = size.width + GAP;
  // Once the focus has been in the row, the card it was on counts, not the first one asked for.
  const at = target === null || left.has(row.key) ? -1 : row.cards.findIndex(c => cardId(c) === target);
  // Drawn again: it starts at the card it was left on, and leads the focus there.
  const [start] = useState(() => (at >= 0 ? at : row.cards.findIndex(c => cardId(c) === left.get(row.key))));
  useEffect(() => {
    const card = left.has(row.key) && cards.get(`${row.key}|${left.get(row.key)}`);
    if (card) guide.current?.setDestinations([card]);
  }, [row.key, left, cards]);
  // Kept while only the brightness of the row changes.
  const line = useMemo(
    () => (
      <FlatList
        ref={list}
        horizontal
        data={row.cards}
        keyExtractor={cardId}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.cards}
        getItemLayout={(_, i) => ({length: step, offset: step * i, index: i})}
        initialScrollIndex={start > 0 ? start : undefined}
        initialNumToRender={8}
        maxToRenderPerBatch={4}
        windowSize={2}
        ItemSeparatorComponent={Gap}
        renderItem={({item, index}) => {
          const d = describe(item, places);
          return (
            <Card
              ref={(n: any) => {
                const key = `${row.key}|${cardId(item)}`;
                if (n) cards.set(key, n);
                else cards.delete(key);
              }}
              card={item}
              width={size.width}
              height={size.height}
              under={row.key === 'continue' ? d.under : null}
              progress={d.progress}
              preferred={index === at}
              onPress={() => onOpen(item, row)}
              onHold={o => onHold(item, o)}
              onFocus={() => {
                // Said outright: on its own the guide forgets the card that got the focus back when a film closed.
                guide.current?.setDestinations([lastFocused.current]);
                // Along a row the focused card sits 30 % in.
                list.current?.scrollToOffset({offset: Math.max(0, LEFT + step * index - 0.3 * 960)});
                onCard(item, index, row.key);
              }}
            />
          );
        }}
      />
    ),
    [row, places, at, start, step, size.width, size.height, cards, onCard, onOpen, onHold],
  );
  return (
    // Up and Down come back to the card last focused in the row. Nothing past its last card, above the first row or
    // below the last one may take the focus: that would be the menu, or a row that isn't on screen.
    <TVFocusGuideView ref={guide} autoFocus trapFocusRight trapFocusUp={first} trapFocusDown={last} style={[styles.row, !active && styles.next]}>
      <Text style={[styles.label, {color: s.title}]}>{row.label}</Text>
      {line}
    </TVFocusGuideView>
  );
});

const Gap = () => <View style={{width: GAP}} />;

const styles = StyleSheet.create({
  page: {flexGrow: 0, flexShrink: 0, height: PAGE + NEXT},
  column: {paddingBottom: NEXT},
  row: {height: PAGE},
  next: {opacity: 0.55},
  // Room around the cards for the focus growth and ring.
  cards: {paddingLeft: LEFT, paddingRight: 48, paddingVertical: PAD},
  label: {height: 24, lineHeight: 24, fontSize: 18, fontWeight: '600', paddingLeft: LEFT, marginBottom: 4},
});
