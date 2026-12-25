// Whether this person reads the time on a 12-hour or 24-hour clock. Kept on the hub with their name and picture.
import {useSyncExternalStore} from 'react';

export type TimeFormat = '12' | '24';
let format: TimeFormat = '12';
const listeners = new Set<() => void>();

export function setTimeFormat(f: unknown) {
  format = f === '24' ? '24' : '12';
  listeners.forEach(l => l());
}
export const timeFormat = () => format;
export const useTimeFormat = () =>
  useSyncExternalStore(l => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, timeFormat);
