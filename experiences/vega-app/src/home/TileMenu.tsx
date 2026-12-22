// Hold Select (or press Menu) on a tile: fan levels, schedule, favourite. Port of TileMenu (TvTiles.kt).
import React, {useRef, useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {enumLabel} from '../shared';
import {useBack, useRemote} from '../tv/keys';
import {Button} from '../ui/Button';
import {useTheme} from '../ui/theme';
import {useToast} from '../ui/Toast';
import {roomLocked, scheduleTarget} from './controls';
import {blockFor, ControlRef, House, MenuOpener} from './Tile';

/** Keeps the remote's focus inside an overlay, over the whole screen. */
export const Trap = ({children}: {children: React.ReactNode}) => (
  <TVFocusGuideView style={StyleSheet.absoluteFill} trapFocusUp trapFocusDown trapFocusLeft trapFocusRight>
    {children}
  </TVFocusGuideView>
);

const ARM_MS = 150;

type Props = {
  control: ControlRef;
  opener: MenuOpener;
  house: House;
  /** Sends the level, or asks first; either way it also closes this menu. */
  act: (ref: ControlRef, value: unknown) => void;
  onSchedule: () => void;
  onClose: () => void;
};

export function TileMenu({control, opener, house, act, onSchedule, onClose}: Props) {
  const s = useTheme();
  const toast = useToast();
  const {room, device, fn} = control;
  // Opened by holding Select: the release that follows must not press the button now focused.
  const armed = useRef(opener === 'menu');
  const [, rerender] = useState(0);
  useRemote(e => {
    if (e.type === 'select' && e.action === 1 && !armed.current) {
      setTimeout(() => {
        armed.current = true;
        rerender(n => n + 1);
      }, ARM_MS);
    }
  }, true);
  useBack(() => {
    onClose();
    return true;
  }, true);
  const press = (f: () => void) => () => armed.current && f();

  const usable = blockFor(house, control) === 'none';
  const roomBlocked = roomLocked(room);
  const canSchedule = !roomBlocked && scheduleTarget(device, fn) !== null;
  const fav = house.favourites.some(f => f.deviceId === device.id && f.code === fn.code);
  const current = String(house.statusByDevice[device.id]?.values[fn.code] ?? '');
  const levels = fn.type === 'Enum' && usable ? fn.range ?? [] : [];
  const levelFocus = levels.includes(current);

  return (
    <Trap>
      <View style={styles.scrim}>
        <View style={[styles.card, {backgroundColor: s.dark ? '#151A23' : '#FFFFFF'}]}>
          <Text style={[styles.title, {color: s.title}]}>{fn.name}</Text>
          <Text style={[styles.sub, {color: s.muted}]}>{`${device.name} · ${room.name}`}</Text>
          {levels.length > 0 && (
            <View style={styles.levels}>
              {levels.map(opt => (
                <Button
                  key={opt}
                  label={enumLabel(opt, fn)}
                  ghost={opt !== current}
                  preferred={opt === current}
                  onPress={press(() => act(control, opt))}
                />
              ))}
            </View>
          )}
          <View style={styles.column}>
            {canSchedule && <Button label="Schedule…" icon="alarm-clock" ghost preferred={!levelFocus} onPress={press(onSchedule)} />}
            <Button
              label={fav ? 'Remove from favourites' : 'Add to favourites'}
              icon="star"
              ghost
              preferred={!levelFocus && !canSchedule}
              onPress={press(() => {
                house.toggleFavourite(device.id, fn.code);
                toast(fav ? `Removed ${fn.name} from Favourites` : `Added ${fn.name} to Favourites`);
                onClose();
              })}
            />
            <Button label="Close" ghost onPress={press(onClose)} />
          </View>
        </View>
      </View>
    </Trap>
  );
}

const styles = StyleSheet.create({
  scrim: {flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)'},
  card: {width: 520, borderRadius: 20, padding: 32},
  title: {fontSize: 24, fontWeight: '600'},
  sub: {fontSize: 16, marginTop: 2, marginBottom: 18},
  levels: {flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16},
  column: {gap: 10},
});
