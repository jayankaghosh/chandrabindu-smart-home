// What must be agreed to before a film starts, one question after another. The hub says what to ask (data/confirmations.json).
import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Image, ScrollView, StyleSheet, Text, View} from 'react-native';
import {request} from '../api/hub';
import {useBack} from '../tv/keys';
import {dark, ThemeContext, Tw} from '../ui/theme';
import {authImageSource} from './authImage';
import {askUrl, Block, CONFIRM, Confirmation, pending} from './confirm';
import {ACCENT, Ask} from './PlayerParts';

const SIZES = {large: 24, normal: 18, small: 14};

/** A picture `width` wide, as tall as its shape asks. */
function Picture({block, lanBase, token}: {block: Extract<Block, {type: 'image'}>; lanBase: string; token: string}) {
  const [ratio, setRatio] = useState(1);
  return (
    <Image
      accessibilityLabel={block.alt}
      source={authImageSource(lanBase + block.src, token)}
      onLoad={e => {
        const {width, height} = e.nativeEvent?.source ?? {};
        if (width && height) setRatio(width / height);
      }}
      resizeMode="contain"
      style={{width: block.width, height: block.width / ratio, alignSelf: block.align === 'center' ? 'center' : 'flex-start'}}
    />
  );
}

const Message = ({blocks, ...source}: {blocks: Block[]; lanBase: string; token: string}) => (
  <ScrollView style={styles.message} contentContainerStyle={styles.blocks} showsVerticalScrollIndicator={false}>
    {blocks.map((b, i) =>
      b.type === 'image' ? (
        <Picture key={i} block={b} {...source} />
      ) : (
        <Text key={i} style={[styles.text, b.size === 'large' && styles.large, {fontSize: SIZES[b.size], lineHeight: Math.round(SIZES[b.size] * 1.35), textAlign: b.align}]}>
          {b.bullet ? `${b.bullet} ` : ''}
          {b.runs.map((r, j) => (
            <Text key={j} style={[r.bold && styles.bold, r.italic && styles.italic, r.underline && styles.underline, !!r.color && {color: r.color}]}>
              {r.text}
            </Text>
          ))}
        </Text>
      ),
    )}
  </ScrollView>
);

type Props = {path: string; lanBase: string; token: string; onLeave: () => void; children: React.ReactNode};

/** `children` only once everything the hub asks about this video is agreed to. */
export function Gate({path, lanBase, token, onLeave, children}: Props) {
  const [asks, setAsks] = useState<Confirmation[] | null>(null);
  const [trouble, setTrouble] = useState<'check' | 'save' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const busy = useRef(false);
  useEffect(() => {
    let live = true;
    setTrouble(null);
    pending(() => request(lanBase, askUrl(path), {token})).then(
      a => live && setAsks(a),
      () => live && setTrouble('check'),
    );
    return () => {
      live = false;
    };
  }, [path, lanBase, token, attempt]);
  const open = asks?.length === 0;
  useBack(() => {
    onLeave();
    return true;
  }, !open);
  if (open) return <>{children}</>;

  const ask = asks?.[0];
  const accept = async () => {
    if (busy.current || !ask) return;
    busy.current = true;
    try {
      await request(lanBase, CONFIRM, {token, method: 'POST', body: {path, id: ask.id}});
      setTrouble(null);
      setAsks(a => a!.slice(1));
    } catch {
      setTrouble('save');
    } finally {
      busy.current = false;
    }
  };
  if (ask)
    return (
      <Ask key={ask.id} solid plain title={ask.title} message={trouble ? "That couldn't be saved. Try again." : undefined} buttons={[{label: ask.accept, onPress: accept}, {label: ask.deny, onPress: onLeave}]}>
        <Message blocks={ask.blocks} lanBase={lanBase} token={token} />
      </Ask>
    );
  if (trouble)
    return (
      <Ask
        solid
        title="This couldn't be opened"
        message="The hub didn't say whether there is something to agree to first."
        buttons={[
          {label: 'Try again', onPress: () => setAttempt(n => n + 1)},
          {label: 'Close', onPress: onLeave},
        ]}
      />
    );
  return (
    <ThemeContext.Provider value={dark}>
      <View style={styles.wait}>
        <ActivityIndicator size="large" color={ACCENT} />
      </View>
    </ThemeContext.Provider>
  );
}

const styles = StyleSheet.create({
  wait: {...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0B0B0F'},
  message: {width: 560, maxHeight: 340, flexGrow: 0},
  blocks: {gap: 12},
  text: {color: Tw.slate300},
  large: {color: Tw.white},
  bold: {fontWeight: '700'},
  italic: {fontStyle: 'italic'},
  underline: {textDecorationLine: 'underline'},
});
