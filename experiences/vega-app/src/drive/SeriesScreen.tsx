// A series, full screen: what it's about, Resume and the seasons on the left, every episode in one list on the right. Moving
// along the seasons scrolls the list, and moving down the list moves the season along. Where it was left is kept on this TV
// per hub, user and series, saved as the player goes. Port of TvSeriesScreen in TvSeries.kt.
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FlatList, Image, ScrollView, StyleSheet, Text, View} from 'react-native';
import {thumbUrl} from '../api/hub';
import {seriesKey, set} from '../api/storage';
import {Session} from '../api/types';
import {useBack} from '../tv/keys';
import {Focusable, lastFocused} from '../ui/Focusable';
import {Icon} from '../ui/Icon';
import {SAFE, Tw, VideoActiveContext} from '../ui/theme';
import {useToast} from '../ui/Toast';
import {authImageSource} from './authImage';
import {CardMenu} from './CardMenu';
import {Backdrop} from './Home';
import {DriveCard, Places, seriesCards} from './library';
import {formatResume, formatSeries, isFinished, parseResume, parseSeries, SeriesProgress, seriesResume, shouldOffer, timeLeft} from './resume';
import {Episode, episodeCode, episodeLabel, episodeTitle, nextEpisode, seasonLabel, seasonsOf, Series, seriesInfo} from './series';
import {Guide} from './Rows';
import {LAN_ONLY, Opened, openWith} from './useDrive';
import {usePlaces} from './usePlaces';
import {VideoPlayer} from './VideoPlayer';

/** An episode and the gap under it. */
const ROW = 126;
const ACCENT = '#4C94FF';
const FADE = require('../../assets/series-fade.png');

/** "3 of 25 watched", or how many there are. */
export function seasonInfo(episodes: Episode[], films: Record<string, string>): string {
  const seen = episodes.filter(e => seenOf(films[e.entry.path])).length;
  return seen ? `${seen} of ${episodes.length} watched` : `${episodes.length} episode${episodes.length === 1 ? '' : 's'}`;
}
const seenOf = (saved: string | undefined) => {
  const r = parseResume(saved);
  return !!r && isFinished(r);
};

type Props = {
  series: Series;
  session: Session;
  /** Plays this one at once, and closes with the player. */
  playNow?: Episode;
  ratings: Record<string, number>;
  onRate: (id: string, rating: 1 | -1 | 0) => void;
  onClose: () => void;
};

export function SeriesScreen(props: Props) {
  const {hubId, username} = props.session;
  const places = usePlaces(hubId, username);
  return places ? <Loaded {...props} places={places} /> : <View style={styles.screen} />;
}

function Loaded({series, session, playNow, ratings, onRate, onClose, places}: Props & {places: Places}) {
  const toast = useToast();
  const [progress, setProgress] = useState<SeriesProgress | null>(() => parseSeries(places.series[series.id]));
  const [films, setFilms] = useState(places.films);
  const latest = useRef(progress);
  const resume = seriesResume(series, progress);
  const open = (ep: Episode, startAtMs: number | null) => {
    const o = openWith(ep.entry, series.episodes.map(e => e.entry), session.lanBase);
    return o && {...o, startAtMs};
  };
  const [playing, setPlaying] = useState<(Opened & {startAtMs: number | null}) | null>(
    () => playNow ? open(playNow, resume?.episode === playNow ? resume.at : null) : null,
  );
  // Asked to play off the home Wi-Fi: say so and stay on the series.
  const refused = useRef(!!playNow && !playing);
  useEffect(() => {
    if (refused.current) toast(LAN_ONLY);
  }, [toast]);

  const seasons = seasonsOf(series);
  const starts = useMemo(() => Object.fromEntries(seasonsOf(series).map(n => [n, series.episodes.findIndex(e => e.season === n)])), [series]);
  const indexOf = (p: string | undefined) => series.episodes.findIndex(e => e.entry.path === p);
  const resumeAt = Math.max(0, resume ? series.episodes.indexOf(resume.episode) : 0);
  /** The episode Right goes to. */
  const aim = useRef(resumeAt);
  const [season, setSeason] = useState(series.episodes[resumeAt].season);
  // What takes focus as the screen shows: Resume, or after the player the episode watched last. Dropped after a
  // second, so a row shown again later never grabs focus.
  const [target, setTarget] = useState<'resume' | number | null>('resume');
  const [held, setHeld] = useState<{ep: Episode; opener: 'hold' | 'menu'; from: any} | null>(null);
  const list = useRef<FlatList>(null);
  const right = useRef<Guide>(null), left = useRef<Guide>(null);
  const rows = useRef<Record<number, any>>({}), sides = useRef<Record<number, any>>({});
  const card: DriveCard = useMemo(() => seriesCards([series])[0], [series]);

  useEffect(() => {
    if (target === null || playing) return;
    const t = setTimeout(() => setTarget(null), 1000);
    return () => clearTimeout(t);
  }, [target, playing]);

  useBack(() => {
    onClose();
    return true;
  }, !playing && !held);

  const point = useCallback((i: number) => {
    aim.current = i;
    if (rows.current[i]) right.current?.setDestinations([rows.current[i]]);
  }, []);
  const pickSeason = (n: number) => {
    // Already on it: coming back from an episode keeps the list where it is.
    if (n === season) return;
    setSeason(n);
    const i = resume?.episode.season === n ? resumeAt : starts[n];
    list.current?.scrollToOffset({offset: Math.max(0, i - 1) * ROW + (i > 0 ? SAFE.v : 0), animated: false});
    point(i);
  };
  const play = (ep: Episode, startAtMs: number | null) => {
    const o = open(ep, startAtMs);
    if (o) setPlaying(o);
    else toast(LAN_ONLY);
  };

  const unhold = () => {
    const from = held?.from;
    setHeld(null);
    setTimeout(() => from?.requestTVFocus?.(), 60);
  };

  if (playing) {
    const first = series.episodes[indexOf(playing.entry.path)];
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
            set(seriesKey(session.hubId, session.username, series.id), formatSeries(p)).catch(() => {});
            latest.current = p;
            setProgress(p);
            // As the player saves it, so the ticks are right when it closes.
            if (dur > 0) setFilms(f => ({...f, [e.path]: formatResume(pos, dur, p.at)}));
          }}
          onNext={e => {
            const n = nextEpisode(series, e.path);
            return n ? {entry: n.entry, title: episodeTitle(series, n), startAtMs: null} : null;
          }}
          onClose={last => {
            if (playNow) return onClose();
            // Back on the episode watched last.
            const i = Math.max(0, indexOf(last.path));
            setSeason(series.episodes[i].season);
            aim.current = i;
            setTarget(i);
            setPlaying(null);
          }}
        />
      </VideoActiveContext.Provider>
    );
  }

  const first = target === 'resume' || target === null ? aim.current : target;
  const main = resume?.episode ?? series.episodes[0];
  const rating = ratings[series.id];
  const now = progress && resume && resume.at > 0 ? progress : null;
  return (
    <View style={styles.screen}>
      <Backdrop card={card} fade={FADE} />
      <TVFocusGuideView ref={left} autoFocus trapFocusUp trapFocusDown trapFocusLeft style={styles.side}>
        <Text style={styles.title} numberOfLines={2}>
          {series.title}
        </Text>
        <Text style={styles.info} numberOfLines={1}>
          {[series.year, seriesInfo(series)].filter(Boolean).join('  ·  ')}
        </Text>
        {series.description ? (
          <Text style={styles.about} numberOfLines={3}>
            {series.description}
          </Text>
        ) : null}
        <Focusable
          label={`${now ? 'Resume' : 'Play'} ${episodeCode(main)}. ${episodeLabel(main)}`}
          radius={14}
          scale={1.02}
          preferred={target === 'resume'}
          onPress={() => play(main, resume?.at ?? 0)}
          style={styles.resumeBox}>
          {on => (
            <View style={[styles.resume, on && styles.on]}>
              <Icon name="play" size={22} color={on ? Tw.slate900 : Tw.white} />
              <View style={styles.fill}>
                <Text style={[styles.resumeText, on && styles.onText]} numberOfLines={1}>{`${now ? 'Resume' : 'Play'} ${episodeCode(main)}`}</Text>
                <Text style={[styles.small, on && styles.onSmall]} numberOfLines={1}>
                  {[episodeLabel(main), now && timeLeft(now.pos, now.dur)].filter(Boolean).join('  ·  ')}
                </Text>
                {now ? <Line part={now.pos / now.dur} style={styles.resumeLine} /> : null}
              </View>
            </View>
          )}
        </Focusable>
        <View style={styles.rates}>
          {([1, -1] as const).map(v => {
            const picked = rating === v;
            const label = v > 0 ? (picked ? 'Liked' : 'Like') : picked ? 'Disliked' : 'Dislike';
            return (
              <Focusable key={v} label={label} radius={12} scale={1.03} onPress={() => onRate(series.id, picked ? 0 : v)} style={styles.fill}>
                {on => (
                  <View style={[styles.rate, picked && styles.sel, on && styles.on]}>
                    <Icon name={v > 0 ? 'thumbs-up' : 'thumbs-down'} size={18} color={on ? Tw.slate900 : Tw.white} />
                    <Text style={[styles.rateText, on && styles.onText]}>{label}</Text>
                  </View>
                )}
              </Focusable>
            );
          })}
        </View>
        <ScrollView showsVerticalScrollIndicator={false} style={styles.seasons} contentContainerStyle={styles.seasonList}>
          {seasons.map(n => {
            const sel = n === season;
            return (
              <Focusable
                key={n}
                ref={(node: any) => {
                  sides.current[n] = node;
                }}
                label={seasonLabel(n)}
                radius={14}
                scale={1}
                onFocus={() => pickSeason(n)}
                onPress={() => rows.current[aim.current]?.requestTVFocus?.()}>
                {on => (
                  <View style={[styles.season, sel && styles.sel, on && styles.on]}>
                    <View style={styles.fill}>
                      <Text style={[styles.seasonText, on && styles.onText]} numberOfLines={1}>
                        {seasonLabel(n)}
                      </Text>
                      <Text style={[styles.small, on && styles.onSmall]}>{seasonInfo(series.episodes.filter(e => e.season === n), films)}</Text>
                    </View>
                    {sel ? <Icon name="chevron-right" size={20} color={on ? Tw.slate900 : Tw.white} /> : null}
                  </View>
                )}
              </Focusable>
            );
          })}
        </ScrollView>
      </TVFocusGuideView>
      <TVFocusGuideView ref={right} autoFocus trapFocusUp trapFocusDown trapFocusRight style={styles.episodes}>
        <FlatList
          ref={list}
          data={series.episodes}
          keyExtractor={e => e.entry.path}
          getItemLayout={(_, i) => ({length: ROW, offset: SAFE.v + ROW * i, index: i})}
          initialScrollIndex={first > 1 ? first - 1 : undefined}
          initialNumToRender={6}
          windowSize={5}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.list}
          renderItem={({item, index}) => (
            <EpisodeRow
              ref={(node: any) => {
                rows.current[index] = node;
                if (node && index === aim.current) right.current?.setDestinations([node]);
              }}
              ep={item}
              saved={films[item.entry.path]}
              rating={ratings[item.entry.path]}
              session={session}
              preferred={target === index}
              onPress={() => play(item, null)}
              onHold={opener => setHeld({ep: item, opener, from: lastFocused.current})}
              onFocus={() => {
                aim.current = index;
                right.current?.setDestinations([lastFocused.current]);
                list.current?.scrollToOffset({offset: index > 0 ? (index - 1) * ROW + SAFE.v : 0});
                if (item.season !== season) setSeason(item.season);
                if (sides.current[item.season]) left.current?.setDestinations([sides.current[item.season]]);
              }}
            />
          )}
        />
      </TVFocusGuideView>
      {held ? (
        <CardMenu
          card={{entry: held.ep.entry, series, episode: held.ep}}
          opener={held.opener}
          rating={ratings[held.ep.entry.path]}
          onClose={unhold}
          onRate={r => {
            onRate(held.ep.entry.path, r);
            unhold();
          }}
          onOpen={() => {
            setHeld(null);
            play(held.ep, null);
          }}
        />
      ) : null}
    </View>
  );
}

const Line = ({part, style}: {part: number; style?: object}) => (
  <View style={[styles.track, style]}>
    <View style={[styles.done, {width: `${Math.round(Math.min(1, part) * 100)}%`}]} />
  </View>
);

type RowProps = {
  ref: React.Ref<any>;
  ep: Episode;
  saved: string | undefined;
  rating: number | undefined;
  session: Session;
  preferred: boolean;
  onPress: () => void;
  onHold: (opener: 'hold' | 'menu') => void;
  onFocus: () => void;
};

/** An episode: a frame of it, its number and title, how far in you are, and what happens. */
function EpisodeRow({ref, ep, saved, rating, session, preferred, onPress, onHold, onFocus}: RowProps) {
  const r = parseResume(saved);
  const seen = !!r && isFinished(r);
  const at = r && shouldOffer(r.pos, r.dur) ? r : null;
  const label = episodeLabel(ep);
  return (
    <View style={styles.rowBox}>
      <Focusable ref={ref} label={[`${ep.number}. ${label}`, seen && 'Watched', ep.description].filter(Boolean).join('. ')} radius={16} scale={1} preferred={preferred} onPress={onPress} onHold={onHold} onFocus={onFocus}>
        {on => (
          <View style={[styles.row, on && styles.rowOn]}>
            <View style={styles.pic}>
              {session.lanBase ? (
                <Image accessible={false} aria-hidden source={authImageSource(thumbUrl(session.lanBase, ep.entry.path), session.token)} resizeMode="cover" style={StyleSheet.absoluteFill} />
              ) : null}
              {on ? (
                <View style={styles.go}>
                  <Icon name="play" size={34} />
                </View>
              ) : null}
              {at ? <Line part={at.pos / at.dur} style={styles.picLine} /> : null}
            </View>
            <View style={styles.words}>
              <View style={styles.head}>
                <Text style={styles.name} numberOfLines={1}>{`${ep.number}. ${label}`}</Text>
                {rating ? <Icon name={rating > 0 ? 'thumbs-up' : 'thumbs-down'} size={18} color={Tw.slate300} /> : null}
                {at ? <Text style={styles.left}>{timeLeft(at.pos, at.dur)}</Text> : seen ? <Icon name="check" size={20} color={ACCENT} /> : null}
              </View>
              {ep.description ? (
                <Text style={[styles.what, on && styles.whatOn]} numberOfLines={3}>
                  {ep.description}
                </Text>
              ) : null}
            </View>
          </View>
        )}
      </Focusable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: '#0B0B0F'},
  fill: {flex: 1},
  side: {position: 'absolute', left: 48, top: 30, bottom: SAFE.v, width: 278},
  title: {color: Tw.white, fontSize: 38, lineHeight: 42, fontWeight: '800'},
  info: {color: Tw.slate300, fontSize: 16, lineHeight: 22, marginTop: 4},
  about: {color: Tw.slate300, fontSize: 15, lineHeight: 20, marginTop: 6},
  resumeBox: {marginTop: 14},
  resume: {flexDirection: 'row', alignItems: 'center', gap: 13, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: 'rgba(255,255,255,0.14)'},
  resumeText: {color: Tw.white, fontSize: 18, lineHeight: 22, fontWeight: '600'},
  resumeLine: {marginTop: 6},
  small: {color: '#A3AEBD', fontSize: 14, lineHeight: 18},
  on: {backgroundColor: Tw.white},
  onText: {color: Tw.slate900},
  onSmall: {color: Tw.slate500},
  sel: {backgroundColor: 'rgba(76,148,255,0.25)'},
  rates: {flexDirection: 'row', gap: 10, marginTop: 10},
  rate: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 38, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.08)'},
  rateText: {color: Tw.white, fontSize: 15, fontWeight: '600'},
  // The rest of the height; more seasons than fit scroll.
  seasons: {flex: 1, marginTop: 10, marginHorizontal: -4},
  seasonList: {paddingHorizontal: 4, paddingVertical: 4, gap: 5},
  season: {flexDirection: 'row', alignItems: 'center', height: 54, borderRadius: 14, paddingHorizontal: 16},
  seasonText: {color: Tw.white, fontSize: 18, lineHeight: 22, fontWeight: '600'},
  episodes: {position: 'absolute', left: 350, right: 0, top: 0, bottom: 0},
  list: {paddingVertical: SAFE.v, paddingLeft: 12, paddingRight: 48},
  rowBox: {height: ROW, paddingBottom: 4},
  row: {flexDirection: 'row', gap: 18, height: ROW - 4, borderRadius: 16, padding: 9},
  rowOn: {backgroundColor: 'rgba(255,255,255,0.13)'},
  pic: {width: 185, height: 104, borderRadius: 10, overflow: 'hidden', backgroundColor: '#1C1C24'},
  go: {...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(5,5,9,0.32)'},
  picLine: {position: 'absolute', left: 8, right: 8, bottom: 7},
  track: {height: 4, borderRadius: 2, backgroundColor: 'rgba(150,160,175,0.5)'},
  done: {height: 4, borderRadius: 2, backgroundColor: ACCENT},
  words: {flex: 1, paddingTop: 3},
  head: {flexDirection: 'row', alignItems: 'center', gap: 10},
  name: {flex: 1, color: Tw.white, fontSize: 19, lineHeight: 24, fontWeight: '600'},
  left: {color: '#38BDF8', fontSize: 15, fontWeight: '500'},
  what: {color: '#A3AEBD', fontSize: 16, lineHeight: 21, marginTop: 4},
  whatOn: {color: Tw.slate200},
});
