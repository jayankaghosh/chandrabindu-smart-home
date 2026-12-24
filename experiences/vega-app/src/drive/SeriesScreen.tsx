// A series, full screen: title, Resume (or Play), a Season picker and that season's episodes. Where it was left is kept
// on this TV per hub, user and series, saved as the player goes. Focus starts on Resume / Play and comes back to the
// episode just watched after the player. Back closes it. Port of TvSeriesScreen in TvSeries.kt.
import React, {useEffect, useRef, useState} from 'react';
import {FlatList, ScrollView, StyleSheet, Text, View} from 'react-native';
import {get, seriesKey, set} from '../api/storage';
import {Session} from '../api/types';
import {useBack} from '../tv/keys';
import {Button} from '../ui/Button';
import {Focusable} from '../ui/Focusable';
import {Icon} from '../ui/Icon';
import {SAFE, Tw, VideoActiveContext} from '../ui/theme';
import {useToast} from '../ui/Toast';
import {clock, formatSeries, isFinished, parseSeries, playLabel, SeriesProgress, seriesResume} from './resume';
import {Episode, episodeLabel, episodeTitle, nextEpisode, seasonLabel, seasonsOf, Series, seriesInfo} from './series';
import {Backdrop, Fade} from './Theatre';
import {LAN_ONLY, Opened, openWith} from './useDrive';
import {VideoPlayer} from './VideoPlayer';

const ROW_H = 64;
/** With two lines on what happens in the episode. */
const TOLD_H = 86;
const ROW_GAP = 8;
const SKY300 = '#7DD3FC';
// Black from the left (opacity 0.85, 0.4 half way, 0 at the right), under slate900 going from clear at the top to solid at the foot.
const FADE = require('../../assets/series-fade.png');

type Props = {series: Series; session: Session; onClose: () => void};

export function SeriesScreen({series, session, onClose}: Props) {
  const toast = useToast();
  const key = seriesKey(session.hubId, session.username, series.id);
  const [progress, setProgress] = useState<SeriesProgress | null | undefined>(undefined);
  const latest = useRef<SeriesProgress | null>(null);
  const [season, setSeason] = useState(0);
  const [playing, setPlaying] = useState<(Opened & {startAtMs: number | null}) | null>(null);
  // What takes focus as the screen shows: the main button, or after the player the episode watched last. Dropped
  // after a second, so a season shown again later never pulls focus off the chips.
  const [target, setTarget] = useState<string | null>('button');

  useEffect(() => {
    let live = true;
    get(key)
      .catch(() => null)
      .then(raw => {
        if (!live) return;
        const p = parseSeries(raw);
        latest.current = p;
        setProgress(p);
        setSeason(seriesResume(series, p)?.episode.season ?? seasonsOf(series)[0]);
      });
    return () => {
      live = false;
    };
  }, [key, series]);

  useEffect(() => {
    if (!target || playing || progress === undefined) return;
    const t = setTimeout(() => setTarget(null), 1000);
    return () => clearTimeout(t);
  }, [target, playing, progress]);

  useBack(() => {
    onClose();
    return true;
  }, !playing);

  const play = (ep: Episode, startAtMs: number | null) => {
    const o = openWith(ep.entry, series.episodes.map(e => e.entry), session.lanBase);
    if (o) setPlaying({...o, startAtMs});
    else toast(LAN_ONLY);
  };

  if (playing) {
    const first = series.episodes.find(e => e.entry.path === playing.entry.path)!;
    return (
      <VideoActiveContext.Provider value={true}>
        <VideoPlayer
          entry={playing.entry}
          row={playing.row}
          lanBase={playing.lanBase}
          token={session.token}
          hubId={session.hubId}
          username={session.username}
          startAtMs={playing.startAtMs}
          title={episodeTitle(series, first)}
          series={series}
          onProgress={(e, pos, dur) => {
            const p = {path: e.path, pos, dur, at: Date.now()};
            set(key, formatSeries(p)).catch(() => {});
            latest.current = p;
            setProgress(p);
          }}
          onNext={e => {
            const n = nextEpisode(series, e.path);
            return n ? {entry: n.entry, title: episodeTitle(series, n), startAtMs: null} : null;
          }}
          onClose={() => {
            // Open the season of the episode watched last, and focus it again.
            const p = latest.current;
            const ep = p && series.episodes.find(e => e.entry.path === p.path);
            if (ep) setSeason(ep.season);
            setTarget(ep ? ep.entry.path : 'button');
            setPlaying(null);
          }}
        />
      </VideoActiveContext.Provider>
    );
  }

  if (progress === undefined) return <View style={styles.screen} />;
  const resume = seriesResume(series, progress);
  const episodes = series.episodes.filter(e => e.season === season);
  const rowH = episodes.some(e => e.description) ? TOLD_H : ROW_H;
  const watched = episodes.findIndex(e => e.entry.path === progress?.path);
  return (
    <View style={styles.screen}>
      <Backdrop entry={series.episodes[0].entry} artFolder={series.folder} color={Tw.slate900} style={styles.backdrop}>
        <Fade source={FADE} />
      </Backdrop>
      <View style={styles.content}>
        <Text style={styles.title} numberOfLines={series.description ? 1 : 2}>
          {series.title}
        </Text>
        {series.description ? (
          <Text style={styles.about} numberOfLines={2}>
            {series.description}
          </Text>
        ) : null}
        <View style={styles.main}>
          <Button
            label={playLabel(series, progress)}
            icon="play"
            preferred={target === 'button' || (!!target && watched < 0)}
            onPress={() => (resume ? play(resume.episode, resume.at) : play(series.episodes[0], 0))}
          />
          <Text style={styles.info}>{seriesInfo(series)}</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow} contentContainerStyle={styles.chips}>
          {seasonsOf(series).map(n => {
            const active = n === season;
            return (
              <Focusable
                key={n}
                label={seasonLabel(n)}
                radius={12}
                // Moving along the seasons shows each one's episodes; Select does the same.
                onFocus={() => setSeason(n)}
                onPress={() => setSeason(n)}
                style={[styles.chip, {backgroundColor: active ? Tw.white : 'rgba(255,255,255,0.1)'}]}>
                <Text style={[styles.chipText, {color: active ? Tw.slate900 : Tw.slate200}]}>{seasonLabel(n)}</Text>
              </Focusable>
            );
          })}
        </ScrollView>
        <FlatList
          key={season}
          style={styles.episodes}
          data={episodes}
          keyExtractor={e => e.entry.path}
          getItemLayout={(_, i) => ({length: rowH + ROW_GAP, offset: (rowH + ROW_GAP) * i, index: i})}
          initialScrollIndex={watched > 0 ? watched : undefined}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={Gap}
          renderItem={({item}) => (
            <EpisodeRow
              ep={item}
              height={rowH}
              last={progress?.path === item.entry.path ? progress : null}
              preferred={target === item.entry.path}
              onPress={() => play(item, null)}
            />
          )}
        />
      </View>
    </View>
  );
}

/** An episode: its number and title. The one watched last is marked, with how far in it got. */
function EpisodeRow({ep, height, last, preferred, onPress}: {ep: Episode; height: number; last: SeriesProgress | null; preferred: boolean; onPress: () => void}) {
  const done = last ? isFinished(last) : false;
  return (
    <Focusable label={[episodeLabel(ep), ep.description].filter(Boolean).join('. ')} radius={12} scale={1.01} preferred={preferred} onPress={onPress}>
      <View style={[styles.row, {height, backgroundColor: `rgba(255,255,255,${last ? 0.12 : 0.05})`}]}>
        <Text style={styles.number}>{ep.number}</Text>
        <View style={styles.label}>
          <View style={styles.head}>
            <Text style={styles.labelText} numberOfLines={1}>
              {episodeLabel(ep)}
            </Text>
            {last ? (
              <View style={styles.tag}>
                <Icon name={done ? 'check' : 'play'} size={16} color={SKY300} />
                <Text style={styles.tagText}>{done ? 'Watched last' : `Last watched, ${clock(last.pos)}`}</Text>
              </View>
            ) : null}
          </View>
          {ep.description ? (
            <Text style={styles.rowAbout} numberOfLines={2}>
              {ep.description}
            </Text>
          ) : null}
        </View>
        {last && last.dur > 0 ? (
          <View style={styles.track}>
            <View style={[styles.done, {width: `${Math.round(Math.min(1, last.pos / last.dur) * 100)}%`}]} />
          </View>
        ) : null}
      </View>
    </Focusable>
  );
}

const Gap = () => <View style={{height: ROW_GAP}} />;

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: Tw.slate900},
  backdrop: {position: 'absolute', top: 0, left: 0, right: 0, height: '62%'},
  content: {flex: 1, paddingHorizontal: 56, paddingTop: 40, paddingBottom: SAFE.v, gap: 14},
  title: {color: Tw.white, fontSize: 40, fontWeight: '700'},
  info: {color: Tw.slate300, fontSize: 18},
  about: {color: Tw.slate200, fontSize: 16, lineHeight: 21, maxWidth: 720},
  main: {flexDirection: 'row', alignItems: 'center', gap: 18},
  // Header parts keep their height; the episodes take what is left (two rows and more under a two-line title or a description).
  chipRow: {flexGrow: 0, flexShrink: 0, marginTop: 12},
  chips: {gap: 10, paddingHorizontal: 6, paddingVertical: 6},
  chip: {paddingHorizontal: 18, paddingVertical: 9},
  chipText: {fontSize: 17, fontWeight: '600'},
  episodes: {flex: 1},
  list: {paddingHorizontal: 12, paddingVertical: 8},
  row: {flexDirection: 'row', alignItems: 'center', gap: 16, borderRadius: 12, paddingHorizontal: 20, overflow: 'hidden'},
  number: {width: 44, color: Tw.slate400, fontSize: 20, fontWeight: '600'},
  label: {flex: 1, gap: 2},
  head: {flexDirection: 'row', alignItems: 'center', gap: 16},
  labelText: {flex: 1, color: Tw.white, fontSize: 20, lineHeight: 26},
  rowAbout: {color: Tw.slate300, fontSize: 15, lineHeight: 19},
  // Along the foot of the row.
  track: {position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, backgroundColor: 'rgba(255,255,255,0.25)'},
  done: {height: 4, backgroundColor: '#0EA5E9'},
  tag: {flexDirection: 'row', alignItems: 'center', gap: 6},
  tagText: {color: SKY300, fontSize: 15},
});
