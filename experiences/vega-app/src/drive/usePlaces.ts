// Where this person left the films, episodes and series, on this TV or any other device of theirs.
import {useEffect, useState} from 'react';
import {request} from '../api/hub';
import {entries, resumeKey, seriesKey, set} from '../api/storage';
import {Places} from './library';
import {createPlaceSync, Person} from './placeSync';

export type PlacesOf = Person & {lanBase: string | null; token: string};
const KEYS = {films: resumeKey, series: seriesKey};
/** A page waits for the places, so not for long. */
const WAIT_MS = 2500;

export const places = createPlaceSync<PlacesOf>({
  read: ({hubId, username}) =>
    Promise.all([entries(resumeKey(hubId, username, '')), entries(seriesKey(hubId, username, ''))]).then(
      ([films, series]) => ({films, series}),
      () => ({films: {}, series: {}}),
    ),
  write: ({hubId, username}, kind, key, value) => set(KEYS[kind](hubId, username, key), value).catch(() => {}),
  send: async ({lanBase, token}, body) => {
    if (!lanBase) throw new Error('away');
    return request<Places>(lanBase, '/api/drive/places', {token, method: 'PUT', body, timeoutMs: WAIT_MS});
  },
});

/** Null until read. Read on mount: each page mounts again when the player closes, and so picks up the new places. */
export function usePlaces({hubId, username, lanBase, token}: PlacesOf): Places | null {
  const [now, setNow] = useState<Places | null>(null);
  useEffect(() => {
    let live = true;
    places.sync({hubId, username, lanBase, token}).then(p => live && setNow(p));
    return () => {
      live = false;
    };
  }, [hubId, username, lanBase, token]);
  return now;
}
