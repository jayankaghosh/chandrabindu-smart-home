// One Drive card: a standing poster, or a lying picture with its words under it. Port of TvCard in TvLibrary.kt.
import React, {useContext, useState} from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import {Focusable} from '../ui/Focusable';
import {Icon, IconName} from '../ui/Icon';
import {Tw, useTheme} from '../ui/theme';
import {cardPictures, DriveAuth, useArt} from './art';
import {authImageSource} from './authImage';
import {cardTitle, DriveCard} from './library';
import {DriveKind} from './titles';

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



type Props = {
  ref?: React.Ref<any>;
  card: DriveCard;
  width: number;
  height: number;
  /** Under the picture, with the title. A standing poster has neither. */
  under?: string | null;
  /** 0 to 1: a thin line along the bottom of a part-watched card. */
  progress?: number | null;
  onPress: () => void;
  onHold?: (opener: 'hold' | 'menu') => void;
  onFocus?: () => void;
  preferred?: boolean;
};

export function Card({ref, card, width, height, under, progress, onPress, onHold, onFocus, preferred}: Props) {
  const s = useTheme();
  const {lanBase, token} = useContext(DriveAuth);
  const tall = height > width;
  const art = useArt(card);
  const [failed, setFailed] = useState<string[]>([]);
  const url = cardPictures(lanBase, card, tall, art).find(u => !failed.includes(u));
  const poster = !!url && !!art?.poster && url.includes(encodeURIComponent(art.poster));
  const {kind} = card.entry;
  const title = cardTitle(card);
  // A frame of the film, or a plain tile, doesn't say what it is; a poster does.
  const named = kind === 'video' ? tall && !!art && !poster : kind !== 'image' && (kind !== 'audio' || !url);
  return (
    <View style={{width}}>
      <Focusable ref={ref} label={under ? `${title}. ${under}` : title} onPress={onPress} onHold={onHold} onFocus={onFocus} preferred={preferred} radius={10}>
        <View style={[styles.pic, {height, backgroundColor: tileColor(title)}]}>
          {!url && (
            <View style={styles.tile}>
              <Icon name={card.series && !card.episode ? 'tv' : KIND_ICON[kind]} size={28} color="rgba(255,255,255,0.7)" />
            </View>
          )}
          {/* 404 when the file has none (the hub has no ffmpeg): the tile underneath stays. */}
          {url ? (
            <Image accessible={false} aria-hidden source={authImageSource(url, token)} resizeMode="cover" style={StyleSheet.absoluteFill} onError={() => setFailed(f => [...f, url])} />
          ) : null}
          {named ? (
            <Text style={[styles.name, url ? styles.onPicture : null]} numberOfLines={3}>
              {title}
            </Text>
          ) : null}
          {progress != null ? (
            <View style={styles.track}>
              <View style={[styles.done, {width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%`}]} />
            </View>
          ) : null}
        </View>
      </Focusable>
      {under != null ? (
        <>
          <Text style={[styles.title, {color: s.title}]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[styles.under, {color: s.muted}]} numberOfLines={1}>
            {under}
          </Text>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pic: {width: '100%', borderRadius: 10, overflow: 'hidden'},
  tile: {...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', paddingBottom: 24},
  name: {position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 8, paddingTop: 6, paddingBottom: 10, color: Tw.white, fontSize: 15, lineHeight: 18, fontWeight: '700', textAlign: 'center'},
  onPicture: {backgroundColor: 'rgba(5,5,9,0.72)'},
  track: {position: 'absolute', left: 8, right: 8, bottom: 7, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)'},
  done: {height: 4, borderRadius: 2, backgroundColor: '#4C94FF'},
  title: {fontSize: 16, lineHeight: 20, fontWeight: '600', marginTop: 8},
  under: {fontSize: 14, lineHeight: 18},
});
