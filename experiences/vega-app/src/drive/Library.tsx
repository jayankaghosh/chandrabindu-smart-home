// Library: one row per type across the whole house drive (Theatre reuses its rows). Port of TvLibrary and TvRow in TvLibrary.kt.
import React, {useEffect, useRef, useState} from 'react';
import {FocusGuideMethods, TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FlatList, ScrollView, StyleSheet, Text, View} from 'react-native';
import {lastFocused} from '../ui/Focusable';
import {SAFE, useTheme} from '../ui/theme';
import {Card, cardWidth} from './Card';
import {isFinished, seriesBadge, SeriesProgress, seriesResume} from './resume';
import {Series} from './series';
import {cleanTitle, DriveEntry} from './titles';
import {cardId, DriveCard, pickIn, Restore, Row} from './useDrive';

const GAP = 18;

/** How tall a row is when shown one at a time. The picture sits 42 from the top and from the bottom. */
const PAGE = 208;

type Props = {
  rows: Row[];
  restore: Restore | null;
  onOpen: (entry: DriveEntry, row: Row) => void;
  onSeries: (series: Series, row: Row) => void;
  onFocus?: (card: DriveCard, row: Row) => void;
  /** 0 to 1 for a part-watched film, else null. */
  progress?: (entry: DriveEntry) => number | null;
  seriesProgress?: (series: Series) => SeriesProgress | null;
  /** Theatre: exactly one whole row shows at a time, always in the same place, and rows run to the screen's edges. */
  paged?: boolean;
};

export function Library({rows, restore, onOpen, onSeries, onFocus, progress, seriesProgress, paged}: Props) {
  const s = useTheme();
  // Chosen once per mount (the Library mounts again after a player and for each search), then
  // dropped, so a card scrolled back into view later never grabs focus.
  const [target, setTarget] = useState<Restore | null>(() => {
    const p = pickIn(rows, restore);
    return p && {row: p.row.key, path: cardId(p.card)};
  });
  const column = useRef<ScrollView>(null);
  const lists = useRef<Record<string, FlatList | null>>({});
  const guides = useRef<Record<string, FocusGuideMethods | null>>({});
  useEffect(() => {
    const t = setTimeout(() => setTarget(null), 1000);
    return () => clearTimeout(t);
  }, []);

  if (!rows.length) return <Text style={[styles.note, {color: s.muted}]}>Nothing here yet</Text>;
  return (
    <ScrollView ref={column} style={paged && styles.page} contentContainerStyle={!paged && styles.column}>
      {rows.map((row, r) => {
        const step = cardWidth(row.cards[0].entry.kind) + GAP;
        const at = target?.row === row.key ? row.cards.findIndex(c => cardId(c) === target.path) : -1;
        const focus = (c: DriveCard, i: number) => {
          // Said outright: on its own the guide forgets the card that got the focus back when a film closed.
          guides.current[row.key]?.setDestinations([lastFocused.current]);
          // The platform scrolls only as far as the card needs, which would slice the rows and leave a card
          // against the screen's edge. Along a row the focused card sits 30 % in.
          if (paged) {
            column.current?.scrollTo({y: r * PAGE});
            lists.current[row.key]?.scrollToOffset({offset: Math.max(0, SAFE.h + 8 + step * i - 0.3 * 960)});
          }
          onFocus?.(c, row);
        };
        return (
          // Up and Down come back to the card last focused in the row. In Theatre, Right on its last card stays there:
          // the row it would jump to isn't on screen.
          <TVFocusGuideView
            key={row.key}
            ref={g => {
              guides.current[row.key] = g;
            }}
            autoFocus
            style={[styles.row, paged && styles.pagedRow]}
            trapFocusRight={paged}>
            <Text style={[styles.label, {color: s.title}, paged && styles.pagedLabel]}>{row.label}</Text>
            <FlatList
              ref={l => {
                lists.current[row.key] = l;
              }}
              horizontal
              data={row.cards}
              keyExtractor={cardId}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[styles.cards, paged && styles.pagedCards]}
              getItemLayout={(_, i) => ({length: step, offset: step * i, index: i})}
              initialScrollIndex={at > 0 ? at : undefined}
              initialNumToRender={6}
              maxToRenderPerBatch={4}
              windowSize={3}
              renderItem={({item: c, index}) => {
                const preferred = index === at;
                const {entry: e, series: sr} = c;
                if (!sr)
                  return (
                    <Card
                      entry={e}
                      title={cleanTitle(e.name)}
                      progress={progress?.(e)}
                      preferred={preferred}
                      onFocus={() => focus(c, index)}
                      onPress={() => onOpen(e, row)}
                    />
                  );
                const p = seriesProgress?.(sr) ?? null;
                return (
                  <Card
                    entry={e}
                    title={sr.title}
                    artFolder={sr.folder}
                    badge={seriesBadge(sr, p)}
                    progress={seriesLine(sr, p)}
                    preferred={preferred}
                    onFocus={() => focus(c, index)}
                    onPress={() => onSeries(sr, row)}
                  />
                );
              }}
              ItemSeparatorComponent={Gap}
            />
          </TVFocusGuideView>
        );
      })}
    </ScrollView>
  );
}

/** How far into the episode Resume plays, while it's part-watched. */
function seriesLine(sr: Series, p: SeriesProgress | null): number | null {
  return p && p.dur > 0 && !isFinished(p) && seriesResume(sr, p) ? p.pos / p.dur : null;
}

const Gap = () => <View style={{width: GAP}} />;

const styles = StyleSheet.create({
  column: {gap: 20, paddingBottom: 48},
  row: {gap: 10},
  // Room either side for the focus growth and ring.
  cards: {paddingHorizontal: 8, paddingVertical: 8},
  label: {fontSize: 20, fontWeight: '600'},
  page: {flexGrow: 0, flexShrink: 0, height: PAGE},
  pagedRow: {height: PAGE},
  pagedLabel: {height: 24, lineHeight: 24, paddingHorizontal: SAFE.h},
  pagedCards: {paddingHorizontal: SAFE.h + 8},
  note: {fontSize: 18, paddingVertical: 40},
});
