// Home: the counts, favourites and routines, one press each. Port of TvHome (TvApp.kt).
import React from 'react';
import {FlatList, StyleSheet, Text, View} from 'react-native';
import {Button} from '../ui/Button';
import {Focusable} from '../ui/Focusable';
import {Icon, IconName} from '../ui/Icon';
import {Tw, useTheme} from '../ui/theme';
import {houseBlocked, isTileShown} from './controls';
import {ControlRef, TileCtx, TileGrid} from './Tile';

type Props = {ctx: TileCtx; onCount: number; offlineCount: number; firstRef: React.Ref<any>; onWhatsOn: () => void; onOffline: () => void};

export function HomeView({ctx, onCount, offlineCount, firstRef, onWhatsOn, onOffline}: Props) {
  const s = useTheme();
  const {house} = ctx;
  const favs: ControlRef[] = house.favourites.flatMap(f => {
    for (const room of house.rooms) {
      const device = room.devices.find(d => d.id === f.deviceId);
      const fn = device?.functions.find(x => x.code === f.code);
      if (device && fn) return isTileShown(device, fn) ? [{room, device, fn}] : [];
    }
    return [];
  });
  const blocks = ['head', 'favourites', ...(house.routines.length ? ['routines'] : [])];

  const render = (b: string) => {
    if (b === 'head')
      return (
        <View>
          <Text style={[styles.house, {color: s.title}]} numberOfLines={1}>
            {house.houseName}
          </Text>
          <View style={styles.chips}>
            <Chip ref={firstRef} icon="lightbulb" text={`${onCount} on`} tint={onCount > 0 ? '#F59E0B' : Tw.slate400} onPress={onWhatsOn} />
            {offlineCount > 0 && <Chip icon="wifi-off" text={`${offlineCount} offline`} tint={s.dark ? '#FCD34D' : '#B45309'} onPress={onOffline} />}
          </View>
        </View>
      );
    if (b === 'favourites')
      return (
        <View>
          <Label text="Favourites" />
          {favs.length ? (
            <TileGrid refs={favs} ctx={ctx} captions />
          ) : (
            <Text style={[styles.note, {color: s.muted}]}>Hold Select on any switch in a room and choose Add to favourites.</Text>
          )}
        </View>
      );
    return (
      <View>
        <Label text="Routines" />
        <Routines ctx={ctx} />
      </View>
    );
  };

  return (
    <FlatList
      data={blocks}
      keyExtractor={b => b}
      renderItem={({item}) => render(item)}
      ListFooterComponent={<View style={styles.footer} />}
      contentContainerStyle={styles.list}
      windowSize={3}
      initialNumToRender={6}
      maxToRenderPerBatch={4}
    />
  );
}

function Routines({ctx}: {ctx: TileCtx}) {
  const {house} = ctx;
  const {runningRoutines, routineResults, runRoutine} = house;
  return (
    <View style={styles.routines}>
      {house.routines.map(r => (
        <Button
          key={r.id}
          icon={routineResults[r.id] ? 'check' : 'play'}
          label={routineResults[r.id] ? `${r.name}: ${routineResults[r.id]}` : r.name}
          disabled={!!runningRoutines[r.id] || houseBlocked(house)}
          onPress={() => runRoutine(r.id)}
        />
      ))}
    </View>
  );
}

function Chip({ref, icon, text, tint, onPress}: {ref?: React.Ref<any>; icon: IconName; text: string; tint: string; onPress: () => void}) {
  const s = useTheme();
  return (
    <Focusable ref={ref} label={text} radius={12} onPress={onPress}>
      <View style={[styles.chip, {backgroundColor: s.dark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.5)'}]}>
        <Icon name={icon} size={20} color={tint} />
        <Text style={[styles.chipText, {color: s.dark ? Tw.slate200 : Tw.slate700}]}>{text}</Text>
      </View>
    </Focusable>
  );
}

const Label = ({text}: {text: string}) => {
  const s = useTheme();
  return <Text style={[styles.label, {color: s.faint}]}>{text.toUpperCase()}</Text>;
};

const styles = StyleSheet.create({
  house: {fontSize: 32, fontWeight: '600'},
  chips: {flexDirection: 'row', gap: 12, marginTop: 12},
  chip: {flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10},
  chipText: {fontSize: 18, fontWeight: '500'},
  label: {fontSize: 15, fontWeight: '600', letterSpacing: 0.5, marginTop: 28, marginBottom: 12},
  note: {fontSize: 17},
  routines: {flexDirection: 'row', flexWrap: 'wrap', gap: 12},
  footer: {height: 48},
  list: {paddingHorizontal: 10, paddingTop: 6},
});
