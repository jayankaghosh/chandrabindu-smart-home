// A text file's first 64 KB, line by line; up and down scroll most of a screen. Port of TvDocument in TvDocument.kt.
import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, FlatList, StyleSheet, Text, View} from 'react-native';
import {fileUrl, requestText} from '../api/hub';
import {Session} from '../api/types';
import {useBack, useRemote} from '../tv/keys';
import {SAFE, Tw, useTheme} from '../ui/theme';
import {DriveEntry} from './titles';

type Props = {entry: DriveEntry; session: Session; onClose: () => void};

const SCROLL = 0.7;

export function TextViewer({entry, session, onClose}: Props) {
  const s = useTheme();
  const [lines, setLines] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(!session.lanBase);
  const list = useRef<FlatList<string>>(null);
  const at = useRef(0);
  const view = useRef(0);
  const total = useRef(0);

  useEffect(() => {
    if (!session.lanBase) return;
    let live = true;
    requestText(fileUrl(session.lanBase, entry.path), {token: session.token, range: 'bytes=0-65535'}).then(
      t => live && setLines(t.replace(/^\uFEFF/, '').split(/\r?\n/)),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [entry.path, session.lanBase, session.token]);

  useBack(() => {
    onClose();
    return true;
  }, true);
  useRemote(e => {
    if (e.action !== 0 || (e.type !== 'up' && e.type !== 'down')) return;
    const step = view.current * SCROLL * (e.type === 'down' ? 1 : -1);
    at.current = Math.min(Math.max(at.current + step, 0), Math.max(total.current - view.current, 0));
    list.current?.scrollToOffset({offset: at.current, animated: false});
  }, true);

  return (
    <View style={[styles.root, {backgroundColor: s.bg}]}>
      <Text style={[styles.name, {color: s.muted}]} numberOfLines={1}>
        {entry.name}
      </Text>
      {failed ? (
        <Text style={[styles.note, {color: Tw.rose400}]}>Couldn't open this file</Text>
      ) : !lines ? (
        <ActivityIndicator size="large" color={s.muted} style={styles.spinner} />
      ) : (
        <FlatList
          ref={list}
          style={styles.list}
          data={lines}
          keyExtractor={(_, i) => String(i)}
          renderItem={({item}) => <Text style={[styles.line, {color: s.text}]}>{item || ' '}</Text>}
          windowSize={3}
          initialNumToRender={6}
          maxToRenderPerBatch={4}
          onLayout={e => (view.current = e.nativeEvent.layout.height)}
          onContentSizeChange={(_, h) => (total.current = h)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, paddingHorizontal: SAFE.h, paddingVertical: SAFE.v, gap: 12},
  name: {fontSize: 18},
  list: {flex: 1},
  line: {fontSize: 20, lineHeight: 28},
  note: {fontSize: 20, paddingVertical: 16},
  spinner: {marginTop: 80},
});
