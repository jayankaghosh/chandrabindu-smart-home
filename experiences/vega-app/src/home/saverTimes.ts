// This TV's own screensaver times. The house's (set by an admin on the phone or the web) count until one is picked here.
import {useEffect, useState} from 'react';
import {get, set} from '../api/storage';

type Times = {idle: number | null; photo: number | null};
type Key = keyof Times;

export const IDLE_CHOICES = [60, 120, 300, 600, 900];
export const PHOTO_CHOICES = [10, 30, 60, 120, 300];
export const timeLabel = (sec: number) => (sec < 60 ? `${sec} s` : `${sec / 60} min`);

const watchers = new Set<(key: Key, sec: number) => void>();

export function setSaverTime(key: Key, sec: number) {
  set(`screensaver-${key}`, String(sec));
  watchers.forEach(f => f(key, sec));
}

/** Seconds, or null where none was picked on this TV. */
export function useSaverTimes(): Times {
  const [times, setTimes] = useState<Times>({idle: null, photo: null});
  useEffect(() => {
    let live = true;
    const change = (key: Key, sec: number) => setTimes(t => ({...t, [key]: sec}));
    watchers.add(change);
    for (const key of ['idle', 'photo'] as Key[])
      get(`screensaver-${key}`).then(
        v => live && Number(v) > 0 && setTimes(t => ({...t, [key]: t[key] ?? Number(v)})),
        () => {},
      );
    return () => {
      live = false;
      watchers.delete(change);
    };
  }, []);
  return times;
}
