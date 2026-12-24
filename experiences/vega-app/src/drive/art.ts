// Which pictures a card tries, best first. The library names them; a video it doesn't list may have its own beside it.
import {createContext, useContext, useEffect, useState} from 'react';
import {fileUrl, thumbUrl} from '../api/hub';
import {DriveCard} from './library';
import {artwork, DriveEntry} from './titles';
import {loadFolder} from './useFolder';

/** Where cards fetch their pictures: Drive's LAN address (null off the home Wi-Fi) and the session token. */
export const DriveAuth = createContext<{lanBase: string | null; token: string}>({lanBase: null, token: ''});

export type Art = {poster?: string; backdrop?: string};

/** The paths of a card's own pictures. Undefined while the folder of a video the library has none for is still being listed. */
export function useArt({entry, series, wanted}: DriveCard): Art | undefined {
  const {lanBase, token} = useContext(DriveAuth);
  const {poster, backdrop} = series ?? entry;
  const known = !lanBase || !!wanted || entry.kind !== 'video' || !!poster || !!backdrop;
  const folder = series ? series.folder : entry.parent, name = series ? '' : entry.name;
  const [found, setFound] = useState<Art>();
  useEffect(() => {
    if (known) return;
    let live = true;
    setFound(undefined);
    // A flattened listing can hold deeper shared items; only siblings count.
    loadFolder(lanBase!, token, folder).then(
      list => {
        const a = artwork(name, list.filter(f => f.parent === folder));
        if (live) setFound({poster: a.poster?.path, backdrop: a.backdrop?.path});
      },
      () => live && setFound({}),
    );
    return () => {
      live = false;
    };
  }, [known, lanBase, token, folder, name]);
  return known ? {poster, backdrop: backdrop ?? poster} : found;
}

/** The hub's small copy of a picture, then the file itself. */
const picture = (lanBase: string, path?: string) => (path ? [thumbUrl(lanBase, path), fileUrl(lanBase, path)] : []);
const frame = (lanBase: string, e: DriveEntry) => (e.kind === 'text' ? [] : [thumbUrl(lanBase, e.path)]);

/** A card's picture: a poster when it stands `tall`; lying down, an episode's own frame or the wide picture. */
export function cardPictures(lanBase: string | null, card: DriveCard, tall: boolean, art: Art | undefined): string[] {
  if (!lanBase || card.wanted || !art) return [];
  const own = tall ? art.poster : art.backdrop;
  return card.episode ? [...frame(lanBase, card.entry), ...picture(lanBase, own)] : [...picture(lanBase, own), ...frame(lanBase, card.entry)];
}

/** What fills the screen: the wide picture (or poster) as the hub's 1280-wide copy, that file itself (a big one takes tens of MB to show), then a frame. */
export function backdrops(lanBase: string | null, card: DriveCard, art: Art | undefined): {path: string; url: string}[] {
  if (!lanBase || card.wanted || !art) return [];
  const own = art.backdrop ?? art.poster;
  return [
    ...(own ? [{path: own, url: thumbUrl(lanBase, own, true)}, {path: own, url: fileUrl(lanBase, own)}] : []),
    {path: card.entry.path, url: thumbUrl(lanBase, card.entry.path, true)},
  ];
}
