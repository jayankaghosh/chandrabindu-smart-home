// What the player's Lights panel offers: this TV's room, then the person's favourites elsewhere, then the routines.
import {createContext} from 'react';
import type {Room} from '../shared';
import {isTileShown, roomLocked, tilesOf} from './controls';
import type {ControlRef, House} from './Tile';

/** The house, for screens inside Drive. Null without one. */
export const HouseContext = createContext<House | null>(null);

/** Never offered over a film: anything protected, the main power switch, button locks, Bluetooth and locked rooms. */
const offered = ({room, device, fn}: ControlRef) => tilesOf(device).includes(fn) && isTileShown(device, fn) && !fn.protected && !fn.superProtected && !roomLocked(room);
const controlsIn = (room: Room): ControlRef[] => room.devices.flatMap(device => device.functions.map(fn => ({room, device, fn})));

/** Rooms worth picking for this TV. */
export const pickableRooms = (rooms: Room[]) => rooms.filter(r => r.devices.length > 0 && !roomLocked(r));

export function lightsFor(house: Pick<House, 'rooms' | 'favourites'>, roomId: string): {room: Room | null; here: ControlRef[]; favourites: ControlRef[]} {
  const room = pickableRooms(house.rooms).find(r => r.id === roomId) ?? null;
  const all = house.rooms.flatMap(controlsIn).filter(offered);
  return {
    room,
    here: all.filter(c => c.room.id === room?.id),
    favourites: house.favourites.flatMap(f => all.find(c => c.device.id === f.deviceId && c.fn.code === f.code && c.room.id !== room?.id) ?? []),
  };
}
