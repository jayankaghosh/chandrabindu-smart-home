// Client mirror of the rules the hub enforces (HomeState.block, TvStep, Schedules on Android).
import {enumLabel, whatsOn, isFanLevel, isOn, MAX_DELAY_MIN} from '../shared';
import type {WhatsOnRow, Room, UiDevice, DeviceFunction} from '../shared';

export type Block = 'none' | 'appLocked' | 'setup' | 'bluetooth' | 'roomLocked' | 'superProtected' | 'adminOnly' | 'offline';
export type BlockCtx = {appLocked: boolean; setupIncomplete: boolean; isAdmin: boolean; offline: boolean};

export const isChildLock = (fn: DeviceFunction) => fn.code === 'child_lock';
/** A password-locked room that is not open yet. */
export const roomLocked = (room: Room) => !!room.locked && room.unlocked === false;
/** While the app is locked or not set up yet, nothing in the house can be run or switched. */
export const houseBlocked = (ctx: Pick<BlockCtx, 'appLocked' | 'setupIncomplete'>) => ctx.appLocked || ctx.setupIncomplete;
/** Bluetooth panels cannot be reached over the LAN, so they get no tiles and no reads. */
export const lanDevice = (device: UiDevice) => !device.bluetooth;
/** A protected control asks an admin to confirm before it is sent. */
export const needsConfirm = (fn: DeviceFunction, isAdmin: boolean) => !!fn.protected && isAdmin;

export function blockOf(ctx: BlockCtx, room: Room, device: UiDevice, fn: DeviceFunction): Block {
  if (ctx.appLocked) return 'appLocked';
  if (ctx.setupIncomplete) return 'setup';
  if (!lanDevice(device)) return 'bluetooth';
  if (roomLocked(room)) return 'roomLocked';
  if (fn.superProtected) return 'superProtected';
  if ((fn.protected || isChildLock(fn)) && !ctx.isAdmin) return 'adminOnly';
  if (ctx.offline) return 'offline';
  return 'none';
}

const HINTS: Partial<Record<Block, string>> = {
  superProtected: 'Always on',
  offline: 'Offline',
  roomLocked: 'Room locked',
  adminOnly: 'Admin only',
  bluetooth: 'Bluetooth',
};
export const blockHint = (b: Block): string | null => HINTS[b] ?? null;

export const isListed = (fn: DeviceFunction) => ['Boolean', 'Enum', 'Integer'].includes(fn.type) && !isChildLock(fn);
/** A one-outlet plug is its switch; everything else shows every listed control. */
export const tilesOf = (d: UiDevice): DeviceFunction[] => {
  const plugSwitch = d.plug ? d.functions.find(f => f.type === 'Boolean' && !isChildLock(f)) : undefined;
  return plugSwitch ? [plugSwitch] : d.functions.filter(isListed);
};
/** A control that gets a tile on a favourites list. */
export const isTileShown = (device: UiDevice, fn: DeviceFunction) => isListed(fn) && lanDevice(device);

/** Left/right on a focused fan or dimmer: null at either end, so the key moves focus instead. */
export function stepValue(fn: DeviceFunction, current: unknown, dir: 1 | -1): unknown | null {
  if (fn.type === 'Enum') {
    const range = fn.range ?? [];
    const i = Math.max(0, range.indexOf(String(current ?? '')));
    return range[i + dir] ?? null;
  }
  if (fn.type !== 'Integer') return null;
  const low = fn.min ?? 0;
  const high = Math.max(fn.max ?? 100, low + 1);
  const grid = Math.max(fn.step ?? 1, 1);
  const step = Math.max(grid, Math.round((high - low) / 10 / grid) * grid);
  const cur = Number(current);
  const now = Math.min(Math.max(Number.isFinite(cur) && current != null ? cur : low, low), high);
  const raw = Math.min(Math.max(now + dir * step, low), high);
  const snapped = raw === low || raw === high ? raw : low + Math.round((raw - low) / grid) * grid;
  return snapped === now ? null : snapped;
}

/** The one-tap value: toggle a switch, cycle a fan's levels, flip a dimmer between min and max. */
export function primaryValue(fn: DeviceFunction, current: unknown): unknown {
  if (fn.type === 'Boolean') return current !== true;
  if (fn.type === 'Enum') {
    const range = fn.range ?? [];
    if (!range.length) return null;
    return range[(range.indexOf(String(current ?? '')) + 1) % range.length];
  }
  if (fn.type === 'Integer') return isOn(fn, current) ? fn.min ?? 0 : fn.max ?? 100;
  return null;
}

export const tileColumns = (widthPx: number, tile = 170, gap = 16) => Math.max(1, Math.floor((widthPx + gap) / (tile + gap)));

const isFanEnum = (fn: DeviceFunction) => isFanLevel(fn) && (fn.range ?? []).includes('0') && fn.range!.length > 1;
const schedulable = (d: UiDevice, fn: DeviceFunction) =>
  lanDevice(d) && !fn.protected && !fn.superProtected && !isChildLock(fn) && (fn.type === 'Boolean' || isFanEnum(fn));

/** The control a tile's schedule acts on (a dimmer uses its on/off switch), or null for none. */
export function scheduleTarget(device: UiDevice, fn: DeviceFunction): DeviceFunction | null {
  if (fn.type !== 'Integer') return schedulable(device, fn) ? fn : null;
  const switches = device.functions.filter((f) => f.type === 'Boolean' && schedulable(device, f));
  // Pair by channel number (bright_value_2 -> switch_led_2), else the only switch there is.
  const channel = /_(\d+)$/.exec(fn.code)?.[1];
  if (channel) return switches.find((f) => f.code.endsWith(`_${channel}`)) ?? null;
  return switches.length === 1 ? switches[0] : null;
}

/** The quick delays, in minutes. */
export const DELAYS = [
  {min: 15, label: '15 min'},
  {min: 30, label: '30 min'},
  {min: 60, label: '1 h'},
  {min: 120, label: '2 h'},
  {min: 240, label: '4 h'},
];
export const scheduleOptions = (target: DeviceFunction): {value: boolean | string; label: string}[] =>
  target.type === 'Boolean'
    ? [
        {value: true, label: 'Turn on'},
        {value: false, label: 'Turn off'},
      ]
    : (target.range ?? []).map(v => ({value: v, label: v === '0' ? 'Off' : `On · ${enumLabel(v, target)}`}));
/** Custom hours and minutes as typed; blanks count as zero. */
export const customMinutes = (hours: string, minutes: string) => (Number(hours) || 0) * 60 + (Number(minutes) || 0);
export const validDelay = (min: number) => min >= 1 && min <= MAX_DELAY_MIN;

/** "in 1 h 20 min", "in 2 d 3 h", "any moment". */
export function relTime(runAt: number, now: number): string {
  const min = Math.round((runAt - now) / 60_000);
  if (min < 1) return 'any moment';
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  const parts = d ? [`${d} d`, h && `${h} h`] : [h && `${h} h`, m && `${m} min`];
  return `in ${parts.filter(Boolean).join(' ')}`;
}

export function actionLabel(fn: DeviceFunction | undefined, value: unknown): string {
  if (typeof value === 'boolean') return value ? 'Turn on' : 'Turn off';
  if (value === '0') return 'Turn off';
  return `On at ${fn ? enumLabel(String(value), fn) : String(value)}`;
}

export const offValue = (fn: DeviceFunction): false | '0' => (fn.type === 'Boolean' ? false : '0');

type Status = Parameters<typeof whatsOn>[1];
export type WhatsOnGroup = {roomId: string; roomName: string; rows: (WhatsOnRow & {block: Block; actionable: boolean})[]};

/** What makes up the "N on" count, minus the lifeline, each row with what blocks it, if anything. */
export function whatsOnRows(rooms: Room[] | null, status: Status, ctx: Omit<BlockCtx, 'offline'>): WhatsOnGroup[] {
  const byId = new Map((rooms ?? []).map((r) => [r.id, r]));
  return whatsOn(rooms, status)
    .map((g) => {
      const room = byId.get(g.roomId)!;
      const rows = g.rows.flatMap((row) => {
        const device = room.devices.find((d) => d.id === row.deviceId)!;
        const fn = device.functions.find((f) => f.code === row.code)!;
        if (fn.superProtected) return [];
        const offline = status[device.id]?.reachable === false;
        const block = blockOf({...ctx, offline}, room, device, fn);
        return [{...row, block, actionable: block === 'none'}];
      });
      return {...g, rows};
    })
    .filter((g) => g.rows.length > 0);
}

/** Protected switches that are off, and whether every one has a value yet (an offline panel lists none). A locked room's can't be read. */
export function protectedOff(rooms: Room[], status: Status) {
  const all = rooms.flatMap(room =>
    roomLocked(room)
      ? []
      : room.devices.filter(lanDevice).flatMap(device => device.functions.filter(fn => fn.protected && fn.type === 'Boolean' && !isChildLock(fn)).map(fn => ({room, device, fn}))),
  );
  return {
    refs: all.filter(({device, fn}) => status[device.id]?.values?.[fn.code] === false),
    known: rooms.length > 0 && all.every(({device, fn}) => status[device.id]?.values?.[fn.code] !== undefined),
  };
}

export const actionableRows = (groups: WhatsOnGroup[]) => groups.flatMap((g) => g.rows.filter((r) => r.actionable));
