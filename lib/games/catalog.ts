// The games on the shelf: only what the shelf and a game's first page say about them. A game's rules (lib/games/<id>.ts)
// and its screens (components/games/<id>/) are loaded when it is played and never before, so nothing here may import one.
export interface GameInfo {
  id: string;
  name: string;
  min: number;
  /** The fewest it can go on with when someone leaves, if that isn't `min`. Below it the room ends the game for everyone. */
  keep?: number;
  /** null = as many as like to play. */
  max: number | null;
  place: "couch" | "feet";
  minutes: number;
  /** One line, for the shelf. */
  line: string;
}

export const GAMES: GameInfo[] = [
  { id: "liar", name: "Find the liar", min: 3, max: 10, place: "couch", minutes: 10, line: "Everyone knows the secret word, except one of you." },
];

export const gameInfo = (id: unknown): GameInfo | undefined => GAMES.find((g) => g.id === id);
export const keepOf = (g: GameInfo) => g.keep ?? g.min;
export const playersText = (g: GameInfo) => (g.max === null ? `${g.min} or more` : `${g.min} to ${g.max} players`);
