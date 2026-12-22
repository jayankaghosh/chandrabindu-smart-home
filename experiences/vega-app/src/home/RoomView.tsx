// A room: each panel's name and its tiles, or the password panel while it's locked. Port of TvRoom (TvApp.kt).
import React, {useState} from 'react';
import {FlatList, StyleSheet, Text, View} from 'react-native';
import type {DeviceFunction, Room, UiDevice} from '../shared';
import {Field} from '../session/Field';
import {Button} from '../ui/Button';
import {Focusable} from '../ui/Focusable';
import {Icon} from '../ui/Icon';
import {Tw, useTheme} from '../ui/theme';
import {isChildLock, isListed, lanDevice, roomLocked} from './controls';
import {blockFor, ControlRef, TileCtx, TileGrid} from './Tile';

const childLockOf = (d: UiDevice) => d.functions.find(isChildLock);

/** A one-outlet plug is its switch; everything else shows every listed control. */
const tilesOf = (d: UiDevice): DeviceFunction[] => {
  const plugSwitch = d.plug ? d.functions.find(f => f.type === 'Boolean' && !isChildLock(f)) : undefined;
  return plugSwitch ? [plugSwitch] : d.functions.filter(isListed);
};

type Props = {room: Room; ctx: TileCtx; firstRef: React.Ref<any>; onUnlocked: () => void};

export function RoomView({room, ctx, firstRef, onUnlocked}: Props) {
  const s = useTheme();
  const title = <Text style={[styles.title, {color: s.title}]}>{room.name}</Text>;
  if (roomLocked(room)) {
    return (
      <View>
        {title}
        <LockedRoom room={room} unlock={ctx.house.unlockRoom} firstRef={firstRef} onUnlocked={onUnlocked} />
      </View>
    );
  }
  const devices = room.devices.filter(d => d.functions.some(isListed));
  const firstTiled = devices.find(lanDevice)?.id;
  return (
    <FlatList
      data={devices}
      keyExtractor={d => d.id}
      ListHeaderComponent={title}
      ListEmptyComponent={<Text style={[styles.note, {color: s.muted}]}>No controllable switches in this room.</Text>}
      ListFooterComponent={<View style={styles.footer} />}
      contentContainerStyle={styles.list}
      ItemSeparatorComponent={() => <View style={styles.between} />}
      windowSize={3}
      initialNumToRender={6}
      maxToRenderPerBatch={4}
      renderItem={({item: d}) => (
        <View>
          <View style={styles.head}>
            <Text style={[styles.device, {color: s.faint}]} numberOfLines={1}>
              {d.name.toUpperCase()}
            </Text>
            {ctx.house.statusByDevice[d.id]?.reachable === false && <Text style={[styles.offline, {color: s.dark ? '#FCD34D' : '#D97706'}]}>offline</Text>}
            {lanDevice(d) && childLockOf(d) && <PanelLock control={{room, device: d, fn: childLockOf(d)!}} ctx={ctx} />}
          </View>
          {!lanDevice(d) ? (
            <BluetoothNotice />
          ) : (
            <TileGrid refs={tilesOf(d).map(fn => ({room, device: d, fn}))} ctx={ctx} firstRef={d.id === firstTiled ? firstRef : undefined} />
          )}
        </View>
      )}
    />
  );
}

/** "Buttons locked" / "Buttons unlocked": admins switch the panel's buttons, everyone else reads it. */
function PanelLock({control, ctx}: {control: ControlRef; ctx: TileCtx}) {
  const s = useTheme();
  const locked = ctx.house.statusByDevice[control.device.id]?.values.child_lock === true;
  const interactive = ctx.house.isAdmin && blockFor(ctx.house, control) === 'none';
  const fg = locked ? (s.dark ? '#FCD34D' : '#D97706') : s.dark ? Tw.slate300 : Tw.slate500;
  const pill = (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: locked ? 'rgba(245,158,11,0.15)' : s.dark ? 'rgba(255,255,255,0.10)' : 'rgba(226,232,240,0.7)',
          borderColor: locked ? 'rgba(245,158,11,0.3)' : s.dark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.05)',
        },
      ]}>
      <Icon name="lock" size={16} color={fg} />
      <Text style={[styles.pillText, {color: fg}]}>{locked ? 'Buttons locked' : 'Buttons unlocked'}</Text>
    </View>
  );
  if (!interactive) return pill;
  return (
    <Focusable label={locked ? 'Buttons locked' : 'Buttons unlocked'} radius={18} onPress={() => ctx.act(control, !locked)}>
      {pill}
    </Focusable>
  );
}

function BluetoothNotice() {
  const s = useTheme();
  return (
    <View style={[styles.bt, s.dark ? {backgroundColor: 'rgba(255,255,255,0.05)', borderColor: 'rgba(255,255,255,0.10)'} : {backgroundColor: 'rgba(255,255,255,0.40)', borderColor: 'rgba(255,255,255,0.55)'}]}>
      <View style={[styles.btIcon, {backgroundColor: s.dark ? 'rgba(255,255,255,0.1)' : 'rgba(14,165,233,0.15)'}]}>
        <Icon name="bluetooth" size={22} color="#0EA5E9" />
      </View>
      <Text style={[styles.btText, {color: s.dark ? Tw.slate200 : Tw.slate700}]}>This is a BT device, cannot control from here</Text>
    </View>
  );
}

type LockedProps = {room: Room; unlock: (id: string, password: string) => Promise<string | null>; firstRef: React.Ref<any>; onUnlocked: () => void};

function LockedRoom({room, unlock, firstRef, onUnlocked}: LockedProps) {
  const s = useTheme();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (busy || !password) return;
    setBusy(true);
    setError(null);
    const e = await unlock(room.id, password);
    setBusy(false);
    if (e) setError(e);
    else onUnlocked();
  };
  return (
    <View style={[styles.locked, {backgroundColor: s.glassBg, borderColor: s.glassBorder}]}>
      <Icon name="lock" size={40} color={s.muted} />
      <Text style={[styles.lockedTitle, {color: s.title}]}>{`${room.name} is locked`}</Text>
      <Text style={[styles.note, {color: s.muted}]}>Enter the room password to control it.</Text>
      <Field placeholder="Room password" secureTextEntry value={password} onChangeText={setPassword} returnKeyType="go" onSubmitEditing={submit} style={styles.field} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button ref={firstRef} label="Unlock" onPress={submit} disabled={busy} />
    </View>
  );
}

const styles = StyleSheet.create({
  title: {fontSize: 32, fontWeight: '600', marginBottom: 20},
  note: {fontSize: 17},
  footer: {height: 48},
  // Room for a focused tile's ring and scale.
  list: {paddingHorizontal: 10, paddingTop: 6},
  between: {height: 28},
  head: {flexDirection: 'row', alignItems: 'center', marginBottom: 12, minHeight: 32},
  device: {flex: 1, fontSize: 15, fontWeight: '600', letterSpacing: 0.5},
  offline: {fontSize: 15, fontWeight: '600', marginRight: 8},
  pill: {flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 18, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6},
  pillText: {fontSize: 15, fontWeight: '600'},
  bt: {flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 26, borderWidth: 1, padding: 20},
  btIcon: {width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center'},
  btText: {fontSize: 16, fontWeight: '600'},
  locked: {alignItems: 'center', gap: 14, borderRadius: 24, borderWidth: 1, padding: 32, maxWidth: 520},
  lockedTitle: {fontSize: 24, fontWeight: '600'},
  field: {alignSelf: 'stretch'},
  error: {color: Tw.rose400, fontSize: 16},
});
