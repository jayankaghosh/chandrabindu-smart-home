// One photo, fit on black, with left and right to the row's neighbours. Port of TvImage in TvPlayer.kt.
// One Image at a time, so there is no list to window.
import React, {useState} from 'react';
import {ActivityIndicator, Image, StyleSheet, Text, View} from 'react-native';
import {fileUrl} from '../api/hub';
import {Session} from '../api/types';
import {createRepeatCounter, useBack, useRemote} from '../tv/keys';
import {SAFE, Tw} from '../ui/theme';
import {authImageSource} from './authImage';
import {DriveEntry} from './titles';

type Props = {row: DriveEntry[]; entry: DriveEntry; session: Session; onClose: () => void};

const STEP: Record<string, number> = {left: -1, skip_backward: -1, right: 1, skip_forward: 1};

export function PhotoViewer({row, entry, session, onClose}: Props) {
  const photos = React.useRef(row.filter(e => e.kind === 'image')).current;
  const [index, setIndex] = useState(Math.max(photos.findIndex(e => e.path === entry.path), 0));
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(!session.lanBase);
  const repeat = React.useRef(createRepeatCounter()).current;
  const photo = photos[index] ?? entry;

  useBack(() => {
    onClose();
    return true;
  }, true);
  useRemote(e => {
    if (e.action === 1) return repeat.up();
    const n = repeat.down(e.type);
    const next = index + (STEP[e.type] ?? 0);
    // First press only; none past the ends.
    if (n !== 0 || !STEP[e.type] || next < 0 || next >= photos.length) return;
    setIndex(next);
    setLoading(true);
    setFailed(!session.lanBase);
  }, true);

  return (
    <View style={styles.root}>
      {session.lanBase && !failed && (
        <Image
          key={photo.path}
          accessible={false}
          aria-hidden
          source={authImageSource(fileUrl(session.lanBase, photo.path), session.token)}
          resizeMode="contain"
          style={StyleSheet.absoluteFill}
          onLoad={() => setLoading(false)}
          onError={() => setFailed(true)}
        />
      )}
      {loading && !failed && <ActivityIndicator style={StyleSheet.absoluteFill} size="large" color={Tw.slate300} />}
      {failed && (
        <View style={styles.center}>
          <Text style={styles.note}>Couldn't open this photo</Text>
        </View>
      )}
      <Text style={styles.caption} numberOfLines={1}>
        {photo.name}  {index + 1} / {photos.length}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: '#000000'},
  center: {...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center'},
  note: {color: Tw.rose400, fontSize: 22},
  caption: {
    position: 'absolute',
    bottom: SAFE.v,
    alignSelf: 'center',
    color: Tw.white,
    fontSize: 18,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 16,
    overflow: 'hidden',
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
});
