// Home Control: a left rail and a content area, driven by the remote. Back goes from the content to the rail,
// then to Home, then to the launcher. Port of TvHomeControl (TvApp.kt).
import React, {useEffect, useRef, useState} from 'react';
import {Image, ScrollView, StyleSheet, Text, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {Session} from '../api/types';
import {countsAsOn, offlineDevices, valueLabel} from '../shared';
import {useMe} from '../session/me';
import {AvatarStep, NameStep} from '../session/ProfileScreen';
import {homeBack} from '../tv/nav';
import {useBack} from '../tv/keys';
import {Focusable} from '../ui/Focusable';
import {Icon, IconName} from '../ui/Icon';
import {SAFE, Tw, useTheme} from '../ui/theme';
import {needsConfirm, roomLocked, scheduleTarget, whatsOnRows} from './controls';
import {HomeView} from './HomeView';
import {RoomView} from './RoomView';
import {RoutinesView} from './RoutinesView';
import {SchedulesView} from './SchedulesView';
import {ScheduleSheet} from './ScheduleSheet';
import {SettingsView} from './SettingsView';
import {AllOffConfirm, Confirm, OfflineSheet, WhatsOnSheet} from './Sheets';
import {ControlRef, House, MenuOpener, TileCtx} from './Tile';
import {TileMenu, Trap} from './TileMenu';
import {UsageView} from './UsageView';

export type HomeViewKey = 'home' | {room: string} | 'routines' | 'schedules' | 'usage' | 'settings';

type Sheet = 'whatsOn' | 'offline' | 'allOff' | 'name' | 'avatar';

const keyOf = (v: HomeViewKey) => (typeof v === 'string' ? v : `room:${v.room}`);

/** The web's room icon from its name (webRoomIcon in SleekHome.kt). */
export function roomIcon(name: string): IconName {
  const s = name.toLowerCase();
  if (/bed|bedroom|\bbr\b|mbr|gbr|fbr/.test(s)) return 'bed-double';
  if (/living|lounge|drawing|hall|sofa/.test(s)) return 'sofa';
  if (s.includes('kitchen')) return 'cooking-pot';
  if (/bath|wash|toilet/.test(s)) return 'bath';
  if (s.includes('dining')) return 'utensils';
  if (/office|study|work/.test(s)) return 'laptop';
  if (/garage|parking|car/.test(s)) return 'car';
  if (/balcony|garden|terrace|lawn|outdoor/.test(s)) return 'trees';
  if (/pooja|temple|prayer/.test(s)) return 'sparkles';
  return 'door-open';
}

type Props = {house: House; session: Session; driveEnabled: boolean | null; onDrive: () => void; onExit: () => void; onChangeHub: () => void; onSignOut: () => Promise<void>};

export function HomeControl({house, session, driveEnabled, onDrive, onExit, onChangeHub, onSignOut}: Props) {
  const s = useTheme();
  const me = useMe();
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<HomeViewKey>('home');
  // Bumped to move focus into the content once the new view has rendered.
  const [enter, setEnter] = useState(1);
  const [menu, setMenu] = useState<{control: ControlRef; opener: MenuOpener} | null>(null);
  const [pending, setPending] = useState<{control: ControlRef; value: unknown} | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [scheduling, setScheduling] = useState<ControlRef | null>(null);
  const railFocused = useRef(false);
  const railItems = useRef<Record<string, any>>({});
  const firstRef = useRef<any>(null);
  const lastTile = useRef<React.RefObject<any> | null>(null);
  /** What opened the sheet, to get the focus back; a tile's overlays go back to lastTile. */
  const sheetOpener = useRef<any>(null);
  const {rooms, statusByDevice} = house;

  useEffect(() => {
    if (!enter) return;
    const t = setTimeout(() => firstRef.current?.requestTVFocus?.(), 60);
    return () => clearTimeout(t);
  }, [enter]);

  // A room that went away (re-sync, removed) drops back to Home.
  useEffect(() => {
    if (typeof view !== 'string' && rooms.length && !rooms.some(r => r.id === view.room)) setView('home');
  }, [view, rooms]);

  const focusRail = (key: string) => railItems.current[key]?.requestTVFocus?.();
  const overlay = !!menu || !!pending || !!sheet || !!scheduling;
  useBack(() => {
    switch (homeBack(railFocused.current, view === 'home')) {
      case 'toRail':
        focusRail(keyOf(view));
        break;
      case 'toHomeView':
        setView('home');
        focusRail('home');
        break;
      case 'toLauncher':
        onExit();
    }
    return true;
  }, !overlay);

  const open = (v: HomeViewKey) => {
    setView(v);
    setEnter(n => n + 1);
  };
  const closeOverlay = () => {
    setMenu(null);
    setPending(null);
    setSheet(null);
    setScheduling(null);
    const opener = sheetOpener.current;
    sheetOpener.current = null;
    // The tile may have left with the menu (no longer a favourite).
    setTimeout(() => (opener ?? lastTile.current?.current ?? firstRef.current)?.requestTVFocus?.(), 60);
  };
  const openSheet = (which: Sheet, opener: any) => {
    sheetOpener.current = opener;
    setSheet(which);
  };
  const saveMe = async (more: {name?: string; avatar?: string}) => {
    setSaving(true);
    const ok = await me.save(more);
    setSaving(false);
    if (ok) closeOverlay();
  };
  const leaveMe = () => {
    me.clearError();
    closeOverlay();
  };
  const act = (control: ControlRef, value: unknown) => {
    if (needsConfirm(control.fn, house.isAdmin)) setPending({control, value});
    else house.send(control.device.id, control.fn.code, value);
  };
  const ctx: TileCtx = {house, act, openMenu: (control, opener) => setMenu({control, opener}), menuOpen: overlay, lastTile};

  const onCount = whatsOnRows(rooms, statusByDevice, house).reduce((n, g) => n + g.rows.length, 0);
  const offlineCount = offlineDevices(rooms, statusByDevice).reduce((n, g) => n + g.devices.length, 0);
  const scheduleFor = scheduling && scheduleTarget(scheduling.device, scheduling.fn);

  const railItem = (key: string | null, icon: IconName, label: string, onPress: (self: any) => void, badge?: string | null) => {
    const selected = key !== null && key === keyOf(view);
    const fg = selected ? (s.dark ? Tw.slate900 : Tw.white) : s.dark ? Tw.slate200 : Tw.slate700;
    return (
      <Focusable
        key={label + (key ?? '')}
        ref={(r: any) => {
          railItems.current[key ?? label] = r;
        }}
        label={label}
        radius={12}
        scale={1.03}
        onPress={() => onPress(railItems.current[key ?? label])}
        onFocus={() => (railFocused.current = true)}
        onBlur={() => (railFocused.current = false)}>
        <View style={[styles.railItem, selected && {backgroundColor: s.dark ? Tw.white : Tw.brand500}]}>
          <Icon name={icon} size={22} color={fg} />
          <Text style={[styles.railText, {color: fg}]} numberOfLines={1}>
            {label}
          </Text>
          {badge ? <Text style={[styles.badge, {color: selected ? fg : s.muted}]}>{badge}</Text> : null}
        </View>
      </Focusable>
    );
  };
  const railLabel = (text: string) => <Text style={[styles.railLabel, {color: s.faint}]}>{text.toUpperCase()}</Text>;

  let content: React.ReactNode;
  if (view === 'home') {
    content = <HomeView ctx={ctx} onCount={onCount} offlineCount={offlineCount} firstRef={firstRef} onWhatsOn={() => openSheet('whatsOn', firstRef.current)} onOffline={() => openSheet('offline', firstRef.current)} />;
  } else if (typeof view !== 'string') {
    const room = rooms.find(r => r.id === view.room);
    content = room ? <RoomView key={room.id} room={room} ctx={ctx} firstRef={firstRef} onUnlocked={() => setEnter(n => n + 1)} /> : null;
  } else if (view === 'routines') {
    content = <RoutinesView house={house} firstRef={firstRef} />;
  } else if (view === 'schedules') {
    content = <SchedulesView house={house} firstRef={firstRef} onEmpty={() => focusRail('schedules')} />;
  } else if (view === 'usage') {
    content = <UsageView session={session} firstRef={firstRef} />;
  } else {
    content = <SettingsView session={session} rooms={rooms} isAdmin={house.isAdmin} onChangeHub={onChangeHub} onSignOut={onSignOut} onEdit={openSheet} firstRef={firstRef} />;
  }

  return (
    <View style={[styles.screen, {backgroundColor: s.bg}]}>
      <TVFocusGuideView autoFocus style={styles.rail}>
        <ScrollView contentContainerStyle={styles.railList}>
          <View style={styles.railHead}>
            <Image source={require('../../assets/image/icon.png')} style={styles.logo} aria-label="Chandrabindu" />
            <Text style={[styles.railHouse, {color: s.title}]} numberOfLines={2}>
              {house.houseName}
            </Text>
          </View>
          {driveEnabled === true && <View style={styles.driveGap}>{railItem(null, 'hard-drive', 'Drive', onDrive)}</View>}
          {railItem('home', 'house', 'Home', () => open('home'))}
          {railLabel('Rooms')}
          {rooms
            .filter(r => r.devices.length > 0)
            .map(r => {
              const blocked = roomLocked(r);
              const n = r.devices.reduce((sum, d) => sum + d.functions.filter(f => countsAsOn(f, statusByDevice[d.id]?.values[f.code])).length, 0);
              return railItem(`room:${r.id}`, blocked ? 'lock' : roomIcon(r.name), r.name, () => open({room: r.id}), !blocked && n > 0 ? `${n}` : null);
            })}
          {railLabel('House')}
          {railItem('routines', 'wand-sparkles', 'Routines', () => open('routines'))}
          {railItem(null, 'lightbulb', "What's on", self => openSheet('whatsOn', self), `${onCount}`)}
          {railItem(null, 'wifi-off', 'Offline', self => openSheet('offline', self), offlineCount > 0 ? `${offlineCount}` : null)}
          {railItem('schedules', 'alarm-clock', 'Schedules', () => open('schedules'), house.schedules.length > 0 ? `${house.schedules.length}` : null)}
          {railItem('usage', 'bar-chart-3', 'Usage', () => open('usage'))}
          {railItem('settings', 'settings', 'Settings', () => open('settings'))}
          <View style={styles.driveGap} />
          {railItem(null, 'power-off', 'All off', self => openSheet('allOff', self))}
        </ScrollView>
      </TVFocusGuideView>
      {/* A guide per view: one whose focused child was removed (the last schedule, cancelled) never takes focus again. */}
      <TVFocusGuideView key={keyOf(view)} autoFocus style={styles.content}>
        {content}
      </TVFocusGuideView>
      {menu && (
        <TileMenu
          control={menu.control}
          opener={menu.opener}
          house={house}
          act={(c, v) => {
            // A question that follows keeps the focus, so it must not go back to the tile.
            if (needsConfirm(c.fn, house.isAdmin)) setMenu(null);
            else closeOverlay();
            act(c, v);
          }}
          onSchedule={() => {
            setMenu(null);
            setScheduling(menu.control);
          }}
          onClose={closeOverlay}
        />
      )}
      {pending && (
        <Confirm
          title="Protected control"
          message={`"${pending.control.fn.name}" is protected. Set it to ${valueLabel(pending.control.fn, pending.value)}?`}
          confirm="Yes"
          onCancel={closeOverlay}
          onConfirm={() => {
            house.send(pending.control.device.id, pending.control.fn.code, pending.value);
            closeOverlay();
          }}
        />
      )}
      {scheduling && scheduleFor && <ScheduleSheet control={scheduling} target={scheduleFor} house={house} onClose={closeOverlay} />}
      {sheet === 'whatsOn' && <WhatsOnSheet house={house} onClose={closeOverlay} />}
      {sheet === 'offline' && <OfflineSheet house={house} onClose={closeOverlay} />}
      {sheet === 'name' && (
        <Trap>
          <NameStep initial={me.name} done="Save" busy={saving} error={me.error} onDone={name => saveMe({name})} onBack={leaveMe} />
        </Trap>
      )}
      {sheet === 'avatar' && (
        <Trap>
          <AvatarStep address={me.address} avatars={me.avatars} current={me.avatar} busy={saving} error={me.error} onPick={avatar => saveMe({avatar})} onBack={leaveMe} />
        </Trap>
      )}
      {sheet === 'allOff' && <AllOffConfirm house={house} onClose={closeOverlay} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, flexDirection: 'row', paddingHorizontal: SAFE.h, paddingVertical: SAFE.v},
  rail: {width: 232},
  railList: {gap: 4, paddingHorizontal: 6, paddingBottom: 24},
  railHead: {flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 8, paddingBottom: 16},
  logo: {width: 44, height: 44, borderRadius: 11},
  railHouse: {flex: 1, fontSize: 20, fontWeight: '600'},
  driveGap: {paddingBottom: 8},
  railItem: {flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10},
  railText: {flex: 1, fontSize: 18, fontWeight: '500'},
  badge: {fontSize: 15, fontWeight: '600'},
  railLabel: {fontSize: 13, fontWeight: '600', letterSpacing: 0.6, paddingLeft: 12, paddingTop: 14, paddingBottom: 4},
  content: {flex: 1, marginLeft: 32},
});
