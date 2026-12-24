// Home Drive on the TV, full screen and for watching only: the top bar, then Library rows or Theatre (or one search's results).
// Back closes the search, then clears it, then goes up to the top bar, then to the launcher. Port of TvDrive.kt.
import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {get, set} from '../api/storage';
import {Session} from '../api/types';
import {Field} from '../session/Field';
import {driveBack} from '../tv/nav';
import {useBack} from '../tv/keys';
import {Button} from '../ui/Button';
import {Focusable} from '../ui/Focusable';
import {Icon} from '../ui/Icon';
import {dark, SAFE, ThemeContext, Tw, useTheme, VideoActiveContext} from '../ui/theme';
import {useToast} from '../ui/Toast';
import {DriveAuth} from './Card';
import {Library} from './Library';
import {Series} from './series';
import {SeriesScreen} from './SeriesScreen';
import {Theatre, TheatreBackdrop} from './Theatre';
import {cleanTitle, DriveEntry, nextInRow} from './titles';
import {DriveCard, driveError, filesOf, LAN_ONLY, libraryRows, Opened, openWith, Restore, Row, useDrive} from './useDrive';
import {AudioPlayer} from './AudioPlayer';
import {PhotoViewer} from './PhotoViewer';
import {TextViewer} from './TextViewer';
import {VideoPlayer} from './VideoPlayer';

type Mode = 'library' | 'theatre';
type Playing = Opened & {rowKey: string};
type Viewing = {entry: DriveEntry; row: DriveEntry[]; rowKey: string};

const filmTitle = (e: DriveEntry) => ({name: cleanTitle(e.name), description: e.description});
const ELSEWHERE = 'Open this file on your phone or the web app';

type Props = {session: Session; refreshLan: () => void; onHome: () => void; onExit: () => void};

export function DriveScreen({session, refreshLan, onHome, onExit}: Props) {
  const chosen = useTheme();
  const toast = useToast();
  const drive = useDrive(session.lanBase, session.token, refreshLan);
  const [mode, setMode] = useState<Mode>('theatre');
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [results, setResults] = useState<DriveEntry[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [viewing, setViewing] = useState<Viewing | null>(null);
  const [openSeries, setOpenSeries] = useState<{series: Series; rowKey: string} | null>(null);
  const [restore, setRestore] = useState<Restore | null>(null);
  const [topFocused, setTopFocused] = useState(false);
  const [hero, setHero] = useState<DriveCard | null>(null);
  // Theatre is on show, not Library or a search's results. It fades to black, so it's dark in either theme.
  const theatre = mode === 'theatre' && !dq;
  const s = theatre ? dark : chosen;
  const modeButton = useRef<any>(null);
  const searchButton = useRef<any>(null);
  const wasSearching = useRef(false);

  useEffect(() => {
    get('drive-mode').then(m => m === 'library' && setMode('library'));
  }, []);

  const {search} = drive;
  const lan = !!session.lanBase;
  useEffect(() => {
    // A new query never shows the last one's results or error.
    setResults(null);
    setSearchError(null);
    if (!dq || !lan) return;
    let live = true;
    search(dq).then(
      r => live && setResults(r),
      e => live && setSearchError(driveError(e).message),
    );
    return () => {
      live = false;
    };
  }, [dq, lan, search]);

  // Used once, just after the player closes: a Library mounted later (a search, a mode change) starts at its first card.
  useEffect(() => {
    if (!restore) return;
    const t = setTimeout(() => setRestore(null), 1000);
    return () => clearTimeout(t);
  }, [restore]);

  // The field leaves with the focus: give it to the Search button (a search's results then take it).
  useEffect(() => {
    if (wasSearching.current && !searching) searchButton.current?.requestTVFocus?.();
    wasSearching.current = searching;
  }, [searching]);

  useBack(() => {
    switch (driveBack(searching, !!dq, topFocused)) {
      case 'closeSearch':
        setSearching(false);
        break;
      case 'clearQuery':
        setQ('');
        setDq('');
        break;
      case 'toTop':
        modeButton.current?.requestTVFocus?.();
        break;
      case 'toLauncher':
        onExit();
    }
    return true;
  }, !playing && !openSeries && !viewing);

  const pickMode = (m: Mode) => {
    setMode(m);
    setRestore(null);
    set('drive-mode', m);
    setQ('');
    setDq('');
  };

  const play = (entry: DriveEntry, row: DriveEntry[], rowKey: string) => {
    const o = openWith(entry, row, session.lanBase);
    if (o) setPlaying({...o, rowKey});
    else toast(LAN_ONLY);
  };
  const openEntry = (e: DriveEntry, row: Row) => {
    if (e.kind === 'video') play(e, filesOf(row), row.key);
    else if (e.kind === 'audio' || e.kind === 'image' || e.kind === 'text') {
      if (session.lanBase) setViewing({entry: e, row: filesOf(row), rowKey: row.key});
      else toast(LAN_ONLY);
    } else toast(ELSEWHERE);
  };
  const showSeries = (sr: Series, row: Row) => setOpenSeries({series: sr, rowKey: row.key});
  const auth = {lanBase: session.lanBase, token: session.token};

  if (openSeries) {
    const o = openSeries;
    return (
      <DriveAuth.Provider value={auth}>
        <SeriesScreen
          series={o.series}
          session={session}
          onClose={() => {
            setRestore({row: o.rowKey, path: o.series.id});
            setOpenSeries(null);
          }}
        />
      </DriveAuth.Provider>
    );
  }

  if (viewing) {
    const v = viewing;
    const close = () => {
      setRestore({row: v.rowKey, path: v.entry.path});
      setViewing(null);
    };
    if (v.entry.kind === 'audio') return <AudioPlayer row={v.row} entry={v.entry} session={session} onClose={close} />;
    if (v.entry.kind === 'image') return <PhotoViewer row={v.row} entry={v.entry} session={session} onClose={close} />;
    return <TextViewer entry={v.entry} session={session} onClose={close} />;
  }

  if (playing) {
    const p = playing;
    return (
      <VideoActiveContext.Provider value={true}>
        <VideoPlayer
          entry={p.entry}
          row={p.row}
          lanBase={p.lanBase}
          token={session.token}
          hubId={session.hubId}
          username={session.username}
          startAtMs={null}
          title={filmTitle(p.entry)}
          onNext={e => {
            const n = nextInRow(p.row, e.path);
            return n ? {entry: n, title: filmTitle(n), startAtMs: null} : null;
          }}
          onClose={last => {
            setRestore({row: p.rowKey, path: last.path});
            setPlaying(null);
          }}
        />
      </VideoActiveContext.Provider>
    );
  }

  const topFocus = {onFocus: () => setTopFocused(true), onBlur: () => setTopFocused(false)};
  const body = () => {
    if (drive.status === 'waiting' || drive.status === 'loading') return <ActivityIndicator size="large" color={s.muted} style={styles.spinner} />;
    if (drive.status === 'error') {
      const e = drive.error!;
      return (
        <View style={styles.center}>
          {e.kind === 'other' ? (
            <Text style={[styles.note, {color: Tw.rose400}]}>{e.message}</Text>
          ) : (
            <>
              <Icon name={e.kind === 'lanOnly' ? 'wifi-off' : 'hard-drive'} size={40} color={s.muted} />
              <Text style={[styles.note, {color: s.muted}]}>{e.message}</Text>
            </>
          )}
          <Button label="Retry" icon="refresh-cw" ghost preferred onPress={drive.retry} />
        </View>
      );
    }
    if (dq) {
      if (results)
        return results.length ? (
          <Library key={dq} rows={libraryRows(k => results.filter(r => r.kind === k))} restore={restore} onOpen={openEntry} onSeries={showSeries} />
        ) : (
          <Text style={[styles.note, {color: s.muted}]}>Nothing found</Text>
        );
      if (searchError) return <Text style={[styles.note, {color: Tw.rose400}]}>{searchError}</Text>;
      return <ActivityIndicator size="large" color={s.muted} style={styles.spinner} />;
    }
    if (theatre)
      return (
        <Theatre
          drive={drive}
          hubId={session.hubId}
          username={session.username}
          restore={restore}
          onHero={setHero}
          onOpen={openEntry}
          onOpenSeries={showSeries}
        />
      );
    return <Library rows={libraryRows(k => drive.byKind[k], drive.series)} restore={restore} onOpen={openEntry} onSeries={showSeries} />;
  };

  return (
    <DriveAuth.Provider value={auth}>
      <ThemeContext.Provider value={s}>
        <View style={[styles.screen, {backgroundColor: s.bg}]}>
          {theatre ? <TheatreBackdrop card={hero} /> : null}
          <View style={[styles.top, styles.sides]}>
            <Text style={[styles.h1, {color: s.title}]}>Drive</Text>
            <View style={[styles.segments, {backgroundColor: s.glassBg, borderColor: s.glassBorder}]}>
              {(['library', 'theatre'] as Mode[]).map(m => {
                const active = m === mode;
                return (
                  <Focusable
                    key={m}
                    ref={active ? modeButton : undefined}
                    label={m === 'library' ? 'Library' : 'Theatre'}
                    radius={12}
                    scale={1}
                    style={[styles.segment, active && {backgroundColor: s.primaryBg}]}
                    onPress={() => pickMode(m)}
                    {...topFocus}>
                    <Text style={[styles.segmentText, {color: active ? s.primaryFg : s.dark ? Tw.slate300 : Tw.slate700}]}>
                      {m === 'library' ? 'Library' : 'Theatre'}
                    </Text>
                  </Focusable>
                );
              })}
            </View>
            {searching ? (
              <Field
                autoFocus
                value={q}
                onChangeText={setQ}
                placeholder="Search the drive"
                returnKeyType="go"
                onSubmitEditing={() => {
                  setSearching(false);
                  setDq(q.trim());
                }}
                style={styles.field}
                {...topFocus}
              />
            ) : (
              <>
                <Button ref={searchButton} label={dq ? `“${dq}”` : 'Search'} icon="search" ghost onPress={() => setSearching(true)} {...topFocus} />
                <View style={styles.spacer} />
              </>
            )}
            <Button label="Home Control" icon="house" ghost onPress={onHome} {...topFocus} />
          </View>
          {/* Theatre's rows run to the screen's edges, so it keeps its own sides clear. */}
          <View style={[styles.body, !theatre && styles.sides]}>{body()}</View>
        </View>
      </ThemeContext.Provider>
    </DriveAuth.Provider>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, paddingVertical: SAFE.v, gap: 18},
  sides: {paddingHorizontal: SAFE.h},
  top: {flexDirection: 'row', alignItems: 'center', gap: 16},
  h1: {fontSize: 32, fontWeight: '600'},
  segments: {width: 300, flexDirection: 'row', gap: 4, padding: 4, borderRadius: 16, borderWidth: 1},
  segment: {flex: 1, alignItems: 'center', paddingVertical: 9},
  segmentText: {fontSize: 15, fontWeight: '600'},
  field: {flex: 1, fontSize: 18, paddingVertical: 8},
  spacer: {flex: 1},
  body: {flex: 1},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16},
  note: {fontSize: 18, paddingVertical: 16, textAlign: 'center'},
  spinner: {marginTop: 80},
});
