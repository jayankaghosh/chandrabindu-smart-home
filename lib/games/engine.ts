// What a game is to the hub. A game holds only its own rules: who is in the room, selfies, rejoining, clocks, pausing and
// the house lights belong to the room (room.ts).

/** Who did what. "clock" is the timer a game set with `after`; "gone" is a player who left or was removed, "come" one who joined
 * a game that takes latecomers. "back" is the end of a pause that lasted `ms`, for a game that keeps times of its own. */
export type Act =
  | { by: "player"; id: string; type: string; data?: unknown }
  | { by: "host"; type: string; data?: unknown }
  | { by: "clock"; type: string }
  | { by: "gone"; id: string }
  | { by: "come"; id: string }
  | { by: "back"; ms: number };

/** The best anyone in this house ever did in a game. */
export interface GameRecord { score: number; name: string; at: number; /** The same, for a game that also comes in a long version. */ long?: GameRecord }

export interface Ctx {
  /** Everyone playing, in the order they joined. Someone who left is no longer here. */
  players: readonly string[];
  name(id: string): string;
  /** Run `act({ by: "clock", type })` in `ms`. A game has one clock: a new one replaces it. The room sends its end to every screen. */
  after(ms: number, type: string): void;
  stop(): void;
  /** The game is over: its last screen stays up until the host plays again or picks another game. */
  finish(): void;
  now(): number;
  /** Forget a photo a player sent: only the ones a game still shows are kept. */
  drop(photo: string): void;
  record(): GameRecord | null;
  keep(record: GameRecord): void;
  /** Words, pictures and the like this house has already had in this game, on other evenings too, and how to add to them: the whole list each time. */
  used(): string[];
  use(list: string[]): void;
  random(): number;
  shuffle<T>(list: readonly T[]): T[];
  /** The house lights the host lent the game. Does nothing when there are none. See lights.ts for the limit. */
  blink(): void;
}

/** `tv` and `phone` are all that ever leaves the hub, so a secret goes only into the `phone` of the player who may see it. */
export interface Game<S = any> {
  /** `last` is the finished game when the same one is played again: scores and used words carry on from it. */
  start(ctx: Ctx, last?: S, how?: unknown): S;
  /** Changes `s`. Anything that isn't allowed right now is ignored: phones send late taps. */
  act(s: S, a: Act, ctx: Ctx): void;
  tv(s: S, ctx: Ctx): unknown;
  phone(s: S, id: string, ctx: Ctx): unknown;
  /**
   * A list that only ever grows, like the lines of a drawing. Each screen is sent just what it hasn't had yet. A new `id`
   * starts it again. `null` asks for the TV's.
   */
  feed?(s: S, player: string | null): { id: string; items: readonly unknown[] } | null;
}

/** How hard the host wants it: relaxed for a table with children, tricky for grown-ups. Playing again keeps it. */
export type Level = "easy" | "hard";
export const levelOf = (how: unknown, last?: { level?: Level }): Level => {
  const asked = (how as { level?: unknown } | undefined)?.level;
  return asked === "easy" || asked === "hard" ? asked : last?.level ?? "hard";
};
/** `n` things the house hasn't had yet. When they run out it starts over, with the longest ago first. */
export function fresh<T>(ctx: Pick<Ctx, "used" | "use" | "shuffle">, all: readonly T[], n: number, name: (x: T) => string, kind?: (x: T) => string): T[] {
  const used = ctx.used(), at = new Map(used.map((u, i) => [u, i]));
  const unseen = ctx.shuffle(all.filter((x) => !at.has(name(x))));
  const again = all.filter((x) => at.has(name(x))).sort((a, b) => at.get(name(a))! - at.get(name(b))!);
  const list = [...unseen, ...again], kinds = new Set<string>();
  // One of every kind before a second of any.
  const firsts = kind ? list.filter((x) => !kinds.has(kind(x)) && kinds.add(kind(x))) : list;
  const got = [...firsts, ...list.filter((x) => !firsts.includes(x))].slice(0, n), names = got.map(name);
  ctx.use([...used.filter((u) => !names.includes(u)), ...names]);
  return got;
}
