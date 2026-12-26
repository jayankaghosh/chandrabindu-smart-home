// Drive's Home, and Films and Series, which look the same: what the focused film or series is about, over its picture, and one row of cards at a time below:
// Continue watching, Recently added, what the hub suggests, Series and one per genre. Port of TvTheatre.kt.
import React, {useCallback, useContext, useEffect, useMemo, useState} from 'react';
import {Animated, Image, ImageRequireSource, StyleSheet, Text, View} from 'react-native';
import {thumbUrl} from '../api/hub';
import {Icon} from '../ui/Icon';
import {Tw, useTheme} from '../ui/theme';
import {backdrops, DriveAuth, useArt} from './art';
import {authImageSource} from './authImage';
import {tileColor} from './Card';
import {cardId, cardTitle, describe, DriveCard, Library, pageRows, pickIn, Places, Restore, Row, RowsPage, Taste} from './library';
import {LEFT, NEXT, PAGE, Rows} from './Rows';
import {usePlaces} from './usePlaces';
import {Session} from '../api/types';

const SETTLE_MS = 300;
// #0B0B0F twice in one picture, 480 x 270, so no steps show. Eased opacity: down the screen 0 to 1 between 22 and 72 %,
// and from the left 0.92 to 0.3 between 40 and 100 %: the words end at 69 % and have to be readable over a white picture.
const FADE = require('../../assets/theatre-fade.png');

/** A gradient picture stretched over what's under it (there is no gradient view here). */
export const Fade = ({source}: {source: ImageRequireSource}) => (
  <Image accessible={false} aria-hidden source={source} resizeMode="stretch" style={styles.fade} />
);

const FADE_MS = 250;
const SCREEN = 16 / 9;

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

/** One card's picture: its wide picture (or poster), else a frame of the film, else its tile colour. Fades in once there's something to show. */
function Layer({card, current, onShown}: {card: DriveCard; current: boolean; onShown: (card: DriveCard) => void}) {
  const {lanBase} = useContext(DriveAuth);
  const art = useArt(card);
  const [failed, setFailed] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [opacity] = useState(() => new Animated.Value(0));
  const pic = backdrops(lanBase, card, art).find(b => !failed.includes(b.url));
  const none = art !== undefined && !pic;
  const ready = loaded || none;
  useEffect(() => {
    if (ready) Animated.timing(opacity, {toValue: 1, duration: FADE_MS, useNativeDriver: true}).start(({finished}) => finished && onShown(card));
  }, [ready, opacity, onShown, card]);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, {opacity, backgroundColor: none ? tileColor(cardTitle(card)) : Tw.black}]}>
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
 * What fills the screen behind Home and a series: the card's picture, faded to black under the title and the rows. One full-size
 * picture is held at a time: the last card keeps only its small copy, until the next one has faded in over it.
 */
export function Backdrop({card, fade = FADE}: {card: DriveCard | null; fade?: ImageRequireSource}) {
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
      <Fade source={fade} />
    </View>
  );
}

type Props = {
  page: RowsPage;
  library: Library;
  taste: Taste;
  session: Session;
  restore: Restore | null;
  /** The card focus has settled on: the one to show behind it all. */
  onHero: (card: DriveCard) => void;
  onFocus: (at: Restore) => void;
  onOpen: (card: DriveCard, row: Row) => void;
  onHold: (places: Places) => (card: DriveCard, opener: 'hold' | 'menu') => void;
};

export function Home({page, library, taste, session, restore, onHero, onFocus, onOpen, onHold}: Props) {
  const s = useTheme();
  const places = usePlaces(session);
  const rows = useMemo(() => (places ? pageRows(page, library, places, taste) : []), [page, library, places, taste]);
  const [focused, setFocused] = useState(restore);
  // The words and the picture follow focus only once it settles, so moving along a row fetches nothing.
  const [settled, setSettled] = useState(restore);
  useEffect(() => {
    const t = setTimeout(() => setSettled(focused), SETTLE_MS);
    return () => clearTimeout(t);
  }, [focused]);
  const hero = useMemo(() => pickIn(rows, settled)?.card, [rows, settled]);
  // The same one while the focus moves, or every row would be drawn again.
  const hold = useMemo(() => onHold(places ?? {films: {}, series: {}}), [onHold, places]);
  useEffect(() => {
    if (hero) onHero(hero);
  }, [hero, onHero]);

  if (!library.plain.length && !library.series.length)
    return (
      <View style={styles.center}>
        <Icon name="film" size={40} color={s.muted} />
        <Text style={[styles.emptyTitle, {color: s.title}]}>No films yet</Text>
        <Text style={[styles.emptyBody, {color: s.muted}]}>Films and series added to the drive show here.</Text>
      </View>
    );
  if (!places || !hero) return null;

  const {title, info, about} = describe(hero, places);
  const rating = taste.ratings[cardId(hero)];
  return (
    <View style={styles.screen}>
      <View style={styles.hero}>
        <Text style={styles.heroTitle} numberOfLines={title.length > 26 ? 2 : 1}>
          {title}
        </Text>
        <Text style={styles.heroInfo} numberOfLines={1}>
          {info}
        </Text>
        {about ? (
          <Text style={styles.heroAbout} numberOfLines={3}>
            {about}
          </Text>
        ) : null}
        <View style={styles.hint}>
          {rating ? <Icon name={rating > 0 ? 'thumbs-up' : 'thumbs-down'} size={16} color={Tw.slate300} /> : null}
          <Text style={styles.hintText}>
            {hero.wanted ? 'Hold Select if this is not for you' : rating ? (rating > 0 ? 'You like this' : 'Not for you') : 'Hold Select to like or dislike'}
          </Text>
        </View>
      </View>
      <Rows
        rows={rows}
        places={places}
        restore={restore}
        onOpen={onOpen}
        onHold={hold}
        onFocus={(card, row) => {
          const at = {row: row.key, path: cardId(card), series: card.series?.id};
          setFocused(at);
          onFocus(at);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {backgroundColor: '#0B0B0F'},
  fade: {...StyleSheet.absoluteFillObject, width: '100%', height: '100%'},
  tall: {position: 'absolute', top: 0, left: 0, width: '100%'},
  screen: {flex: 1},
  hero: {height: 540 - PAGE - NEXT, paddingTop: 36, marginLeft: LEFT, width: 560, gap: 8},
  heroTitle: {color: Tw.white, fontSize: 40, lineHeight: 44, fontWeight: '800'},
  heroInfo: {color: Tw.slate300, fontSize: 17, lineHeight: 22},
  heroAbout: {color: Tw.slate200, fontSize: 17, lineHeight: 23},
  hint: {flexDirection: 'row', alignItems: 'center', gap: 8},
  hintText: {color: Tw.slate400, fontSize: 15, lineHeight: 20},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10},
  emptyTitle: {fontSize: 20, fontWeight: '600'},
  emptyBody: {fontSize: 16},
});
