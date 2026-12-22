// Every pending schedule in the house, soonest first. Port of SleekSchedulesScreen (SleekSchedules.kt).
import React from 'react';
import {FlatList, StyleSheet, Text, View} from 'react-native';
import {Button} from '../ui/Button';
import {Icon} from '../ui/Icon';
import {useTheme} from '../ui/theme';
import {actionLabel, relTime} from './controls';
import {useCancelSchedule, useKeepFocus} from './Sheets';
import type {House} from './Tile';

const SKY = '#0EA5E9';

type Props = {house: House; firstRef: React.RefObject<any>; onEmpty: () => void};

export function SchedulesView({house, firstRef, onEmpty}: Props) {
  const s = useTheme();
  const keep = useKeepFocus(
    house.schedules.map(p => p.id),
    onEmpty,
  );
  const {busyId, cancel} = useCancelSchedule(house);
  return (
    <FlatList
      data={house.schedules}
      keyExtractor={p => p.id}
      ListHeaderComponent={<Text style={[styles.title, {color: s.title}]}>Schedules</Text>}
      ListEmptyComponent={
        <View style={styles.empty}>
          <View style={[styles.bubble, {backgroundColor: s.dark ? 'rgba(255,255,255,0.1)' : 'rgba(14,165,233,0.15)'}]}>
            <Icon name="alarm-clock" size={34} color={SKY} />
          </View>
          <Text style={[styles.name, {color: s.title}]}>Nothing scheduled</Text>
          <Text style={[styles.hint, {color: s.muted}]}>Long-press a switch or fan and choose a time to turn it on or off later.</Text>
        </View>
      }
      ListFooterComponent={<View style={styles.footer} />}
      contentContainerStyle={styles.list}
      windowSize={3}
      initialNumToRender={6}
      maxToRenderPerBatch={4}
      renderItem={({item: p, index}) => {
        // Where the control lives now (it may have been removed since).
        const room = house.rooms.find(r => r.devices.some(d => d.id === p.deviceId));
        const device = room?.devices.find(d => d.id === p.deviceId);
        const fn = device?.functions.find(f => f.code === p.code);
        const row = keep(p.id);
        return (
          <View style={[styles.card, {backgroundColor: s.glassBg, borderColor: s.glassBorder}]}>
            <Icon name="alarm-clock" size={24} color={SKY} />
            <View style={styles.text}>
              <Text style={[styles.name, {color: s.title}]} numberOfLines={1}>{`${actionLabel(fn, p.value)} ${fn?.name ?? p.code}`}</Text>
              <Text style={[styles.sub, {color: s.muted}]} numberOfLines={1}>
                {device && room ? `${device.name} · ${room.name}` : 'Removed device'}
              </Text>
              <Text style={[styles.sub, {color: s.muted}]}>{`${relTime(p.runAt, Date.now())} · set by ${p.createdBy}`}</Text>
            </View>
            <Button
              {...row}
              ref={r => {
                row.ref(r);
                if (index === 0) firstRef.current = r;
              }}
              label="Cancel"
              ghost
              busy={busyId === p.id}
              onPress={() => cancel(p.id)}
            />
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  title: {fontSize: 32, fontWeight: '600', marginBottom: 20},
  list: {paddingHorizontal: 10, paddingTop: 6},
  card: {flexDirection: 'row', alignItems: 'center', gap: 16, borderRadius: 20, borderWidth: 1, paddingHorizontal: 20, paddingVertical: 14, marginBottom: 12},
  text: {flex: 1},
  name: {fontSize: 20, fontWeight: '600'},
  sub: {fontSize: 16},
  empty: {alignItems: 'center', gap: 10, paddingTop: 40},
  bubble: {width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center', marginBottom: 6},
  hint: {fontSize: 16, textAlign: 'center', maxWidth: 360},
  footer: {height: 48},
});
