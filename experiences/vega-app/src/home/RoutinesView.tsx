// Routines: a card each, run in one press. Port of SleekRoutinesScreen (SleekRules.kt), without the editing.
import React from 'react';
import {FlatList, StyleSheet, Text, View} from 'react-native';
import {Button} from '../ui/Button';
import {Icon} from '../ui/Icon';
import {useTheme} from '../ui/theme';
import {houseBlocked} from './controls';
import type {House} from './Tile';

export function RoutinesView({house, firstRef}: {house: House; firstRef: React.Ref<any>}) {
  const s = useTheme();
  const {runningRoutines, routineResults, runRoutine} = house;
  return (
    <FlatList
      data={house.routines}
      keyExtractor={r => r.id}
      ListHeaderComponent={<Text style={[styles.title, {color: s.title}]}>Routines</Text>}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Icon name="wand-sparkles" size={36} color={s.muted} />
          <Text style={[styles.count, {color: s.muted}]}>No routines yet</Text>
        </View>
      }
      ListFooterComponent={<View style={styles.footer} />}
      contentContainerStyle={styles.list}
      windowSize={3}
      initialNumToRender={6}
      maxToRenderPerBatch={4}
      renderItem={({item: r, index}) => (
        <View style={[styles.card, {backgroundColor: s.glassBg, borderColor: s.glassBorder}]}>
          <View style={styles.text}>
            <Text style={[styles.name, {color: s.title}]} numberOfLines={1}>
              {r.name}
            </Text>
            <Text style={[styles.count, {color: s.muted}]}>{`${r.actions} action${r.actions === 1 ? '' : 's'}`}</Text>
          </View>
          <Button
            ref={index === 0 ? firstRef : undefined}
            icon={routineResults[r.id] ? 'check' : 'play'}
            label={routineResults[r.id] ?? 'Run'}
            busy={!!runningRoutines[r.id]}
            disabled={houseBlocked(house)}
            onPress={() => runRoutine(r.id)}
          />
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  title: {fontSize: 32, fontWeight: '600', marginBottom: 20},
  list: {paddingHorizontal: 10, paddingTop: 6},
  card: {flexDirection: 'row', alignItems: 'center', gap: 16, borderRadius: 24, borderWidth: 1, padding: 20, marginBottom: 16},
  text: {flex: 1},
  name: {fontSize: 20, fontWeight: '600'},
  count: {fontSize: 16, marginTop: 2},
  empty: {alignItems: 'center', gap: 12, paddingTop: 60},
  footer: {height: 48},
});
