import {actionableRows, actionLabel, blockHint, blockOf, customMinutes, houseBlocked, isChildLock, isListed, isTileShown, lanDevice, needsConfirm, offValue, primaryValue, relTime, roomLocked, scheduleOptions, scheduleTarget, stepValue, tileColumns, validDelay, whatsOnRows} from '../src/home/controls';

const fn = (o: any) => ({code: 'switch_1', name: 'Light', type: 'Boolean', ...o});
const dev = (functions: any[], o: any = {}) => ({id: 'd1', name: 'Panel', category: 'kg', online: true, roomId: 'r1', functions, ...o});
const room = (devices: any[], o: any = {}) => ({id: 'r1', name: 'Hall', devices, ...o});
const ctx = {appLocked: false, setupIncomplete: false, isAdmin: false, offline: false};
const FAN = fn({code: 'fan', name: 'Fan', type: 'Enum', range: ['0', '25', '50', '75', '100']});

describe('blockOf', () => {
  const d = dev([]), r = room([d]);
  it('orders the blocks', () => {
    const everything = {...ctx, appLocked: true, setupIncomplete: true, offline: true};
    expect(blockOf(everything, r as any, dev([], {bluetooth: true}) as any, fn({superProtected: true}))).toBe('appLocked');
    expect(blockOf({...everything, appLocked: false}, r as any, dev([], {bluetooth: true}) as any, fn({}))).toBe('setup');
    expect(blockOf({...ctx, offline: true}, r as any, dev([], {bluetooth: true}) as any, fn({}))).toBe('bluetooth');
    expect(blockOf(ctx, room([], {locked: true, unlocked: false}) as any, d as any, fn({superProtected: true}))).toBe('roomLocked');
  });
  it('treats protected, child lock and super-protected', () => {
    expect(blockOf(ctx, r as any, d as any, fn({protected: true}))).toBe('adminOnly');
    expect(blockOf({...ctx, isAdmin: true}, r as any, d as any, fn({protected: true}))).toBe('none');
    expect(blockOf(ctx, r as any, d as any, fn({code: 'child_lock'}))).toBe('adminOnly');
    expect(blockOf({...ctx, isAdmin: true}, r as any, d as any, fn({superProtected: true}))).toBe('superProtected');
  });
  it('is offline only when nothing else applies; an unlocked room is open', () => {
    expect(blockOf({...ctx, offline: true}, r as any, d as any, fn({}))).toBe('offline');
    expect(blockOf(ctx, room([], {locked: true, unlocked: true}) as any, d as any, fn({}))).toBe('none');
    expect(blockHint('superProtected')).toBe('Always on');
    expect(blockHint('none')).toBeNull();
  });
});

describe('stepValue', () => {
  it('steps enums and stops at the ends', () => {
    expect(stepValue(FAN, '25', 1)).toBe('50');
    expect(stepValue(FAN, '100', 1)).toBeNull();
    expect(stepValue(FAN, '0', -1)).toBeNull();
    expect(stepValue(FAN, 'x', 1)).toBe('25');
  });
  it('steps integers on the grid', () => {
    const a = fn({type: 'Integer', min: 10, max: 1000, step: 1});
    expect(stepValue(a, 10, 1)).toBe(109);
    expect(stepValue(a, 1000, 1)).toBeNull();
    expect(stepValue(a, 995, 1)).toBe(1000);
    expect(stepValue(fn({type: 'Integer', min: 0, max: 255, step: 5}), 0, 1)).toBe(25);
    expect(stepValue(fn({type: 'Integer'}), 0, 1)).toBe(10);
  });
});

describe('primaryValue', () => {
  it('toggles, cycles and flips', () => {
    expect(primaryValue(fn({}), true)).toBe(false);
    expect(primaryValue(FAN, '100')).toBe('0');
    const i = fn({type: 'Integer', min: 10, max: 1000});
    expect(primaryValue(i, 10)).toBe(1000);
    expect(primaryValue(i, 500)).toBe(10);
  });
});

it('tileColumns', () => {
  expect(tileColumns(1500)).toBe(8);
  expect(tileColumns(100)).toBe(1);
});

describe('scheduleTarget', () => {
  it('pairs dimmers with their switch', () => {
    const dim = fn({code: 'bright_value_2', type: 'Integer'});
    const d = dev([dim, fn({code: 'switch_led_1'}), fn({code: 'switch_led_2'})]);
    expect(scheduleTarget(d as any, dim)?.code).toBe('switch_led_2');
    const single = dev([fn({code: 'bright_value', type: 'Integer'}), fn({code: 'switch_led'})]);
    expect(scheduleTarget(single as any, single.functions[0])?.code).toBe('switch_led');
  });
  it('refuses protected switches and fans without an off level', () => {
    expect(scheduleTarget(dev([]) as any, fn({protected: true}))).toBeNull();
    expect(scheduleTarget(dev([]) as any, fn({type: 'Enum', range: ['25', '50']}))).toBeNull();
    expect(scheduleTarget(dev([]) as any, FAN)).toBe(FAN);
  });
  it('refuses a super-protected switch that is not protected, and a child lock', () => {
    expect(scheduleTarget(dev([]) as any, fn({superProtected: true}))).toBeNull();
    expect(scheduleTarget(dev([]) as any, fn({code: 'child_lock'}))).toBeNull();
  });
});

describe('whatsOnRows', () => {
  const st = (id: string, values: any) => ({[id]: {reachable: true, values}});
  it('lists a fan with its speed and off value', () => {
    const g = whatsOnRows([room([dev([FAN])]) as any], st('d1', {fan: '50'}), ctx);
    expect(g[0].rows[0]).toMatchObject({speed: '50', offValue: '0', actionable: true});
    expect(offValue(FAN)).toBe('0');
    expect(offValue(fn({}))).toBe(false);
  });
  it('drops the lifeline and Bluetooth, marks locked rooms', () => {
    const life = fn({protected: true, superProtected: true});
    expect(whatsOnRows([room([dev([life])]) as any], st('d1', {switch_1: true}), ctx)).toEqual([]);
    expect(whatsOnRows([room([dev([fn({})], {bluetooth: true})]) as any], st('d1', {switch_1: true}), ctx)).toEqual([]);
    const g = whatsOnRows([room([dev([fn({})])], {locked: true, unlocked: false}) as any], st('d1', {switch_1: true}), ctx);
    expect(g[0].rows[0]).toMatchObject({actionable: false, block: 'roomLocked'});
    expect(actionableRows(g)).toEqual([]);
  });
  it('gives Turn all off only the switches and fans it may send to, even for an admin', () => {
    const open = dev([fn({code: 's1'}), FAN, fn({code: 's2', protected: true}), fn({code: 's3', superProtected: true}), fn({code: 'child_lock'})]);
    const rooms = [room([open, dev([fn({})], {id: 'bt', bluetooth: true}), dev([fn({})], {id: 'off'})]), room([dev([fn({})], {id: 'lk'})], {id: 'r2', locked: true, unlocked: false})];
    const status = {
      d1: {reachable: true, values: {s1: true, fan: '50', s2: true, s3: true, child_lock: true}},
      bt: {reachable: true, values: {switch_1: true}},
      off: {reachable: false, values: {switch_1: true}},
      lk: {reachable: true, values: {switch_1: true}},
    };
    const admin = {...ctx, isAdmin: true};
    expect(actionableRows(whatsOnRows(rooms as any, status, admin)).map(r => r.code)).toEqual(['s1', 'fan']);
    expect(actionableRows(whatsOnRows(rooms as any, status, {...admin, appLocked: true}))).toEqual([]);
  });
  it('drops a super-protected switch even when it is not protected', () => {
    const life = fn({superProtected: true});
    expect(whatsOnRows([room([dev([life])]) as any], st('d1', {switch_1: true}), ctx)).toEqual([]);
  });
  it('is empty without status', () => {
    expect(whatsOnRows([room([dev([fn({})])]) as any], {}, ctx)).toEqual([]);
  });
});

describe('isListed', () => {
  it('lists switches, enums and dimmers, but not child lock or other types', () => {
    expect(isListed(fn({}))).toBe(true);
    expect(isListed(FAN)).toBe(true);
    expect(isListed(fn({type: 'Integer'}))).toBe(true);
    expect(isListed(fn({code: 'child_lock'}))).toBe(false);
    expect(isListed(fn({type: 'String'}))).toBe(false);
  });
});

describe('the shared rules the UI calls', () => {
  it('needsConfirm: only a protected control, only for an admin', () => {
    expect(needsConfirm(fn({protected: true}), true)).toBe(true);
    expect(needsConfirm(fn({protected: true}), false)).toBe(false);
    expect(needsConfirm(fn({}), true)).toBe(false);
  });
  it('roomLocked: locked and not yet unlocked', () => {
    expect(roomLocked(room([], {locked: true, unlocked: false}) as any)).toBe(true);
    expect(roomLocked(room([], {locked: true, unlocked: true}) as any)).toBe(false);
    expect(roomLocked(room([], {locked: true}) as any)).toBe(false);
    expect(roomLocked(room([]) as any)).toBe(false);
  });
  it('isTileShown: listed types, no child lock, no Bluetooth', () => {
    expect(isTileShown(dev([]) as any, fn({}))).toBe(true);
    expect(isTileShown(dev([]) as any, fn({type: 'String'}))).toBe(false);
    expect(isTileShown(dev([]) as any, fn({code: 'child_lock'}))).toBe(false);
    expect(isTileShown(dev([], {bluetooth: true}) as any, fn({}))).toBe(false);
    expect(isChildLock(fn({code: 'child_lock'}))).toBe(true);
    expect(lanDevice(dev([], {bluetooth: true}) as any)).toBe(false);
    expect(lanDevice(dev([]) as any)).toBe(true);
  });
});

describe('schedules', () => {
  it('offers on and off for a switch, every speed for a fan', () => {
    expect(scheduleOptions(fn({}))).toEqual([{value: true, label: 'Turn on'}, {value: false, label: 'Turn off'}]);
    expect(scheduleOptions(FAN).slice(0, 3)).toEqual([{value: '0', label: 'Off'}, {value: '25', label: 'On · Low'}, {value: '50', label: 'On · Medium'}]);
  });
  it('names what a schedule will do', () => {
    expect(actionLabel(fn({}), false)).toBe('Turn off');
    expect(actionLabel(FAN, '0')).toBe('Turn off');
    expect(actionLabel(FAN, '75')).toBe('On at High');
    expect(actionLabel(undefined, '75')).toBe('On at 75');
  });
  it('takes 1 minute to 7 days', () => {
    expect(customMinutes('1', '30')).toBe(90);
    expect(customMinutes('', '')).toBe(0);
    expect([0, 1, 10080, 10081].map(validDelay)).toEqual([false, true, true, false]);
  });
  it('says when', () => {
    const at = (min: number) => relTime(min * 60_000, 0);
    expect([0, 15, 60, 80, 1440, 3060].map(at)).toEqual(['any moment', 'in 15 min', 'in 1 h', 'in 1 h 20 min', 'in 1 d', 'in 2 d 3 h']);
  });
});

it('houseBlocked: the app lock and the unfinished setup stop routines and All off', () => {
  expect(houseBlocked(ctx)).toBe(false);
  expect(houseBlocked({...ctx, appLocked: true})).toBe(true);
  expect(houseBlocked({...ctx, setupIncomplete: true})).toBe(true);
});
