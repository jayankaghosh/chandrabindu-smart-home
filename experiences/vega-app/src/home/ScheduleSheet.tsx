// One control's pending schedules plus a form to add one. Port of ScheduleSheet (SleekSchedules.kt).
import React, {useRef, useState} from 'react';
import {FlatList, StyleSheet, Text, View} from 'react-native';
import type {DeviceFunction} from '../shared';
import {Field} from '../session/Field';
import {useBack} from '../tv/keys';
import {Button} from '../ui/Button';
import {useTheme} from '../ui/theme';
import {actionLabel, customMinutes, DELAYS, relTime, scheduleOptions, validDelay} from './controls';
import {useCancelSchedule, useKeepFocus} from './Sheets';
import type {ControlRef, House} from './Tile';
import {Trap} from './TileMenu';

const DEFAULT_DELAY = 60;
const digits = (max: number, set: (v: string) => void) => (v: string) => set(v.replace(/\D/g, '').slice(0, max));

/** `target` is the control the schedule acts on (scheduleTarget): a dimmer's own switch, else the control itself. */
export function ScheduleSheet({control, target, house, onClose}: {control: ControlRef; target: DeviceFunction; house: House; onClose: () => void}) {
  const s = useTheme();
  const {device} = control;
  const [delay, setDelay] = useState<number | 'custom'>(DEFAULT_DELAY);
  const [hours, setHours] = useState('1');
  const [minutes, setMinutes] = useState('0');
  const [value, setValue] = useState<boolean | string | null>(null);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const delayChip = useRef<any>(null);
  const pending = house.schedules.filter(p => p.deviceId === device.id && p.code === target.code);
  const keep = useKeepFocus(
    pending.map(p => p.id),
    () => delayChip.current?.requestTVFocus?.(),
  );
  const {busyId, cancel} = useCancelSchedule(house);
  const total = delay === 'custom' ? customMinutes(hours, minutes) : delay;
  useBack(() => {
    onClose();
    return true;
  }, true);

  const save = async () => {
    // The state alone lets a second press through before the next render.
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    if (await house.schedule(device.id, target.code, value, total)) setValue(null);
    setBusy(false);
    saving.current = false;
  };
  const label = (text: string) => <Text style={[styles.label, {color: s.faint}]}>{text}</Text>;

  return (
    <Trap>
      <View style={styles.scrim}>
        <View style={[styles.card, {backgroundColor: s.dark ? '#151A23' : '#FFFFFF'}]}>
          {label('SCHEDULE')}
          <Text style={[styles.title, {color: s.title}]} numberOfLines={1}>
            {target.name}
            <Text style={{color: s.muted}}>{` · ${device.name}`}</Text>
          </Text>
          <FlatList
            data={pending}
            keyExtractor={p => p.id}
            style={styles.list}
            contentContainerStyle={styles.listContent}
            windowSize={3}
            initialNumToRender={6}
            maxToRenderPerBatch={4}
            renderItem={({item: p}) => (
              <View style={[styles.pending, {backgroundColor: s.glassBg}]}>
                <View style={styles.text}>
                  <Text style={[styles.name, {color: s.title}]}>{`${actionLabel(target, p.value)} ${relTime(p.runAt, Date.now())}`}</Text>
                  <Text style={[styles.sub, {color: s.muted}]}>{`Set by ${p.createdBy}`}</Text>
                </View>
                <Button {...keep(p.id)} label="Cancel" ghost busy={busyId === p.id} onPress={() => cancel(p.id)} />
              </View>
            )}
            ListFooterComponent={
              <View>
                {label('In')}
                <View style={styles.chips}>
                  {DELAYS.map(d => (
                    <Button
                      key={d.min}
                      ref={d.min === DEFAULT_DELAY ? delayChip : undefined}
                      label={d.label}
                      ghost={delay !== d.min}
                      preferred={d.min === DEFAULT_DELAY}
                      onPress={() => setDelay(d.min)}
                    />
                  ))}
                  <Button label="Custom" ghost={delay !== 'custom'} onPress={() => setDelay('custom')} />
                </View>
                {delay === 'custom' && (
                  <View style={styles.custom}>
                    <Field aria-label="Hours" keyboardType="number-pad" placeholder="0" value={hours} onChangeText={digits(3, setHours)} style={styles.field} />
                    <Text style={[styles.sub, {color: s.muted}]}>h</Text>
                    <Field aria-label="Minutes" keyboardType="number-pad" placeholder="0" value={minutes} onChangeText={digits(2, setMinutes)} style={styles.field} />
                    <Text style={[styles.sub, {color: s.muted}]}>min</Text>
                  </View>
                )}
                {label('Then')}
                <View style={styles.chips}>
                  {scheduleOptions(target).map(o => (
                    <Button key={String(o.value)} label={o.label} ghost={value !== o.value} onPress={() => setValue(o.value)} />
                  ))}
                </View>
              </View>
            }
          />
          <View style={styles.buttons}>
            <Button label="Save" icon="alarm-clock" busy={busy} disabled={value === null || !validDelay(total)} onPress={save} />
            <Button label="Close" ghost onPress={onClose} />
          </View>
        </View>
      </View>
    </Trap>
  );
}

const styles = StyleSheet.create({
  scrim: {flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)'},
  card: {width: 620, maxHeight: '88%', borderRadius: 20, padding: 28},
  title: {fontSize: 24, fontWeight: '600', marginTop: 2, marginBottom: 12},
  list: {flexGrow: 0, flexShrink: 1},
  // Room for a focused button's ring and scale.
  listContent: {paddingHorizontal: 8, paddingVertical: 6},
  pending: {flexDirection: 'row', alignItems: 'center', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 10},
  text: {flex: 1},
  name: {fontSize: 18, fontWeight: '600'},
  sub: {fontSize: 15},
  label: {fontSize: 14, fontWeight: '600', letterSpacing: 0.4},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8, marginBottom: 16},
  custom: {flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16},
  field: {width: 90},
  buttons: {flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 16},
});
