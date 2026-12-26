// Home Drive on the TV, its films and series, full screen and for watching only: a menu at the left edge, and one page at a time beside it.
// Back goes to Home, then to the menu, then to the launcher. Always dark. Port of TvDrive.kt.
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ActivityIndicator, AppState, StyleSheet, Text, View} from 'react-native';
import {Session} from '../api/types';
import {driveBack} from '../tv/nav';
import {useBack} from '../tv/keys';
import {Button} from '../ui/Button';
import {lastFocused} from '../ui/Focusable';
import {Icon} from '../ui/Icon';
import {dark, ThemeContext, Tw, VideoActiveContext} from '../ui/theme';
import {useToast} from '../ui/Toast';
import {DriveAuth} from './art';
import {CardMenu} from './CardMenu';
import {Backdrop, Home} from './Home';
import {cardId, DriveCard, filesOf, forget, isContinuing, Places, Restore} from './library';
import {Search} from './Search';
import {Episode, Series} from './series';
import {SeriesScreen} from './SeriesScreen';
import {MenuItem, Page, SideMenu} from './SideMenu';
import {DriveEntry, nextInRow, titleOf} from './titles';
import {LAN_ONLY, Opened, openWith, useDrive, useTaste} from './useDrive';
import {places as shared, usePlaces} from './usePlaces';
import {VideoPlayer} from './VideoPlayer';

type Drive = ReturnType<typeof useDrive>;
/** What is open over the page. `from` is the card it came from, which gets the focus back. */
type Over =
  | {kind: 'video'; opened: Opened; from: Restore}
  | {kind: 'series'; series: Series; playNow?: Episode; from: Restore};

const filmTitle = (e: DriveEntry) => ({name: titleOf(e), description: e.description});

/** Every page there is something to show on. */
export function menuItems(d: Drive): MenuItem[] {
  const items: (MenuItem | false)[] = [
    {key: 'search', label: 'Search', icon: 'search'},
    {key: 'home', label: 'Home', icon: 'house'},
    d.library.plain.length > 0 && {key: 'films', label: 'Films', icon: 'film'},
    d.library.series.length > 0 && {key: 'series', label: 'Series', icon: 'tv'},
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
  const [held, setHeld] = useState<{card: DriveCard; opener: 'hold' | 'menu'; places: Places; from: any} | null>(null);
  const [restore, setRestore] = useState<Restore | null>(null);
  const [hero, setHero] = useState<DriveCard | null>(null);
  const homeAt = useRef<Restore | null>(null);
  /** The card in focus on a page with rows. */
  const at = useRef<Restore | null>(null);
  const inMenu = useRef(false);
  const menu = useRef<{focus: () => void}>(null);
  const items = useMemo(() => menuItems(drive), [drive]);
  const auth = useMemo(() => ({lanBase, token}), [lanBase, token]);
  const hasRows = page !== 'search';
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

  // Back in the app after a while: something may have been watched on another device meanwhile.
  const again = useRef(() => {});
  again.current = () => {
    if (!ready || !hasRows || over || held || inMenu.current) return;
    setRestore(at.current);
    setVisit(v => v + 1);
  };
  useEffect(() => {
    let away = false;
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active' && away) again.current();
      away = s !== 'active';
    });
    return () => sub.remove();
  }, []);

  /** `row` is what the players move through, `key` where the card is. */
  const open = (card: DriveCard, row: DriveEntry[], key: string) => {
    const {entry, series, episode} = card;
    const from = {row: key, path: cardId(card), series: series?.id};
    if (card.wanted) toast('Not on the drive yet');
    else if (series) setOver({kind: 'series', series, playNow: episode, from});
    else {
      const opened = openWith(entry, row, lanBase);
      if (opened) setOver({kind: 'video', opened, from});
      else toast(LAN_ONLY);
    }
  };
  const close = (at: Restore) => {
    setRestore(at);
    setOver(null);
  };

  const hold = (places: Places) => (card: DriveCard, opener: 'hold' | 'menu') => setHeld({card, opener, places, from: lastFocused.current});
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

  const onForget = ({card, places}: NonNullable<typeof held>) => {
    setHeld(null);
    shared.saveAll(session, forget(card, places, Date.now())).then(() => {
      toast('Removed from Continue watching');
      // The page is read again, which also tells the hub at once.
      if (hasRows) setRestore(at.current);
      setVisit(v => v + 1);
    });
  };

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
      onForget={isContinuing(held.card, held.places) ? () => onForget(held) : undefined}
      onOpen={() => {
        setHeld(null);
        open(held.card, [held.card.entry], hasRows ? at.current?.row ?? '' : page);
      }}
    />
  ) : null;

  const content = () => {
    if (over?.kind === 'series')
      return <SeriesScreen series={over.series} playNow={over.playNow} session={session} ratings={taste.ratings} onRate={onRate} onClose={() => close(over.from)} />;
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
            rateId={e => e.path}
            ratings={taste.ratings}
            onRate={onRate}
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
        {hasRows ? (
          <>
            <Backdrop card={hero} />
            <Home
              key={visit}
              page={page}
              library={drive.library}
              taste={taste}
              session={session}
              restore={restore}
              onHero={setHero}
              onFocus={a => {
                at.current = a;
                if (page === 'home') homeAt.current = a;
              }}
              onOpen={(card, row) => open(card, filesOf(row.cards), row.key)}
              onHold={hold}
            />
          </>
        ) : (
          <Listed key={visit} session={session}>
            {places => <Search q={q} onQ={setQ} drive={drive} places={places} start={restore?.path ?? null} onOpen={(c, cards) => open(c, filesOf(cards), page)} onHold={hold(places)} />}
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
function Listed({session, children}: {session: Session; children: (places: NonNullable<ReturnType<typeof usePlaces>>) => React.ReactNode}) {
  const places = usePlaces(session);
  return places ? children(places) : null;
}

const styles = StyleSheet.create({
  fill: {flex: 1},
  screen: {backgroundColor: dark.bg},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16},
  note: {color: Tw.slate400, fontSize: 18, paddingVertical: 16, textAlign: 'center'},
  bad: {color: Tw.rose400},
});
