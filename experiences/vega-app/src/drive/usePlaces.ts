// Where this person left the films, episodes and series on this TV.
import {useEffect, useState} from 'react';
import {entries, resumeKey, seriesKey} from '../api/storage';
import {Places} from './library';

/** Null until read. Read on mount: each page mounts again when the player closes, and so picks up the new places. */
export function usePlaces(hubId: string, username: string): Places | null {
  const [places, setPlaces] = useState<Places | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([entries(resumeKey(hubId, username, '')), entries(seriesKey(hubId, username, ''))])
      .catch(() => [{}, {}])
      .then(([films, series]) => live && setPlaces({films, series}));
    return () => {
      live = false;
    };
  }, [hubId, username]);
  return places;
}
