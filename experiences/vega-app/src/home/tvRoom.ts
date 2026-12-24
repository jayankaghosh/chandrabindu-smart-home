// Which room this TV stands in, for the player's Lights panel. Kept on this TV only, so each TV has its own.
import {useCallback, useEffect, useState} from 'react';
import {get, set} from '../api/storage';

const keyOf = (hubId: string) => `tv-room:${hubId}`;
const watchers = new Set<(hubId: string, roomId: string) => void>();

/** The room's id ('' until one is picked) and the way to change it. */
export function useTvRoom(hubId: string): [string, (roomId: string) => void] {
  const [room, setRoom] = useState('');
  useEffect(() => {
    let live = true;
    let changed = false;
    setRoom('');
    const change = (hub: string, id: string) => {
      if (hub !== hubId) return;
      changed = true;
      setRoom(id);
    };
    watchers.add(change);
    get(keyOf(hubId)).then(
      v => live && !changed && v && setRoom(v),
      () => {},
    );
    return () => {
      live = false;
      watchers.delete(change);
    };
  }, [hubId]);
  const pick = useCallback(
    (roomId: string) => {
      set(keyOf(hubId), roomId).catch(() => {});
      watchers.forEach(f => f(hubId, roomId));
    },
    [hubId],
  );
  return [room, pick];
}
