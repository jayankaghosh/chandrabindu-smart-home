// One drive card: a poster or thumbnail (or a coloured tile) that grows on focus, the cleaned title below. Port of TvCard in TvLibrary.kt.
import React, {createContext, useContext, useEffect, useState} from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import {fileUrl, thumbUrl} from '../api/hub';
import {Focusable} from '../ui/Focusable';
import {Icon, IconName} from '../ui/Icon';
import {Tw, useTheme} from '../ui/theme';
import {authImageSource} from './authImage';
import {pickPicture} from './picture';
import {artwork, DriveEntry, DriveKind} from './titles';
import {loadFolder} from './useFolder';

/** Where cards fetch their pictures: Drive's LAN address (null off the home Wi-Fi) and the session token. */
export const DriveAuth = createContext<{lanBase: string | null; token: string}>({lanBase: null, token: ''});

const PALETTE = ['#4F46E5', '#0369A1', '#059669', '#E11D48', '#B45309', '#7C3AED', '#14B8A6', '#C026D3'];

/** The tile colour when there's no picture: the same title always gets the same colour (Java's String.hashCode, floor mod 8). */
export function tileColor(title: string): string {
  let h = 0;
  for (let i = 0; i < title.length; i++) h = (Math.imul(31, h) + title.charCodeAt(i)) | 0;
  return PALETTE[((h % 8) + 8) % 8];
}

const KIND_ICON: Record<DriveKind, IconName> = {
  folder: 'folder',
  image: 'image',
  video: 'film',
  audio: 'music',
  pdf: 'file-text',
  text: 'file-text',
  other: 'file',
};

export const cardWidth = (kind: DriveKind) => (kind === 'audio' ? 150 : 220);

type Art = ReturnType<typeof artwork>;

/**
 * The artwork beside a video, or with `name` '' a series folder's own (poster.jpg, fanart.jpg). Undefined while the
 * folder loads, null without Drive or with no `folder`. A failed listing counts as no artwork.
 */
export function useArt(folder: string | null, name: string): Art | null | undefined {
  const {lanBase, token} = useContext(DriveAuth);
  const [art, setArt] = useState<Art | undefined>(undefined);
  useEffect(() => {
    if (!lanBase || folder === null) return;
    let live = true;
    setArt(undefined);
    // A flattened listing can hold deeper shared items; only siblings count.
    loadFolder(lanBase, token, folder).then(
      list => live && setArt(artwork(name, list.filter(f => f.parent === folder))),
      () => live && setArt({}),
    );
    return () => {
      live = false;
    };
  }, [lanBase, token, folder, name]);
  return lanBase && folder !== null ? art : null;
}

/**
 * What to try, best first: a video's poster from its folder (poster.png, "Movie-poster.jpg") or `artFolder`, as the hub's small
 * copy and then the file, else the hub's thumbnail. Empty for kinds with no picture.
 */
function usePictures(e: DriveEntry, artFolder?: string): string[] {
  const {lanBase} = useContext(DriveAuth);
  const thumb = lanBase && ['video', 'image', 'audio'].includes(e.kind) ? thumbUrl(lanBase, e.path) : null;
  const art = useArt(e.kind === 'video' ? artFolder ?? e.parent : null, artFolder === undefined ? e.name : '');
  const poster = art?.poster && lanBase ? art.poster.path : null;
  const url = pickPicture(e.kind, thumb, art === undefined ? undefined : poster && thumbUrl(lanBase!, poster));
  return [...(url ? [url] : []), ...(poster ? [fileUrl(lanBase!, poster)] : [])];
}

type Props = {
  entry: DriveEntry;
  title: string;
  subtitle?: string;
  /** 0 to 1: a thin line along the bottom of a part-watched card, above the badge if there is one. */
  progress?: number | null;
  badge?: string;
  /** A series card: the poster comes from the series folder, not the episode's. */
  artFolder?: string;
  onPress: () => void;
  onFocus?: () => void;
  preferred?: boolean;
};

export function Card({entry, title, subtitle, progress, badge, artFolder, onPress, onFocus, preferred}: Props) {
  const s = useTheme();
  const {token} = useContext(DriveAuth);
  const [failed, setFailed] = useState<string[]>([]);
  const url = usePictures(entry, artFolder).find(u => !failed.includes(u));
  const width = cardWidth(entry.kind);
  return (
    <View style={{width}}>
      <Focusable label={title} onPress={onPress} onFocus={onFocus} preferred={preferred} radius={12}>
        <View style={[styles.pic, {aspectRatio: entry.kind === 'audio' ? 1 : 16 / 9, backgroundColor: tileColor(title)}]}>
          <View style={styles.tile}>
            <Icon name={KIND_ICON[entry.kind]} size={28} color="rgba(255,255,255,0.7)" />
            <Text style={styles.tileText} numberOfLines={2}>
              {title}
            </Text>
          </View>
          {/* 404 when the file has none (the hub has no ffmpeg): the tile underneath stays. */}
          {url ? (
            <Image accessible={false} aria-hidden source={authImageSource(url, token)} resizeMode="cover" style={StyleSheet.absoluteFill} onError={() => setFailed(f => [...f, url])} />
          ) : null}
          {badge ? <Text style={styles.badge}>{badge}</Text> : null}
          {progress != null ? (
            <View style={[styles.track, !!badge && styles.aboveBadge]}>
              <View style={[styles.done, {width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%`}]} />
            </View>
          ) : null}
        </View>
      </Focusable>
      <Text style={[styles.title, {color: s.title}]} numberOfLines={1}>
        {title}
      </Text>
      {subtitle ? (
        <Text style={[styles.subtitle, {color: s.muted}]} numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pic: {width: '100%', borderRadius: 12, overflow: 'hidden'},
  tile: {...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12},
  tileText: {color: Tw.white, fontSize: 15, fontWeight: '600', textAlign: 'center'},
  badge: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    color: Tw.white,
    fontSize: 13,
    fontWeight: '600',
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 8,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  track: {position: 'absolute', left: 8, right: 8, bottom: 8, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)'},
  aboveBadge: {bottom: 36},
  done: {height: 4, borderRadius: 2, backgroundColor: '#0EA5E9'},
  title: {fontSize: 16, fontWeight: '500', marginTop: 8},
  subtitle: {fontSize: 14, marginTop: 2},
});
