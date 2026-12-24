// Theatre: videos only. The title of the focused film or series and its Play, Resume or Episodes, over TheatreBackdrop,
// then one row at a time: Continue watching, Recently added, Series, and one per top-level folder. Port of TvTheatre.kt.
import React, {useCallback, useContext, useEffect, useMemo, useState} from 'react';
import {Animated, Image, ImageRequireSource, StyleProp, StyleSheet, Text, View, ViewStyle} from 'react-native';
import {fileUrl, thumbUrl} from '../api/hub';
import {entries, resumeKey, seriesKey} from '../api/storage';
import {Button} from '../ui/Button';
import {Icon} from '../ui/Icon';
import {SAFE, Tw, useTheme} from '../ui/theme';
import {authImageSource} from './authImage';
import {DriveAuth, tileColor, useArt} from './Card';
import {Library} from './Library';
import {clock, parseResume, parseSeries, shouldOffer} from './resume';
import {Series, seriesInfo} from './series';
import {cleanTitle, DriveEntry, fmtSize, topFolder} from './titles';
import {cardId, Drive, DriveCard, pickIn, Restore, Row, theatreRows} from './useDrive';

const SETTLE_MS = 300;
// Three black fades in one picture, 480 x 270, so no steps show. Eased opacity: down the screen 0 to 1 between 10 and 75 %
// (the rows start at about 80 % black), from the left 0.8 to 0 between 20 and 95 %, behind the top bar 0.62 to 0 between 3 and 32 %.
const FADE = require('../../assets/theatre-fade.png');

/** A gradient picture stretched over what's under it (there is no gradient view here). */
export const Fade = ({source}: {source: ImageRequireSource}) => (
  <Image accessible={false} aria-hidden source={source} resizeMode="stretch" style={styles.fade} />
);

/**
 * What to try for a wide picture, best first: the fanart (or poster) as the hub's 1280-wide copy, that file itself (a big
 * one takes tens of MB to show), then a frame of the film. Empty until the folder listing is in, so only one picture loads.
 */
function backdrops(lanBase: string | null, art: ReturnType<typeof useArt>, film: string): {path: string; url: string}[] {
  if (!lanBase || art === undefined) return [];
  const own = art?.backdrop?.path;
  return [
    ...(own ? [{path: own, url: thumbUrl(lanBase, own, true)}, {path: own, url: fileUrl(lanBase, own)}] : []),
    {path: film, url: thumbUrl(lanBase, film, true)},
  ];
}

/**
 * A wide picture: the folder's fanart (or poster), else a frame of `entry`, else `color`. With `artFolder` the
 * artwork is that series folder's own.
 */
export function Backdrop(props: {entry: DriveEntry; artFolder?: string; color: string; style: StyleProp<ViewStyle>; children?: React.ReactNode}) {
  const {entry, artFolder, color, style, children} = props;
  const {lanBase, token} = useContext(DriveAuth);
  const art = useArt(artFolder ?? entry.parent, artFolder === undefined ? entry.name : '');
  const [failed, setFailed] = useState<string[]>([]);
  const url = backdrops(lanBase, art, entry.path).find(b => !failed.includes(b.url))?.url;
  return (
    <View style={[style, {backgroundColor: color, overflow: 'hidden'}]}>
      {url ? (
        <Image
          key={url}
          accessible={false}
          aria-hidden
          source={authImageSource(url, token)}
          resizeMode="cover"
          style={StyleSheet.absoluteFill}
          onError={() => setFailed(f => [...f, url])}
        />
      ) : null}
      {children}
    </View>
  );
}

const FADE_MS = 250;
const SCREEN = 16 / 9;
const titleOf = (c: DriveCard) => c.series?.title ?? cleanTitle(c.entry.name);

/** Fills the screen's width from the top, so a tall poster shows its top part. Hidden until its shape is known. */
function TopPicture({url, onLoad, onError}: {url: string; onLoad: () => void; onError?: () => void}) {
  const {token} = useContext(DriveAuth);
  const [ratio, setRatio] = useState<number | null>(null);
  return (
    <Image
      accessible={false}
      aria-hidden
      source={authImageSource(url, token)}
      resizeMode="cover"
      style={[ratio !== null && ratio < SCREEN ? [styles.tall, {aspectRatio: ratio}] : StyleSheet.absoluteFill, {opacity: ratio === null ? 0 : 1}]}
      onLoad={e => {
        const {width, height} = e.nativeEvent.source;
        setRatio(width > 0 && height > 0 ? width / height : SCREEN);
        onLoad();
      }}
      onError={onError}
    />
  );
}

/** One card's picture: fanart (or poster), else a frame of the film, else its tile colour. Fades in once there's something to show. */
function Layer({card, current, onShown}: {card: DriveCard; current: boolean; onShown: (card: DriveCard) => void}) {
  const {lanBase} = useContext(DriveAuth);
  const {entry, series} = card;
  const art = useArt(series?.folder ?? entry.parent, series ? '' : entry.name);
  const [failed, setFailed] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [opacity] = useState(() => new Animated.Value(0));
  const pic = backdrops(lanBase, art, entry.path).find(b => !failed.includes(b.url));
  const none = art !== undefined && !pic;
  const ready = loaded || none;
  useEffect(() => {
    if (ready) Animated.timing(opacity, {toValue: 1, duration: FADE_MS, useNativeDriver: true}).start(({finished}) => finished && onShown(card));
  }, [ready, opacity, onShown, card]);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, {opacity, backgroundColor: none ? tileColor(titleOf(card)) : Tw.black}]}>
      {pic && lanBase ? (
        <>
          {/* The hub's small copy: soft while the full one loads, and what stays while the next card's loads. */}
          <TopPicture key={`small ${pic.path}`} url={thumbUrl(lanBase, pic.path)} onLoad={() => setLoaded(true)} />
          {current ? (
            <TopPicture
              key={pic.url}
              url={pic.url}
              onLoad={() => setLoaded(true)}
              onError={() => setFailed(f => [...f, pic.url])}
            />
          ) : null}
        </>
      ) : null}
    </Animated.View>
  );
}

type Shown = {card: DriveCard; shown: boolean};

/** The new card goes over the last one that was shown; one still waiting for its picture is dropped. */
export function nextLayers(layers: Shown[], card: DriveCard): Shown[] {
  const last = layers.find(l => l.shown);
  if (last && cardId(last.card) === cardId(card)) return [last];
  return [...(last ? [last] : []), {card, shown: false}];
}

/**
 * What fills the screen behind Theatre: the card's picture, faded to black under the title and the rows. One full-size
 * picture is held at a time: the last card keeps only its small copy, until the next one has faded in over it.
 */
export function TheatreBackdrop({card}: {card: DriveCard | null}) {
  const [layers, setLayers] = useState<Shown[]>([]);
  useEffect(() => {
    if (card) setLayers(l => nextLayers(l, card));
  }, [card]);
  const onShown = useCallback((c: DriveCard) => setLayers(l => (l[l.length - 1].card === c ? [{card: c, shown: true}] : l)), []);
  return (
    <View style={[StyleSheet.absoluteFill, styles.backdrop]}>
      {layers.map((l, i) => (
        <Layer key={cardId(l.card)} card={l.card} current={i === layers.length - 1} onShown={onShown} />
      ))}
      <Fade source={FADE} />
    </View>
  );
}

type Props = {
  drive: Drive;
  hubId: string;
  username: string;
  restore: Restore | null;
  /** The card to show behind it all. */
  onHero: (card: DriveCard) => void;
  onOpen: (entry: DriveEntry, row: Row) => void;
  onOpenSeries: (series: Series, row: Row) => void;
};

export function Theatre({drive, hubId, username, restore, onHero, onOpen, onOpenSeries}: Props) {
  const s = useTheme();
  // Read on mount: Drive shows only the player or the series screen while one is open, so Theatre mounts
  // again when it closes and picks up the new places.
  const [saved, setSaved] = useState<{films: Record<string, string>; series: Record<string, string>} | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([entries(resumeKey(hubId, username, '')), entries(seriesKey(hubId, username, ''))])
      .catch(() => [{}, {}])
      .then(([films, series]) => live && setSaved({films, series}));
    return () => {
      live = false;
    };
  }, [hubId, username]);
  const rows = useMemo(
    () => (saved ? theatreRows(drive.plain, drive.series, saved.films, saved.series) : []),
    [saved, drive.plain, drive.series],
  );
  const [focused, setFocused] = useState(restore);
  // The backdrop follows focus only once it settles, so moving along a row fetches nothing.
  const [settled, setSettled] = useState(restore);
  useEffect(() => {
    const t = setTimeout(() => setSettled(focused), SETTLE_MS);
    return () => clearTimeout(t);
  }, [focused]);
  const hero = useMemo(() => pickIn(rows, settled), [rows, settled]);
  useEffect(() => {
    if (hero) onHero(hero.card);
  }, [hero, onHero]);

  if (!drive.plain.length && !drive.series.length)
    return (
      <View style={styles.center}>
        <Icon name="film" size={40} color={s.muted} />
        <Text style={[styles.emptyTitle, {color: s.title}]}>No videos yet</Text>
        <Text style={[styles.emptyBody, {color: s.muted}]}>Videos added to the drive show here.</Text>
      </View>
    );
  if (!saved || !hero) return null;

  const place = (e: DriveEntry) => {
    const r = parseResume(saved.films[e.path]);
    return r && shouldOffer(r.pos, r.dur) ? r : null;
  };
  const {entry, series} = hero.card;
  const at = series ? undefined : place(entry)?.pos;
  const about = series ? series.description : entry.description;
  return (
    <View style={styles.screen}>
      <View style={styles.hero}>
        <Text style={styles.heroTitle} numberOfLines={about ? 1 : 2}>
          {titleOf(hero.card)}
        </Text>
        <Text style={styles.heroInfo} numberOfLines={1}>
          {series ? seriesInfo(series) : [topFolder(entry.path), fmtSize(entry.size)].filter(Boolean).join('  ·  ')}
        </Text>
        {about ? (
          <Text style={styles.heroAbout} numberOfLines={3}>
            {about}
          </Text>
        ) : null}
        <View style={styles.heroButton}>
          <Button
            label={series ? 'Episodes' : at !== undefined ? `Resume from ${clock(at)}` : 'Play'}
            icon={series ? 'list' : 'play'}
            onPress={() => (series ? onOpenSeries(series, hero.row) : onOpen(entry, hero.row))}
          />
        </View>
      </View>
      <Library
        paged
        rows={rows}
        restore={restore}
        onOpen={onOpen}
        onSeries={onOpenSeries}
        onFocus={(card, row) => setFocused({row: row.key, path: cardId(card)})}
        progress={e => {
          const r = place(e);
          return r ? r.pos / r.dur : null;
        }}
        seriesProgress={sr => parseSeries(saved.series[sr.id])}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {backgroundColor: Tw.black},
  fade: {...StyleSheet.absoluteFillObject, width: '100%', height: '100%'},
  tall: {position: 'absolute', top: 0, left: 0, width: '100%'},
  screen: {flex: 1},
  hero: {flex: 1, marginHorizontal: SAFE.h, maxWidth: 620, gap: 10},
  heroTitle: {color: Tw.white, fontSize: 34, lineHeight: 40, fontWeight: '700'},
  heroInfo: {color: Tw.slate300, fontSize: 17},
  // With it the title keeps to one line: three lines of this and the row below both fit.
  heroAbout: {color: Tw.slate200, fontSize: 16, lineHeight: 21},
  heroButton: {alignSelf: 'flex-start', marginTop: 4},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10},
  emptyTitle: {fontSize: 20, fontWeight: '600'},
  emptyBody: {fontSize: 16},
});
