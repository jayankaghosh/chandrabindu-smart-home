// One folder's listing, fetched once per Drive session. A failed listing is tried again next time.
import {useEffect, useState} from 'react';
import {request} from '../api/hub';
import {DriveEntry} from './titles';

const lists = new Map<string, Promise<DriveEntry[]>>();

export function loadFolder(lanBase: string, token: string, folder: string): Promise<DriveEntry[]> {
  const key = `${lanBase}|${token}|${folder}`;
  let p = lists.get(key);
  if (!p) {
    const path = folder ? `&path=${encodeURIComponent(folder)}` : '';
    p = request<{entries?: DriveEntry[]}>(lanBase, `/api/drive/list?scope=shared${path}&sort=name&order=asc`, {token}).then(
      r => r.entries ?? [],
    );
    p.catch(() => lists.delete(key));
    lists.set(key, p);
  }
  return p;
}

export function useFolder(lanBase: string, token: string, folder: string): DriveEntry[] | null {
  const [entries, setEntries] = useState<DriveEntry[] | null>(null);
  useEffect(() => {
    let live = true;
    setEntries(null);
    loadFolder(lanBase, token, folder)
      .then(e => live && setEntries(e))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [lanBase, token, folder]);
  return entries;
}
