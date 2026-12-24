// Home Drive on the TV, full screen and for watching only: a menu at the left edge, and one page at a time beside it.
// Back goes to Home, then to the menu, then to the launcher. Always dark. Port of TvDrive.kt.
import React, {useCallback, useMemo, useRef, useState} from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {Session} from '../api/types';
import {driveBack} from '../tv/nav';
import {useBack} from '../tv/keys';
import {Button} from '../ui/Button';
import {lastFocused} from '../ui/Focusable';
import {Icon} from '../ui/Icon';
import {dark, ThemeContext, Tw, VideoActiveContext} from '../ui/theme';
import {useToast} from '../ui/Toast';
import {DriveAuth} from './art';
import {AudioPlayer} from './AudioPlayer';
import {CardMenu} from './CardMenu';
import {COVERS, FRAMES, GridPage, PICTURES, POSTERS} from './Grid';
import {Backdrop, Home} from './Home';
import {cardId, DriveCard, fileCards, filesOf, Restore, seriesCards} from './library';
import {PhotoViewer} from './PhotoViewer';
import {Search} from './Search';
import {Episode, Series} from './series';
import {SeriesScreen} from './SeriesScreen';
import {MenuItem, Page, SideMenu} from './SideMenu';
import {TextViewer} from './TextViewer';
import {DriveEntry, nextInRow, titleOf} from './titles';
import {LAN_ONLY, Opened, openWith, useDrive, useTaste} from './useDrive';
import {usePlaces} from './usePlaces';
import {VideoPlayer} from './VideoPlayer';

type Drive = ReturnType<typeof useDrive>;
/** What is open over the page. `from` is the card it came from, which gets the focus back. */
type Over =
  | {kind: 'video'; opened: Opened; from: Restore}
  | {kind: 'file'; entry: DriveEntry; row: DriveEntry[]; from: Restore}
  | {kind: 'series'; series: Series; playNow?: Episode; from: Restore};

const filmTitle = (e: DriveEntry) => ({name: titleOf(e), description: e.description});
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Every page there is something to show on. */
export function menuItems(d: Drive): MenuItem[] {
  const items: (MenuItem | false)[] = [
    {key: 'search', label: 'Search', icon: 'search'},
    {key: 'home', label: 'Home', icon: 'house'},
    d.library.plain.length > 0 && {key: 'films', label: 'Films', icon: 'film'},
    d.library.series.length > 0 && {key: 'series', label: 'Series', icon: 'tv'},
    d.library.others.length > 0 && {key: 'videos', label: 'Videos', icon: 'video'},
    d.image.length > 0 && {key: 'photos', label: 'Photos', icon: 'image'},
    d.audio.length > 0 && {key: 'music', label: 'Music', icon: 'music'},
    d.text.length > 0 && {key: 'files', label: 'Text files', icon: 'file-text'},
    {key: 'control', label: 'Home Control', icon: 'lightbulb'},
  ];
  return items.filter(i => i !== false);
}

type Props = {session: Session; refreshLan: () => void; onHome: () => void; onExit: () => void};

export function DriveScreen({session, refreshLan, onHome, onExit}: Props) {
  const {lanBase, token, hubId, username} = session;
  const toast = useToast();
  const drive = useDrive(lanBase, token, refreshLan);
  const {taste, rate} = useTaste(lanBase, token);
  const [page, setPage] = useState<Page>('home');
  // A new visit mounts the page again, so its first card takes the focus.
  const [visit, setVisit] = useState(0);
  const [q, setQ] = useState('');
  const [over, setOver] = useState<Over | null>(null);
  const [held, setHeld] = useState<{card: DriveCard; opener: 'hold' | 'menu'; from: any} | null>(null);
  const [restore, setRestore] = useState<Restore | null>(null);
  const [hero, setHero] = useState<DriveCard | null>(null);
  const homeAt = useRef<Restore | null>(null);
  const inMenu = useRef(false);
  const menu = useRef<{focus: () => void}>(null);
  const items = useMemo(() => menuItems(drive), [drive]);
  const auth = useMemo(() => ({lanBase, token}), [lanBase, token]);
  const ready = drive.status === 'ready';

  const show = (p: Page) => {
    setPage(p);
    setRestore(p === 'home' ? homeAt.current : null);
    setVisit(v => v + 1);
    if (p === 'search') setQ('');
  };
  useBack(() => {
    // Nothing to move the focus to while the drive loads.
    const to = ready ? driveBack(inMenu.current, page === 'home') : 'toLauncher';
    if (to === 'toMenu') menu.current?.focus();
    else if (to === 'toDriveHome') show('home');
    else onExit();
    return true;
  }, !over && !held);

  /** `row` is what the players move through, `key` where the card is. */
  const open = (card: DriveCard, row: DriveEntry[], key: string) => {
    const {entry, series, episode} = card;
    const from = {row: key, path: cardId(card), series: series?.id};
    if (card.wanted) toast('Not on the drive yet');
    else if (series) setOver({kind: 'series', series, playNow: episode, from});
    else if (entry.kind === 'video') {
      const opened = openWith(entry, row, lanBase);
      if (opened) setOver({kind: 'video', opened, from});
      else toast(LAN_ONLY);
    } else if (lanBase) setOver({kind: 'file', entry, row, from});
    else toast(LAN_ONLY);
  };
  const close = (at: Restore) => {
    setRestore(at);
    setOver(null);
  };

  const hold = (card: DriveCard, opener: 'hold' | 'menu') => {
    // Someone's own videos are nothing to suggest from.
    if (card.entry.kind === 'video' && !drive.library.others.includes(card.entry)) setHeld({card, opener, from: lastFocused.current});
  };
  const unhold = () => {
    const from = held?.from;
    setHeld(null);
    setTimeout(() => from?.requestTVFocus?.(), 60);
  };
  const onRate = useCallback(
    (id: string, rating: 1 | -1 | 0) => {
      rate(id, rating).then(
        () => toast(rating > 0 ? 'Liked' : rating < 0 ? 'You will see less like this' : 'Taken back'),
        () => toast("That couldn't be saved. Try again."),
      );
    },
    [rate, toast],
  );

  const cardMenu = held ? (
    <CardMenu
      card={held.card}
      opener={held.opener}
      rating={taste.ratings[cardId(held.card)]}
      onClose={unhold}
      onRate={r => {
        onRate(cardId(held.card), r);
        unhold();
      }}
      onOpen={() => {
        setHeld(null);
        open(held.card, [held.card.entry], page === 'home' ? homeAt.current?.row ?? '' : page);
      }}
    />
  ) : null;

  const pageCards = useMemo((): DriveCard[] => {
    if (page === 'films') return fileCards([...drive.library.plain].sort((a, b) => (titleOf(a).toLowerCase() < titleOf(b).toLowerCase() ? -1 : 1)));
    if (page === 'series') return seriesCards(drive.library.series);
    if (page === 'videos') return fileCards([...drive.library.others].sort((a, b) => b.mtime - a.mtime));
    if (page === 'photos') return fileCards(drive.image);
    if (page === 'music') return fileCards(drive.audio);
    return page === 'files' ? fileCards(drive.text) : [];
  }, [page, drive]);

  const content = () => {
    if (over?.kind === 'series')
      return <SeriesScreen series={over.series} playNow={over.playNow} session={session} ratings={taste.ratings} onRate={onRate} onClose={() => close(over.from)} />;
    if (over?.kind === 'file') {
      const {entry, row, from} = over;
      const props = {row, entry, session, onClose: () => close(from)};
      if (entry.kind === 'audio') return <AudioPlayer {...props} />;
      return entry.kind === 'image' ? <PhotoViewer {...props} /> : <TextViewer entry={entry} session={session} onClose={props.onClose} />;
    }
    if (over) {
      const {opened, from} = over;
      return (
        <VideoActiveContext.Provider value={true}>
          <VideoPlayer
            {...opened}
            token={token}
            hubId={hubId}
            username={username}
            startAtMs={null}
            title={filmTitle(opened.entry)}
            onNext={e => {
              const n = nextInRow(opened.row, e.path);
              return n ? {entry: n, title: filmTitle(n), startAtMs: null} : null;
            }}
            onClose={last => close({row: from.row, path: last.path})}
          />
        </VideoActiveContext.Provider>
      );
    }
    if (drive.status === 'waiting' || drive.status === 'loading') return <ActivityIndicator size="large" color={Tw.slate400} style={styles.fill} />;
    if (drive.error)
      return (
        <View style={styles.center}>
          <Icon name={drive.error.kind === 'lanOnly' ? 'wifi-off' : 'hard-drive'} size={40} color={Tw.slate400} />
          <Text style={[styles.note, drive.error.kind === 'other' && styles.bad]}>{drive.error.message}</Text>
          <Button label="Retry" icon="refresh-cw" ghost preferred onPress={drive.retry} />
        </View>
      );
    return (
      <>
        {page === 'home' ? (
          <>
            <Backdrop card={hero} />
            <Home
              key={visit}
              library={drive.library}
              taste={taste}
              hubId={hubId}
              username={username}
              restore={restore}
              onHero={setHero}
              onFocus={at => (homeAt.current = at)}
              onOpen={(card, row) => open(card, filesOf(row.cards), row.key)}
              onHold={hold}
            />
          </>
        ) : (
          <Listed key={visit} hubId={hubId} username={username}>
            {places =>
              page === 'search' ? (
                <Search q={q} onQ={setQ} drive={drive} places={places} start={restore?.path ?? null} onOpen={(c, cards) => open(c, filesOf(cards), page)} onHold={hold} />
              ) : (
                <GridPage
                  title={items.find(i => i.key === page)!.label}
                  count={page === 'series' ? `${pageCards.length} series` : count(pageCards.length, {films: 'film', videos: 'video', photos: 'photo', music: 'song', files: 'file'}[page])}
                  told={page === 'films' || page === 'series'}
                  cards={pageCards}
                  shape={page === 'videos' ? FRAMES : page === 'photos' || page === 'files' ? PICTURES : page === 'music' ? COVERS : POSTERS}
                  places={places}
                  start={restore?.path ?? null}
                  onOpen={c => open(c, filesOf(pageCards), page)}
                  onHold={hold}
                />
              )
            }
          </Listed>
        )}
        <SideMenu
          ref={menu}
          items={items}
          page={page}
          onFocused={on => (inMenu.current = on)}
          onPick={key => (key === 'control' ? onHome() : show(key))}
        />
        {cardMenu}
      </>
    );
  };

  return (
    <DriveAuth.Provider value={auth}>
      <ThemeContext.Provider value={dark}>
        {/* A film is drawn behind the app, so nothing may be painted over it. */}
        <View style={[styles.fill, !over && styles.screen]}>{content()}</View>
      </ThemeContext.Provider>
    </DriveAuth.Provider>
  );
}

/** A page once the saved places are in. */
function Listed({hubId, username, children}: {hubId: string; username: string; children: (places: NonNullable<ReturnType<typeof usePlaces>>) => React.ReactNode}) {
  const places = usePlaces(hubId, username);
  return places ? children(places) : null;
}

const styles = StyleSheet.create({
  fill: {flex: 1},
  screen: {backgroundColor: dark.bg},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16},
  note: {color: Tw.slate400, fontSize: 18, paddingVertical: 16, textAlign: 'center'},
  bad: {color: Tw.rose400},
});
