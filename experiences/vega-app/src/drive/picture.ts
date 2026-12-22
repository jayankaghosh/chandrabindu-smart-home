// Which picture a card loads. Port of the poster ?: thumb choice in TvLibrary.kt.
import {DriveKind} from './titles';

/** poster: undefined while a video's folder is still being listed, null when it has none. A video waits for that answer so it never loads both pictures. */
export function pickPicture(kind: DriveKind, thumb: string | null, poster: string | null | undefined): string | null {
  if (kind !== 'video') return thumb;
  return poster === undefined ? null : poster ?? thumb;
}
