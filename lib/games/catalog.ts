// The games on the shelf: only what the shelf and a game's first page say about them. A game's rules (lib/games/<id>.ts)
// and its screens (components/games/<id>/) are loaded when it is played and never before, so nothing here may import one.
/** party: for a loud evening of adults. */
export type Mood = "party" | "laugh" | "talk" | "think" | "quick" | "luck";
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
  /** It has 18+ cards, chosen in its lobby. */
  adult?: true;
  /** Players sing into their phones. A browser only hears them over https, so this game's code opens that address. */
  mic?: true;
  /** One line, for the shelf. */
  line: string;
}

export const GAMES: GameInfo[] = [
  { id: "liar", name: "Secret word spy", min: 3, max: 10, place: "couch", minutes: 10, mood: ["party", "laugh", "talk", "think"], adult: true, line: "One of you has the wrong word, and doesn't know it." },
  { id: "tambola", name: "Tambola", min: 3, keep: 2, max: 15, place: "couch", minutes: 20, mood: ["luck"], line: "Housie, with a caller who never gets tired." },
  { id: "photo", name: "Photo hunt", min: 3, max: 10, place: "feet", minutes: 15, mood: ["party", "laugh"], photos: true, line: "Run, find it, photograph it, defend it." },
  { id: "bomb", name: "Defuse the bomb", min: 2, max: 6, place: "couch", minutes: 10, mood: ["party", "talk", "think"], line: "One of you sees the bomb. The others have the manual." },
  { id: "draw", name: "Draw and guess", min: 2, max: 8, place: "couch", minutes: 15, mood: ["party", "laugh"], line: "Terrible art, proudly hung." },
  { id: "close", name: "Too close", min: 2, max: 10, place: "couch", minutes: 10, mood: ["think"], line: "See a tiny piece, name the whole thing." },
  { id: "ludo", name: "Ludo", min: 2, max: 4, place: "couch", minutes: 30, mood: ["luck"], line: "The board on the TV, the dice in your hand." },
  { id: "tower", name: "Stack the tower", min: 1, max: null, place: "couch", minutes: 10, mood: ["quick"], late: true, line: "One block, one tap, one chance." },
  { id: "mind", name: "Mind range", min: 2, max: 2, place: "couch", minutes: 5, mood: ["think"], line: "Hide a number. Find theirs first." },
  { id: "uno", name: "Uno", min: 2, max: 10, place: "couch", minutes: 15, mood: ["party", "luck", "laugh"], line: "Match the card. Remember to say it." },
  { id: "six", name: "Six hitter", min: 1, max: null, place: "couch", minutes: 10, mood: ["quick"], late: true, line: "Twelve overs of cricket: pick the side, time the press." },
  { id: "half", name: "Cut in half", min: 1, max: 12, place: "couch", minutes: 5, mood: ["quick", "laugh"], late: true, line: "One straight cut. How fair can you be?" },
  { id: "number", name: "Make the number", min: 1, max: 12, place: "couch", minutes: 10, mood: ["think"], late: true, line: "Six numbers, one target, a ticking clock." },
  { id: "missing", name: "What's missing?", min: 1, max: 12, place: "couch", minutes: 5, mood: ["quick", "think"], late: true, line: "Look at the tray. Look again. What changed?" },
  { id: "antakshari", name: "Antakshari", min: 2, max: 14, place: "couch", minutes: 20, mood: ["party", "laugh", "talk"], late: true, line: "Two teams, one letter, and songs you half remember." },
  { id: "woods", name: "Something in the woods", min: 4, max: 12, place: "couch", minutes: 5, mood: ["party", "think", "quick"], line: "Hide. The fire is out, and one of you is hunting." },
  { id: "say", name: "Don't say it", min: 2, max: 10, place: "couch", minutes: 15, mood: ["party", "laugh", "talk", "think"], adult: true, line: "Make them guess it without the obvious words." },
  { id: "mime", name: "Act it out", min: 2, max: 10, place: "feet", minutes: 15, mood: ["party", "laugh"], adult: true, line: "One minute, no words, no dignity." },
  { id: "lost", name: "Bad translator", min: 2, max: 12, place: "couch", minutes: 10, mood: ["party", "laugh", "think"], adult: true, line: "Famous things, explained very badly." },
  { id: "alibi", name: "Alibi", min: 2, max: 8, place: "couch", minutes: 15, mood: ["party", "laugh", "talk", "think"], adult: true, line: "Explain yourself, and hide the odd words." },
  { id: "plead", name: "Defend the impossible", min: 2, max: 8, place: "feet", minutes: 15, mood: ["party", "laugh", "talk", "think"], adult: true, line: "Argue for something nobody could believe." },
  { id: "who", name: "Who am I?", min: 2, max: 8, place: "couch", minutes: 15, mood: ["party", "laugh", "talk", "think"], adult: true, line: "Everyone knows who you are, except you." },
  { id: "fib", name: "Fake it", min: 3, max: 8, place: "couch", minutes: 10, mood: ["party", "laugh", "talk", "think"], adult: true, line: "Hide the truth among your best lies." },
  { id: "dare", name: "Truth or dare", min: 2, max: 10, place: "couch", minutes: 20, mood: ["party", "laugh", "talk"], adult: true, line: "The bottle picks. The room decides." },
  { id: "blank", name: "Fill in the blank", min: 3, max: 10, place: "couch", minutes: 20, mood: ["party", "laugh"], adult: true, line: "Finish the sentence. Make the judge cry laughing." },
  { id: "advice", name: "Worst advice", min: 3, max: 8, place: "couch", minutes: 15, mood: ["party", "laugh", "talk"], adult: true, line: "Real problems. Terrible help." },
  { id: "sing", name: "Hit the note", min: 1, max: null, place: "couch", minutes: 10, mood: ["quick", "laugh", "party"], late: true, mic: true, line: "Your voice flies the ball. The planks don't move." },
];

export const gameInfo = (id: unknown): GameInfo | undefined => GAMES.find((g) => g.id === id);
/** The hub's own address with https, which it only has without a port: a hub under development stays as it is. */
export const secure = (url: string) => url.replace(/^http:(\/\/[^/:]+)(?=\/|$)/, "https:$1");
export const keepOf = (g: GameInfo) => g.keep ?? g.min;
export const playersText = (g: GameInfo) => (g.max === null ? `${g.min} or more` : g.min === g.max ? `${g.min} players` : `${g.min} to ${g.max} players`);

/** What this house has played: how often and when each game was last started, and how many were in the last one. */
export interface Plays { people?: number; games: Record<string, { n: number; at: number }> }

/** A way to narrow the shelf down. */
export interface Tag { id: string; name: string; like: number; fits: (g: GameInfo) => boolean }
/** How many of us there are, chosen from its own menu: the games that many can play. */
export const HEADS: Tag[] = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12].map((n) => ({ id: `n${n}`, name: `${n}+ players`, like: 0, fits: (g) => g.min <= n && (g.max ?? Infinity) >= n }));
const mood = (id: Mood, name: string, like = 0): Tag => ({ id, name, like, fits: (g) => g.mood.includes(id) });
/** Every way there is, for this house at this hour. `like`: how early to offer it. */
export function tags(plays: Plays, hour: number): Tag[] {
  const late = hour >= 19 || hour < 4, tried = Object.keys(plays.games).length;
  return [
    mood("party", "Party night", late ? 1.4 : 0.5),
    { id: "adult", name: "18+", like: late ? 0.5 : 0.2, fits: (g) => !!g.adult },
    mood("laugh", "A good laugh", 0.3), mood("talk", "Talk and bluff", 0.3), mood("think", "Brain work", 0.3), mood("quick", "Quick hands"), mood("luck", "Pure luck"),
    { id: "short", name: "10 minutes or less", like: 0.1, fits: (g) => g.minutes <= 10 },
    { id: "feet", name: "On your feet", like: 0, fits: (g) => g.place === "feet" },
    ...(tried ? [{ id: "new", name: "Not played yet", like: 0.4, fits: (g: GameInfo) => !plays.games[g.id] }] : []),
  ];
}
export const suits = (on: Tag[]): GameInfo[] => GAMES.filter((g) => on.every((t) => t.fits(g)));
/** What is worth asking next: only what leaves some games and takes some away, no two that come to the same, the most telling first. */
export function offers(all: Tag[], on: Tag[]): Tag[] {
  const now = suits(on), seen = new Set<string>();
  return all
    .filter((t) => !on.includes(t))
    .map((t) => ({ t, left: now.filter(t.fits) }))
    .filter(({ left }) => left.length > 0 && left.length < now.length)
    .map(({ t, left }) => ({ t, key: left.map((g) => g.id).join(), rank: t.like + (2 * Math.min(left.length, now.length - left.length)) / now.length }))
    .sort((a, b) => b.rank - a.rank)
    .filter(({ key }) => !seen.has(key) && seen.add(key))
    .map(({ t }) => t);
}
/** One of these, more likely the longer it hasn't been played. Never the one that was just suggested, if there is another. */
export function surprise(list: GameInfo[], plays: Plays, but?: string, random = Math.random): GameInfo | undefined {
  const old = list.filter((g) => g.id !== but || list.length === 1).sort((a, b) => (plays.games[a.id]?.at ?? 0) - (plays.games[b.id]?.at ?? 0));
  const first = old.filter((g) => !plays.games[g.id]), from = first.length ? first : old.slice(0, Math.ceil(old.length / 2));
  return from[Math.floor(random() * from.length)];
}

const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "");
const about = (g: GameInfo) => plain(g.line + tags({ games: {} }, 0).filter((x) => x.fits(g)).map((x) => x.name).join(" "));
/** By name, and from three letters on by what the shelf says about it or what it is good for ("party", "brain"). Names that start with it come first. */
export function findGames(text: string): GameInfo[] {
  const t = plain(text), at = (g: GameInfo) => plain(g.name).indexOf(t);
  return GAMES.filter((g) => at(g) >= 0 || (t.length > 2 && about(g).includes(t))).sort((a, b) => Number(at(b) === 0) - Number(at(a) === 0));
}
