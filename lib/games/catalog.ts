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
  /** People can join while it is being played. */
  late?: true;
  /** Players send photos in it. */
  photos?: true;
  /** One line, for the shelf. */
  line: string;
}

export const GAMES: GameInfo[] = [
  { id: "liar", name: "Find the liar", min: 3, max: 10, place: "couch", minutes: 10, line: "Everyone knows the secret word, except one of you." },
  { id: "tambola", name: "Tambola", min: 3, keep: 2, max: 15, place: "couch", minutes: 20, line: "Housie, with a caller who never gets tired." },
  { id: "photo", name: "Photo hunt", min: 3, max: 10, place: "feet", minutes: 15, photos: true, line: "Run, find it, photograph it, defend it." },
  { id: "bomb", name: "Defuse the bomb", min: 2, max: 6, place: "couch", minutes: 10, line: "One of you sees the bomb. The others have the manual." },
  { id: "draw", name: "Draw and guess", min: 2, max: 8, place: "couch", minutes: 15, line: "Terrible art, proudly hung." },
  { id: "close", name: "Too close", min: 2, max: 10, place: "couch", minutes: 10, line: "See a tiny piece, name the whole thing." },
  { id: "ludo", name: "Ludo", min: 2, max: 4, place: "couch", minutes: 30, line: "The board on the TV, the dice in your hand." },
  { id: "tower", name: "Stack the tower", min: 1, max: null, place: "couch", minutes: 10, late: true, line: "One block, one tap, one chance." },
  { id: "mind", name: "Mind range", min: 2, max: 2, place: "couch", minutes: 5, line: "Hide a number. Find theirs first." },
  { id: "uno", name: "Uno", min: 2, max: 10, place: "couch", minutes: 15, line: "Match the card. Remember to say it." },
  { id: "six", name: "Six hitter", min: 1, max: null, place: "couch", minutes: 10, late: true, line: "Cricket with one tap: when, and which way." },
  { id: "half", name: "Cut in half", min: 1, max: 12, place: "couch", minutes: 5, late: true, line: "One straight cut. How fair can you be?" },
  { id: "number", name: "Make the number", min: 1, max: 12, place: "couch", minutes: 10, late: true, line: "Six numbers, one target, a ticking clock." },
];

export const gameInfo = (id: unknown): GameInfo | undefined => GAMES.find((g) => g.id === id);
export const keepOf = (g: GameInfo) => g.keep ?? g.min;
export const playersText = (g: GameInfo) => (g.max === null ? `${g.min} or more` : g.min === g.max ? `${g.min} players` : `${g.min} to ${g.max} players`);

const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "");
/** By name, and from three letters on by what the shelf says about it too. Names that start with it come first. */
export function findGames(text: string): GameInfo[] {
  const t = plain(text), at = (g: GameInfo) => plain(g.name).indexOf(t);
  return GAMES.filter((g) => at(g) >= 0 || (t.length > 2 && plain(g.line).includes(t))).sort((a, b) => Number(at(b) === 0) - Number(at(a) === 0));
}
