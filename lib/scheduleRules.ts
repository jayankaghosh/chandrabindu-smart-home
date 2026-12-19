// What a one-time schedule may act on, and input validation. No runtime
// imports, so the browser (to hide "Schedule…") and the API share it.

import type { DeviceFunction, Room, UiDevice } from "./types";

export const MAX_DELAY_MIN = 7 * 24 * 60;

const isFanEnum = (fn: DeviceFunction) =>
  fn.type === "Enum" && !!fn.range && fn.range.includes("0") && fn.range.length > 1 && fn.range.every((r) => /^\d+$/.test(r));

/** Can this control itself be scheduled? Switches and fan speeds only. */
export function isSchedulable(device: UiDevice, fn: DeviceFunction): boolean {
  if (device.bluetooth || fn.protected || fn.superProtected || fn.code === "child_lock") return false;
  return fn.type === "Boolean" || isFanEnum(fn);
}

/** The control a tile's "Schedule…" acts on (a dimmer uses its on/off switch), or null to hide it. */
export function scheduleTarget(device: UiDevice, fn: DeviceFunction): DeviceFunction | null {
  if (fn.type !== "Integer") return isSchedulable(device, fn) ? fn : null;
  const switches = device.functions.filter((f) => f.type === "Boolean" && isSchedulable(device, f));
  // Pair by channel number (bright_value_2 -> switch_led_2), else the only switch there is.
  const channel = fn.code.match(/_(\d+)$/)?.[1];
  if (channel) return switches.find((f) => f.code.endsWith(`_${channel}`)) ?? null;
  return switches.length === 1 ? switches[0] : null;
}

/** Validate a new schedule against the live model. Throws with a message for the user. */
export function validateSchedule(
  rooms: Room[],
  input: { deviceId?: unknown; code?: unknown; value?: unknown; delayMin?: unknown },
  now: number,
): { deviceId: string; code: string; value: boolean | string; runAt: number; roomId: string } {
  const { deviceId, code, value, delayMin } = input;
  if (typeof delayMin !== "number" || !Number.isInteger(delayMin) || delayMin < 1 || delayMin > MAX_DELAY_MIN)
    throw new Error("Pick a delay between 1 minute and 7 days");
  const device = rooms.flatMap((r) => r.devices).find((d) => d.id === deviceId);
  const fn = device?.functions.find((f) => f.code === code);
  if (!device || !fn) throw new Error("Unknown control");
  if (!isSchedulable(device, fn)) throw new Error("This control can't be scheduled");
  const ok = fn.type === "Boolean" ? typeof value === "boolean" : typeof value === "string" && fn.range!.includes(value);
  if (!ok) throw new Error(`That isn't a valid setting for ${fn.name}`);
  return { deviceId: device.id, code: fn.code, value: value as boolean | string, runAt: now + delayMin * 60_000, roomId: device.roomId };
}
