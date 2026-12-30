// The games on the shelf: only what the shelf and a game's first page say about them. A game's rules (lib/games/<id>.ts)
// and its screens (components/games/<id>/) are loaded when it is played and never before, so nothing here may import one.
export type Mood = "laugh" | "talk" | "think" | "quick" | "luck";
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
  /** What it is good for, for the filters. */
  mood: Mood[];
  /** People can join while it is being played. */
  late?: true;
  /** Players send photos in it. */
  photos?: true;
  /** One line, for the shelf. */
  line: string;
}

export const GAMES: GameInfo[] = [
  { id: "liar", name: "Find the liar", min: 3, max: 10, place: "couch", minutes: 10, mood: ["laugh", "talk"], line: "Everyone knows the secret word, except one of you." },
  { id: "tambola", name: "Tambola", min: 3, keep: 2, max: 15, place: "couch", minutes: 20, mood: ["luck"], line: "Housie, with a caller who never gets tired." },
  { id: "photo", name: "Photo hunt", min: 3, max: 10, place: "feet", minutes: 15, mood: ["laugh"], photos: true, line: "Run, find it, photograph it, defend it." },
  { id: "bomb", name: "Defuse the bomb", min: 2, max: 6, place: "couch", minutes: 10, mood: ["talk", "think"], line: "One of you sees the bomb. The others have the manual." },
  { id: "draw", name: "Draw and guess", min: 2, max: 8, place: "couch", minutes: 15, mood: ["laugh", "quick"], line: "Terrible art, proudly hung." },
  { id: "close", name: "Too close", min: 2, max: 10, place: "couch", minutes: 10, mood: ["think"], line: "See a tiny piece, name the whole thing." },
  { id: "ludo", name: "Ludo", min: 2, max: 4, place: "couch", minutes: 30, mood: ["luck"], line: "The board on the TV, the dice in your hand." },
  { id: "tower", name: "Stack the tower", min: 1, max: null, place: "couch", minutes: 10, mood: ["quick"], late: true, line: "One block, one tap, one chance." },
  { id: "mind", name: "Mind range", min: 2, max: 2, place: "couch", minutes: 5, mood: ["think"], line: "Hide a number. Find theirs first." },
  { id: "uno", name: "Uno", min: 2, max: 10, place: "couch", minutes: 15, mood: ["luck", "laugh"], line: "Match the card. Remember to say it." },
  { id: "six", name: "Six hitter", min: 1, max: null, place: "couch", minutes: 10, mood: ["quick"], late: true, line: "Cricket with one tap: when, and which way." },
  { id: "half", name: "Cut in half", min: 1, max: 12, place: "couch", minutes: 5, mood: ["quick", "laugh"], late: true, line: "One straight cut. How fair can you be?" },
  { id: "number", name: "Make the number", min: 1, max: 12, place: "couch", minutes: 10, mood: ["think"], late: true, line: "Six numbers, one target, a ticking clock." },
];

export const gameInfo = (id: unknown): GameInfo | undefined => GAMES.find((g) => g.id === id);
export const keepOf = (g: GameInfo) => g.keep ?? g.min;
export const playersText = (g: GameInfo) => (g.max === null ? `${g.min} or more` : g.min === g.max ? `${g.min} players` : `${g.min} to ${g.max} players`);

/** What the filters ask, one answer each. Only answers that some game fits are offered. */
type Pick = { id: string; name: string; fits: (g: GameInfo) => boolean };
const people = (name: string, from: number, to = from): Pick => ({ id: String(from), name, fits: (g) => g.min <= from && (g.max ?? Infinity) >= to });
const mood = (id: Mood, name: string): Pick => ({ id, name, fits: (g) => g.mood.includes(id) });
export const ASKS: { key: "many" | "mood" | "time" | "place"; ask: string; picks: Pick[] }[] = [
  { key: "many", ask: "How many of you?", picks: [people("Just me", 1), people("2 players", 2), people("3 or 4", 3, 4), people("5 or 6", 5, 6), people("7 to 10", 7, 10), people("11 or more", 11)] },
  { key: "mood", ask: "In the mood for?", picks: [mood("laugh", "A good laugh"), mood("talk", "Talking it out"), mood("think", "Brain work"), mood("quick", "Quick hands"), mood("luck", "Pure luck")] },
  { key: "time", ask: "How long?", picks: [{ id: "5", name: "5 minutes", fits: (g) => g.minutes <= 5 }, { id: "10", name: "About 10", fits: (g) => g.minutes > 5 && g.minutes < 15 }, { id: "15", name: "15 or more", fits: (g) => g.minutes >= 15 }] },
  { key: "place", ask: "Where?", picks: [{ id: "couch", name: "On the couch", fits: (g) => g.place === "couch" }, { id: "feet", name: "On your feet", fits: (g) => g.place === "feet" }] },
];
export type Wants = Partial<Record<(typeof ASKS)[number]["key"], string>>;
/** What was picked, in the order it is asked. */
export const picked = (w: Wants) => ASKS.flatMap((a) => a.picks.filter((p) => p.id === w[a.key]).map((p) => ({ ...p, key: a.key })));
export const suits = (w: Wants): GameInfo[] => GAMES.filter((g) => picked(w).every((p) => p.fits(g)));

const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "");
/** By name, and from three letters on by what the shelf says about it too. Names that start with it come first. */
export function findGames(text: string): GameInfo[] {
  const t = plain(text), at = (g: GameInfo) => plain(g.name).indexOf(t);
  return GAMES.filter((g) => at(g) >= 0 || (t.length > 2 && plain(g.line).includes(t))).sort((a, b) => Number(at(b) === 0) - Number(at(a) === 0));
}
