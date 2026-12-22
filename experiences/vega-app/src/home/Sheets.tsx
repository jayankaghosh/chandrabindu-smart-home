// What's on, Offline and All off, over the whole screen. Port of SleekHouseLists.kt and the confirms in SleekOverlays.kt.
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {FlatList, StyleSheet, Text, View} from 'react-native';
import {enumLabel, offlineDevices} from '../shared';
import {useBack} from '../tv/keys';
import {Button} from '../ui/Button';
import {cover} from '../ui/Focusable';
import {Icon, IconName} from '../ui/Icon';
import {Modal} from '../ui/Modal';
import {Tw, useTheme} from '../ui/theme';
import {actionableRows, blockHint, houseBlocked, whatsOnRows} from './controls';
import type {House} from './Tile';
import {Trap} from './TileMenu';

/**
 * Rows leave these lists while the remote is on them (switched off, cancelled, back online).
 * Focus then goes to the row that took the place, or to `fallback` when none is left. A row that is
 * straight back (a refused command) keeps it. Under the screensaver all this waits until someone wakes the TV.
 */
export function useKeepFocus(ids: string[], fallback: () => void) {
  const nodes = useRef<Record<string, any>>({});
  const focused = useRef<{id: string; index: number} | null>(null);
  const latest = useRef({ids, fallback});
  latest.current = {ids, fallback};
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heir = useRef<(() => void) | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    if (heir.current && cover.heir === heir.current) cover.heir = null;
  }, []);
  // Before paint, while `focused` still names the row that is going.
  useLayoutEffect(() => {
    const f = focused.current;
    if (!f) return;
    const index = ids.indexOf(f.id);
    if (index >= 0) {
      f.index = index;
      return;
    }
    focused.current = null;
    if (timer.current) clearTimeout(timer.current);
    heir.current = () => {
      const now = latest.current;
      const node = nodes.current[f.id] ?? nodes.current[now.ids[Math.min(f.index, now.ids.length - 1)]];
      if (node) node.requestTVFocus?.();
      else now.fallback();
    };
    timer.current = setTimeout(() => {
      if (cover.up) cover.heir = heir.current;
      else heir.current!();
    }, 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join('\n')]);
  return (id: string) => ({
    ref: (r: any) => {
      if (r) nodes.current[id] = r;
      else delete nodes.current[id];
    },
    onFocus: () => {
      focused.current = {id, index: ids.indexOf(id)};
    },
    onBlur: () => {
      if (!cover.up && focused.current?.id === id) focused.current = null;
    },
  });
}

const QUIET_MS = 600;

/**
 * A press on a row can make it go, and the focus lands on the next row's button. `pass` is then false until the
 * remote has been quiet for a moment, so a double press or a held key doesn't act on that one too.
 */
function useQuiet() {
  const until = useRef(0);
  const pass = () => {
    const now = Date.now();
    const ok = now >= until.current;
    until.current = Math.max(until.current, now + QUIET_MS);
    return ok;
  };
  return {until, pass};
}

/** Cancels one schedule at a time. */
export function useCancelSchedule(house: House) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const {until, pass} = useQuiet();
  const cancel = async (id: string) => {
    if (!pass()) return;
    until.current = Infinity;
    setBusyId(id);
    await house.cancelSchedule(id);
    setBusyId(null);
    until.current = Date.now() + QUIET_MS;
  };
  return {busyId, cancel};
}

/** A question over the screen; Cancel has the focus, Back cancels, and the answer counts once. */
type ConfirmProps = {title: string; message: string; confirm: string; icon?: IconName; busy?: boolean; disabled?: boolean; onCancel: () => void; onConfirm: () => void};
export function Confirm({title, message, confirm, icon, busy, disabled, onCancel, onConfirm}: ConfirmProps) {
  const answered = useRef(false);
  useBack(() => {
    if (!busy) onCancel();
    return true;
  }, true);
  return (
    <Trap>
      <View style={styles.dim} />
      <Modal title={title} message={message}>
        <Button label="Cancel" ghost preferred disabled={busy} onPress={onCancel} />
        <Button
          label={confirm}
          icon={icon}
          busy={busy}
          disabled={disabled}
          onPress={() => {
            if (answered.current) return;
            answered.current = true;
            onConfirm();
          }}
        />
      </Modal>
    </Trap>
  );
}

type Row = {
  id: string;
  /** The room, on the first row of each. */
  heading?: string;
  title: string;
  sub?: string;
  note?: string | null;
  noteColor: string;
  action?: {label: string; icon?: IconName; busy?: boolean; onPress: () => void};
  /** Shown where the button would be. */
  aside?: React.ReactNode;
};

type ListProps = {
  title: string;
  note?: string;
  rows: Row[];
  empty: string;
  footer?: string;
  /** Shows the button for every row at once. */
  onAll?: () => void;
  allLabel?: string;
  closeLabel?: string;
  onClose: () => void;
};
export function ListSheet({title, note, rows, empty, footer, onAll, allLabel = 'Turn all off', closeLabel = 'Close', onClose}: ListProps) {
  const s = useTheme();
  const close = useRef<any>(null);
  const ids = rows.filter(r => r.action).map(r => r.id);
  // Fixed at opening: a later row turning "preferred" would pull the focus to itself.
  const [first] = useState(ids[0]);
  const focusClose = () => close.current?.requestTVFocus?.();
  const keep = useKeepFocus(ids, focusClose);
  const keepAll = useKeepFocus(onAll ? ['all'] : [], focusClose);
  useBack(() => {
    onClose();
    return true;
  }, true);
  return (
    <Trap>
      <View style={styles.scrim}>
        <View style={[styles.card, {backgroundColor: s.dark ? '#151A23' : '#FFFFFF'}]}>
          <Text style={[styles.title, {color: s.title}]}>{title}</Text>
          {note ? <Text style={[styles.sub, styles.under, {color: s.muted}]}>{note}</Text> : null}
          <FlatList
            data={rows}
            keyExtractor={r => r.id}
            style={styles.list}
            contentContainerStyle={styles.listContent}
            windowSize={3}
            initialNumToRender={6}
            maxToRenderPerBatch={4}
            ListEmptyComponent={<Text style={[styles.sub, {color: s.muted}]}>{empty}</Text>}
            renderItem={({item: r}) => (
              <View>
                {r.heading ? <Text style={[styles.heading, {color: s.faint}]}>{r.heading.toUpperCase()}</Text> : null}
                <View style={styles.row}>
                  <View style={styles.text}>
                    <Text style={[styles.name, {color: s.title}]} numberOfLines={1}>
                      {r.title}
                    </Text>
                    {r.sub ? <Text style={[styles.sub, {color: s.muted}]}>{r.sub}</Text> : null}
                    {r.note ? <Text style={[styles.sub, {color: r.noteColor}]}>{r.note}</Text> : null}
                  </View>
                  {r.action ? <Button {...keep(r.id)} {...r.action} ghost preferred={r.id === first} /> : r.aside}
                </View>
              </View>
            )}
          />
          {footer ? <Text style={[styles.footer, {color: s.muted}]}>{footer}</Text> : null}
          <View style={styles.buttons}>
            {onAll && <Button {...keepAll('all')} label={allLabel} icon="power" onPress={onAll} />}
            <Button ref={close} label={closeLabel} ghost preferred={!first} onPress={onClose} />
          </View>
        </View>
      </View>
    </Trap>
  );
}

type SheetProps = {house: House; onClose: () => void};

/** Adds or drops one id in a set held in state. */
const useIdSet = () => {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const mark = (id: string, on: boolean) =>
    setIds(prev => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  return [ids, mark] as const;
};

/** Everything behind the "N on" chip, with Turn off per row and for all. */
export function WhatsOnSheet({house, onClose}: SheetProps) {
  const s = useTheme();
  const [failed, markFailed] = useIdSet();
  const [confirming, setConfirming] = useState(false);
  const {pass} = useQuiet();
  const groups = whatsOnRows(house.rooms, house.statusByDevice, house);
  const targets = actionableRows(groups);
  const idOf = (r: {deviceId: string; code: string}) => `${r.deviceId}:${r.code}`;

  const turnOff = async (r: (typeof targets)[number]) => {
    markFailed(idOf(r), false);
    if (!(await house.send(r.deviceId, r.code, r.offValue))) markFailed(idOf(r), true);
  };

  if (confirming) {
    const n = targets.length;
    return (
      <Confirm
        title={`Turn off ${n} thing${n === 1 ? '' : 's'}?`}
        message="Everything listed that can be switched from here goes off."
        confirm="Turn all off"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          targets.forEach(turnOff);
        }}
      />
    );
  }
  const rows = groups.flatMap(g =>
    g.rows.map((r, i): Row => {
      const fn = house.rooms.flatMap(x => x.devices).find(d => d.id === r.deviceId)!.functions.find(f => f.code === r.code)!;
      return {
        id: idOf(r),
        heading: i === 0 ? g.roomName : undefined,
        title: r.name,
        sub: r.speed === undefined ? r.deviceName : `${r.deviceName} · ${enumLabel(r.speed, fn)}`,
        note: failed.has(idOf(r)) ? "Couldn't turn it off" : null,
        noteColor: Tw.rose400,
        action: r.actionable ? {label: 'Turn off', onPress: () => void (pass() && turnOff(r))} : undefined,
        aside: r.block === 'roomLocked' ? <Icon name="lock" size={22} color={s.faint} /> : <Text style={[styles.sub, {color: s.muted}]}>{blockHint(r.block)}</Text>,
      };
    }),
  );
  return (
    <ListSheet
      title={`What's on · ${rows.length}`}
      rows={rows}
      empty="Everything is off."
      onAll={targets.length >= 2 ? () => setConfirming(true) : undefined}
      onClose={onClose}
    />
  );
}

/** Every panel behind the "N offline" chip, with a fresh read of each. */
export function OfflineSheet({house, onClose}: SheetProps) {
  const s = useTheme();
  const [checking, markChecking] = useIdSet();
  const [stillDown, markDown] = useIdSet();
  const check = async (id: string) => {
    markChecking(id, true);
    markDown(id, false);
    const answered = await house.refreshDevice(id, true);
    markDown(id, !answered);
    markChecking(id, false);
  };
  const rows = offlineDevices(house.rooms, house.statusByDevice).flatMap(g =>
    g.devices.map(
      (d, i): Row => ({
        id: d.id,
        heading: i === 0 ? g.roomName : undefined,
        title: d.name,
        sub: d.controls.join(' · '),
        note: stillDown.has(d.id) ? 'Still not answering' : null,
        noteColor: s.dark ? '#FCD34D' : '#B45309',
        action: {label: 'Check again', icon: 'refresh-cw', busy: checking.has(d.id), onPress: () => check(d.id)},
      }),
    ),
  );
  return (
    <ListSheet
      title={`Offline · ${rows.length}`}
      rows={rows}
      empty="Everything is online."
      footer="Offline usually means the panel lost power or Wi-Fi. They come back on their own once it's restored."
      onClose={onClose}
    />
  );
}

/** The hub leaves protected controls, child locks, Bluetooth panels and locked rooms alone. */
export function AllOffConfirm({house, onClose}: SheetProps) {
  const [busy, setBusy] = useState(false);
  return (
    <Confirm
      title="Turn everything off?"
      message="Every switch will turn off. Protected controls stay on."
      confirm="Turn all off"
      icon="power-off"
      busy={busy}
      disabled={houseBlocked(house)}
      onCancel={onClose}
      onConfirm={async () => {
        setBusy(true);
        await house.allOff();
        onClose();
      }}
    />
  );
}

const styles = StyleSheet.create({
  dim: {...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.7)'},
  scrim: {flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)'},
  card: {width: 620, maxHeight: '88%', borderRadius: 20, padding: 28},
  title: {fontSize: 24, fontWeight: '600', marginBottom: 12},
  list: {flexGrow: 0, flexShrink: 1},
  // Room for a focused button's ring and scale.
  listContent: {paddingHorizontal: 8, paddingBottom: 8},
  heading: {fontSize: 14, fontWeight: '600', letterSpacing: 0.4, marginTop: 10},
  row: {flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8},
  text: {flex: 1},
  name: {fontSize: 18, fontWeight: '500'},
  sub: {fontSize: 15},
  under: {marginTop: -8, marginBottom: 12},
  footer: {fontSize: 15, lineHeight: 21, marginTop: 12},
  buttons: {flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 16},
});
