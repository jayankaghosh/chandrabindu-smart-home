// What a game is to the hub. A game holds only its own rules: who is in the room, selfies, rejoining, clocks, pausing and
// the house lights belong to the room (room.ts).

/** Who did what. "clock" is the timer a game set with `after`; "gone" is a player who left or was removed. */
export type Act =
  | { by: "player"; id: string; type: string; data?: unknown }
  | { by: "host"; type: string; data?: unknown }
  | { by: "clock"; type: string }
  | { by: "gone"; id: string };

export interface Ctx {
  /** Everyone playing, in the order they joined. Someone who left is no longer here. */
  players: readonly string[];
  name(id: string): string;
  /** Run `act({ by: "clock", type })` in `ms`. A game has one clock: a new one replaces it. The room sends its end to every screen. */
  after(ms: number, type: string): void;
  stop(): void;
  /** The game is over: its last screen stays up until the host plays again or picks another game. */
  finish(): void;
  random(): number;
  shuffle<T>(list: readonly T[]): T[];
  /** The house lights the host lent the game. Does nothing when there are none. See lights.ts for the limit. */
  blink(): void;
}

/** `tv` and `phone` are all that ever leaves the hub, so a secret goes only into the `phone` of the player who may see it. */
export interface Game<S = any> {
  /** `last` is the finished game when the same one is played again: scores and used words carry on from it. */
  start(ctx: Ctx, last?: S): S;
  /** Changes `s`. Anything that isn't allowed right now is ignored: phones send late taps. */
  act(s: S, a: Act, ctx: Ctx): void;
  tv(s: S, ctx: Ctx): unknown;
  phone(s: S, id: string, ctx: Ctx): unknown;
}
