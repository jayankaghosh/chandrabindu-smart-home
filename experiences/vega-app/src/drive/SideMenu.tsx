// Drive's menu at the left edge: icons that open into names while the focus is on them. Port of TvMenu in TvDrive.kt.
import React, {useEffect, useRef, useState} from 'react';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {StyleSheet, Text, View} from 'react-native';
import {Avatar, useMe} from '../session/me';
import {useRemote} from '../tv/keys';
import {Focusable, lastInPage} from '../ui/Focusable';
import {Icon, IconName} from '../ui/Icon';
import {SAFE, Tw} from '../ui/theme';
import {Fade} from './Home';
import {Guide} from './Rows';

export type Page = 'search' | 'home' | 'films' | 'series' | 'videos' | 'photos' | 'music' | 'files';
export type MenuItem = {key: Page | 'control'; label: string; icon: IconName};

const FADE = require('../../assets/menu-fade.png');
/** Moving from one name to the next blurs the first before the second has the focus. */
const CLOSE_MS = 60;

type Props = {
  items: MenuItem[];
  page: Page;
  /** Focuses the current page's name. */
  ref: React.Ref<{focus: () => void}>;
  onFocused: (focused: boolean) => void;
  onPick: (key: MenuItem['key']) => void;
};

export function SideMenu({items, page, ref, onFocused, onPick}: Props) {
  const me = useMe();
  const [open, setOpen] = useState(false);
  const nodes = useRef<Record<string, any>>({});
  const guide = useRef<Guide>(null);
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useImperativeHandle(ref, () => ({focus: () => nodes.current[page]?.requestTVFocus?.()}), [page]);
  // Left always lands on the page that is showing, not on the name focused last.
  useEffect(() => {
    if (nodes.current[page]) guide.current?.setDestinations([nodes.current[page]]);
  }, [page, items]);
  useEffect(() => () => {
    if (closing.current) clearTimeout(closing.current);
  }, []);
  // Said outright: from most names there is nothing at the same height to find.
  useRemote(e => {
    if (e.type === 'right' && e.action === 0) lastInPage.current?.requestTVFocus?.();
  }, open);
  const show = (on: boolean) => {
    if (closing.current) clearTimeout(closing.current);
    closing.current = null;
    const now = () => {
      setOpen(on);
      onFocused(on);
    };
    if (on) now();
    else closing.current = setTimeout(now, CLOSE_MS);
  };
  return (
    <View style={[styles.menu, open && styles.open]}>
      {/* Cards that scroll past the edge go dark under the icons. */}
      <View pointerEvents="none" style={[styles.shade, open && styles.wide]}>
        <Fade source={FADE} />
      </View>
      <TVFocusGuideView ref={guide} trapFocusUp trapFocusDown trapFocusLeft style={styles.list}>
        {/* Who is watching: a press goes back to "Who's watching?". */}
        <View style={styles.mark}>
          <Focusable label={`${me.name}, switch user`} aside radius={14} scale={1} onPress={me.switchUser} onFocus={() => show(true)} onBlur={() => show(false)}>
            {focused => (
              <View style={[styles.person, focused && styles.on]}>
                <Avatar address={me.address} id={me.avatar} name={me.name} size={36} />
                {open ? (
                  <View style={styles.who}>
                    <Text style={[styles.name, focused && styles.nameOn]} numberOfLines={1}>
                      {me.name}
                    </Text>
                    <Text style={[styles.hint, focused && styles.nameOn]}>Switch user</Text>
                  </View>
                ) : null}
              </View>
            )}
          </Focusable>
        </View>
        {items.map(({key, label, icon}) => {
          const here = key === page;
          return (
            <View key={key} style={key === 'control' && styles.foot}>
              <Focusable
                ref={(n: any) => {
                  nodes.current[key] = n;
                }}
                label={label}
                aside
                radius={14}
                scale={1}
                onPress={() => onPick(key)}
                onFocus={() => show(true)}
                onBlur={() => show(false)}>
                {focused => (
                  <View style={[styles.item, here && styles.here, focused && styles.on]}>
                    <Icon name={icon} size={24} color={focused ? Tw.slate900 : here ? Tw.white : '#A3AEBD'} />
                    {open ? (
                      <Text style={[styles.label, {color: focused ? Tw.slate900 : here ? Tw.white : '#A3AEBD'}]} numberOfLines={1}>
                        {label}
                      </Text>
                    ) : null}
                  </View>
                )}
              </Focusable>
            </View>
          );
        })}
      </TVFocusGuideView>
    </View>
  );
}

const styles = StyleSheet.create({
  menu: {position: 'absolute', left: 0, top: 0, bottom: 0, width: 76},
  open: {width: 236},
  shade: {position: 'absolute', left: 0, top: 0, bottom: 0, width: 110},
  wide: {width: 420},
  list: {flex: 1, paddingHorizontal: 14, paddingVertical: SAFE.v, gap: 6},
  mark: {height: 56, paddingBottom: 8},
  person: {flexDirection: 'row', alignItems: 'center', gap: 12, height: 48, paddingHorizontal: 6, borderRadius: 14, overflow: 'hidden'},
  who: {flex: 1},
  name: {color: Tw.white, fontSize: 18, fontWeight: '700'},
  nameOn: {color: Tw.slate900},
  hint: {color: '#A3AEBD', fontSize: 13},
  item: {flexDirection: 'row', alignItems: 'center', gap: 16, height: 44, paddingHorizontal: 12, borderRadius: 14, overflow: 'hidden'},
  here: {backgroundColor: 'rgba(255,255,255,0.1)'},
  on: {backgroundColor: Tw.white},
  label: {flex: 1, fontSize: 18, fontWeight: '500'},
  foot: {marginTop: 'auto'},
});
