// The one TV this program draws for: what its pages say besides what they draw, on its way to the TV app.
import type { Say } from "./talk";
import type { El } from "./tree";

export const screen = {
  back: () => {},
  /** Changes when another page is shown: the focus then starts afresh. */
  page: "",
  root: null as El | null,
  /** The app can move things after a lead (nodes.ts). */
  leads: false,
  /** Where a page itself wants the focus. */
  focusTo: null as number | null,
  say: (_: Say) => {},
  /** Made before, and the hub still has it. */
  has: (_name: string) => false as boolean,
  made: (_name: string, _body: Uint8Array, _type: string) => {},
  /** Something changed that isn't drawn by React. */
  changed: () => {},
};
/** Where the hub hands out what is made here. */
export const MADE = "/api/games/made/";
