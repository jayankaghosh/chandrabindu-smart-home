// What counts toward the "N on" badges (home, room list, room switcher, panel
// headers): switches that are on, and fans running at any speed. Protected
// controls (meant to stay on) and the panel child lock never count. Other
// enums (a bulb's work_mode) and integers (brightness, colour temperature,
// countdown) are settings, not things that are "on", so they are left out.
// No runtime imports, so the node tests can load this file directly.
import type { DeviceFunction, Room } from "./types";

/** A fan speed control: an Enum whose every option is a number ("0" = off). */
export function isFanLevel(fn: DeviceFunction): boolean {
  return fn.type === "Enum" && (fn.range?.length ?? 0) > 0 && fn.range!.every((v) => /^\d+$/.test(v));
}

export function countsAsOn(fn: DeviceFunction, value: unknown): boolean {
  if (fn.protected || fn.code === "child_lock") return false;
  if (fn.type === "Boolean") return value === true;
  if (isFanLevel(fn)) return value !== undefined && value !== null && String(value) !== "" && Number(value) > 0;
  return false;
}

type Status = Record<string, { reachable?: boolean | null; values?: Record<string, unknown> } | undefined>;

export interface WhatsOnRow {
  deviceId: string;
  code: string;
  name: string;
  deviceName: string;
  /** A fan's current level ("50"); undefined for switches. */
  speed?: string;
  offValue: false | "0";
  /** In a password-locked room this session hasn't unlocked. */
  locked: boolean;
}

/** Everything behind the "N on" badge, by room in house order (rooms with nothing on are left out). */
export function whatsOn(rooms: Room[] | null, statusByDevice: Status): { roomId: string; roomName: string; rows: WhatsOnRow[] }[] {
  return (rooms ?? [])
    .map((room) => {
      const locked = !!room.locked && room.unlocked === false;
      const rows = room.devices.flatMap((d) => {
        const vals = statusByDevice[d.id]?.values ?? {};
        if (d.bluetooth) return [];
        return d.functions
          .filter((f) => countsAsOn(f, vals[f.code]))
          .map((f): WhatsOnRow => {
            const fan = isFanLevel(f);
            return { deviceId: d.id, code: f.code, name: f.name || d.name, deviceName: d.name, speed: fan ? String(vals[f.code]) : undefined, offValue: fan ? "0" : false, locked };
          });
      });
      return { roomId: room.id, roomName: room.name, rows };
    })
    .filter((g) => g.rows.length > 0);
}

/** Devices behind the "N offline" badge, by room in house order, with their switch and fan names. */
export function offlineDevices(rooms: Room[] | null, statusByDevice: Status): { roomId: string; roomName: string; devices: { id: string; name: string; controls: string[] }[] }[] {
  return (rooms ?? [])
    .map((room) => ({
      roomId: room.id,
      roomName: room.name,
      devices: room.devices
        .filter((d) => statusByDevice[d.id]?.reachable === false)
        .map((d) => ({
          id: d.id,
          name: d.name,
          controls: d.functions.filter((f) => f.code !== "child_lock" && (f.type === "Boolean" || isFanLevel(f))).map((f) => f.name || d.name),
        })),
    }))
    .filter((g) => g.devices.length > 0);
}
