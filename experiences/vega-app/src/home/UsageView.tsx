// How long each switch was on, and how often it was switched. The switch list of SleekUsage.kt, without the charts.
import React, {useEffect, useState} from 'react';
import {ActivityIndicator, FlatList, StyleSheet, Text, View} from 'react-native';
import {request} from '../api/hub';
import {Session} from '../api/types';
import {Button} from '../ui/Button';
import {Focusable} from '../ui/Focusable';
import {Tw, useTheme} from '../ui/theme';

type Control = {code: string; name: string; onMs: number; toggles: number; hasData: boolean};
type UsageRoom = {id: string; name: string; devices: {id: string; name: string; controls: Control[]}[]};

const DAY_MS = 86_400_000;
const REFRESH_MS = 60_000;
const RANGES = [
  {days: 1, label: 'Last 1 day'},
  {days: 7, label: '7 days'},
  {days: 30, label: '30 days'},
];

/** "3 h 20 min", "45 min". */
export function duration(ms: number): string {
  const min = Math.round(ms / 60_000);
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(' ');
}

export function UsageView({session, firstRef}: {session: Session; firstRef: React.Ref<any>}) {
  const s = useTheme();
  const {address, token} = session;
  const [days, setDays] = useState(1);
  const [rooms, setRooms] = useState<UsageRoom[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setRooms(null);
    setFailed(false);
    const load = async () => {
      const to = Date.now();
      try {
        const r = await request<{rooms?: UsageRoom[]}>(address, `/api/usage?from=${to - days * DAY_MS}&to=${to}`, {token});
        if (!live) return;
        setRooms(Array.isArray(r.rooms) ? r.rooms : []);
        setFailed(false);
      } catch {
        // The last figures stay on screen.
        if (live) setFailed(true);
      }
    };
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [address, token, days]);

  const rows = (rooms ?? []).flatMap(r => r.devices.map((d, i) => ({...d, heading: i === 0 ? r.name : undefined})));
  return (
    <FlatList
      data={rows}
      keyExtractor={d => d.id}
      contentContainerStyle={styles.list}
      windowSize={3}
      initialNumToRender={6}
      maxToRenderPerBatch={4}
      ListHeaderComponent={
        <View>
          <Text style={[styles.title, {color: s.title}]}>Usage</Text>
          <View style={styles.chips}>
            {RANGES.map((r, i) => (
              <Button key={r.days} ref={i === 0 ? firstRef : undefined} label={r.label} ghost={days !== r.days} onPress={() => setDays(r.days)} />
            ))}
          </View>
          {failed && <Text style={styles.error}>Couldn't load usage.</Text>}
        </View>
      }
      ListEmptyComponent={
        rooms ? (
          <Text style={[styles.value, {color: s.muted}]}>No switch activity for this range yet.</Text>
        ) : failed ? null : (
          <ActivityIndicator size="large" color={s.text} style={styles.spinner} />
        )
      }
      ListFooterComponent={<View style={styles.footer} />}
      renderItem={({item: d}) => (
        <View>
          {d.heading ? <Text style={[styles.heading, {color: s.faint}]}>{d.heading.toUpperCase()}</Text> : null}
          {/* Takes the focus only so the remote can scroll the list. */}
          <Focusable label={d.name} radius={20} scale={1.01} onPress={() => {}} style={styles.gap}>
            <View style={[styles.card, {backgroundColor: s.glassBg, borderColor: s.glassBorder}]}>
              <Text style={[styles.device, {color: s.title}]} numberOfLines={1}>
                {d.name}
              </Text>
              {d.controls.map(c => (
                <View key={c.code} style={styles.row}>
                  <Text style={[styles.name, {color: s.text}]} numberOfLines={1}>
                    {c.name}
                  </Text>
                  <Text style={[styles.value, {color: s.muted}]}>
                    {c.hasData ? `${duration(c.onMs)} · ${c.toggles} toggle${c.toggles === 1 ? '' : 's'}` : 'No activity recorded'}
                  </Text>
                </View>
              ))}
            </View>
          </Focusable>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  title: {fontSize: 32, fontWeight: '600', marginBottom: 20},
  list: {paddingHorizontal: 10, paddingTop: 6},
  chips: {flexDirection: 'row', gap: 12, marginBottom: 12},
  error: {color: Tw.rose400, fontSize: 16, marginBottom: 8},
  spinner: {marginTop: 40},
  heading: {fontSize: 15, fontWeight: '600', letterSpacing: 0.5, marginTop: 12, marginBottom: 10},
  gap: {marginBottom: 12},
  card: {borderRadius: 20, borderWidth: 1, paddingHorizontal: 20, paddingVertical: 14, gap: 6},
  device: {fontSize: 18, fontWeight: '600'},
  row: {flexDirection: 'row', alignItems: 'center', gap: 16},
  name: {flex: 1, fontSize: 17},
  value: {fontSize: 16},
  footer: {height: 48},
});
