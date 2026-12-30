import type { ComponentType } from "react";
import type { Plays } from "@/lib/games/catalog";

export interface Person { id: string; name: string; photo: number }
export interface HostPerson extends Person { on: boolean; out: boolean; wave?: { what: string; n: number }; /** Still has to say they are 18 or older. */ asked: boolean }
interface Shared {
  phase: "shelf" | "lobby" | "playing";
  game: string | null;
  finished: boolean;
  /** Who left, when that ended the game because too few were left. */
  short: string | null;
  paused: boolean;
  /** With the 18+ cards: everything turns red. */
  adult: boolean;
  /** When the game's clock runs out, in this screen's own time. */
  endsAt: number | null;
  /** The hub's time is this screen's time less this. */
  skew: number;
  /** Everything the game has fed this screen so far (see Game.feed): one list that grows. */
  feed: { id: string; items: any[] } | null;
}
export interface HostRoom extends Shared { players: HostPerson[]; code: string | null; lights: string | null; oops: boolean; /** On the shelf only. */ plays?: Plays; view: any }
export interface PhoneRoom extends Shared {
  /** The TV went off; the game is held for it. */
  away: boolean;
  /** The code this phone came with is the one on the TV. */
  codeOk: boolean;
  me: Person | null; playing: boolean;
  /** Nothing is shown here until this person says they are 18 or older. */
  asks: boolean;
  /** If this player leaves now, the game is over for everyone. */
  endsIt: boolean;
  players: Person[]; view: any }

export interface Qr { url: string; code: string; size: number; path: string }

/** A game's screens on the TV (components/games/<id>/Tv.tsx). Each draws a whole 1280x720 page in its own look. */
export interface TvGame {
  Details: ComponentType<{ onStart: () => void; onHow: () => void }>;
  How: ComponentType<{ onStart: () => void }>;
  Lobby: ComponentType<{ people: HostPerson[]; qr: Qr | null; min: number; max: number | null; onStart: (how?: unknown) => void; onTap: (p: HostPerson) => void; adult: boolean; onAdult: (on: boolean) => void }>;
  Play: ComponentType<{ room: HostRoom; view: any; qr: Qr | null; who: (id: string) => Person; act: (type: string, data?: unknown) => void; onAgain: () => void; onMore: () => void; onOther: () => void }>;
}
/** A game's screens on a phone (components/games/<id>/Phone.tsx). */
export type PhoneGame = ComponentType<{ room: PhoneRoom; view: any; me: Person; who: (id: string) => Person; act: (type: string, data?: unknown) => void }>;
