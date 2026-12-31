// The one TV this program draws for: what its pages say besides what they draw, on its way to the TV app.
import type { El } from "./tree";

export interface Say {
  /** A sound to play: its address on the hub, and in how many ms. */
  play?: { src: string; in: number }[];
  /** Everything that sounds stops. */
  quiet?: 1;
  /** The tune: null for none. The app moves to `loud` softly. */
  music?: { src: string; loud: number } | null;
  /** Said aloud, by a TV that can. */
  say?: string;
  /** Small things the pages remember, such as "no sound", kept by the app and sent back with its next hello. */
  keep?: Record<string, string>;
  /** Out of Game Nights. */
  leave?: 1;
}
export const screen = {
  back: () => {},
  /** Changes when another page is shown: the focus then starts afresh. */
  page: "",
  root: null as El | null,
  /** Where a page itself wants the focus. */
  focusTo: null as number | null,
  say: (_: Say) => {},
  made: (_name: string, _body: Uint8Array, _type: string) => {},
  /** Something changed that isn't drawn by React. */
  changed: () => {},
};
/** Where the hub hands out what is made here. */
export const MADE = "/api/games/made/";
