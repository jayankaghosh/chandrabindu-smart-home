// What a sound is made of. No sound is a file: each is a few notes, worked out by the screen as it plays (sound.ts), so
// sounds take no room on the hub and next to none in a TV's memory. Nothing here touches the screen: tests read it too.

/** Wave (sine, triangle, square, saw, or n for noise), from Hz, to Hz, seconds, loudness 0..1, and when it starts. For noise the Hz are what is let through. */
export type Note = [wave: "s" | "t" | "q" | "w" | "n", from: number, to: number, length: number, loud: number, at?: number];
/** A sound by its name in the kit, how many seconds from now, and how many half tones higher. */
export type Cue = string | [name: string, wait?: number, up?: number];

/** A game's own sounds (components/games/<id>/sounds.ts). */
export interface Sounds {
  join: Note[];
  start: Note[];
  /** When the game is over. null: `on` says it itself, for a game that can end badly. */
  win: Note[] | null;
  kit: Record<string, Note[]>;
  /** For how many of the last seconds the clock is heard, if at all. */
  tick?(v: any): number;
  /** How much of the tune behind the game is left: 1 as usual, less while people talk, 0 while it must be quiet. */
  music?(v: any): number;
  /** What is heard when the TV's picture goes from `was` to `v`. `now` is the hub's time. */
  on(v: any, was: any, now: number): Cue[];
}

const hz = (key: number) => 440 * 2 ** ((key - 69) / 12);
/** Notes one after another: half tones above `key` (60 is the middle C), "." is a rest, "0+4+7" sounds together. */
export const tune = (wave: Note[0], key: number, line: string, step: number, loud = 0.12, long = 1.6): Note[] =>
  line.split(" ").flatMap((x, i) => (x === "." ? [] : x.split("+").map((n): Note => [wave, hz(key + +n), hz(key + +n), step * long, loud / Math.sqrt(x.split("+").length), i * step])));
export const later = (sound: Note[], by: number): Note[] => sound.map(([w, f, t, l, v, at = 0]) => [w, f, t, l, v, at + by]);
/** Many short bursts, at times that look like chance and are always the same. */
const burst = (n: number, over: number, one: (r: number) => Note): Note[] => Array.from({ length: n }, (_, i) => { const r = (Math.sin(i * 12.9898) * 43758.5453) % 1, x = Math.abs(r), b = one(x); return [b[0], b[1], b[2], b[3], b[4], (i / n) * over + x * 0.05] as Note; });

export const click = (f = 1800, loud = 0.1): Note[] => [["t", f, f * 0.7, 0.05, loud]];
export const pop = (f = 420, loud = 0.14): Note[] => [["s", f, f * 2.2, 0.09, loud]];
export const thud = (f = 130, loud = 0.35): Note[] => [["s", f, f * 0.4, 0.22, loud], ["n", 400, 120, 0.08, loud * 0.5]];
export const whoosh = (from = 400, to = 2600, length = 0.35, loud = 0.12): Note[] => [["n", from, to, length, loud * 2]];
export const claps = (n = 26, over = 1.3, loud = 0.12): Note[] => burst(n, over, (r) => ["n", 1100 + r * 1500, 900, 0.07, loud * (1 + r)]);
export const rattle = (n = 8, over = 0.6, f = 900, loud = 0.14): Note[] => burst(n, over, (r) => ["t", f + r * f, f * 0.6, 0.04, loud]);
export const buzzer = (f = 150, length = 0.45, loud = 0.09): Note[] => [["w", f, f * 0.94, length, loud], ["q", f * 1.01, f * 0.95, length, loud * 0.6]];
export const drums = (n = 14, over = 0.9): Note[] => Array.from({ length: n }, (_, i): Note => ["n", 260 + i * 12, 180, 0.07, 0.2 + 0.3 * (i / n), (i / n) * over]);

const size = (x: unknown): number => (Array.isArray(x) ? x.length : x && typeof x === "object" ? Object.keys(x).length : typeof x === "number" ? x : 0);
/** There is more of it than before. */
export const more = (a: unknown, b: unknown) => size(a) > size(b);
export const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
/** The step it has just come to, or null while it stays in the same one. `n` tells two rounds apart. */
export const reached = (v: any, was: any, n: string = "n"): string | null => (v.step !== was.step || v[n] !== was[n] ? v.step : null);

/** Act it out and Don't say it (Cards.tsx). */
export const cardCues: Sounds["on"] = (v, was) => {
  const step = reached(v, was, "turn"), last = more(v.done, was.done) ? v.done.at(-1).how : null;
  return [...(step === "ready" ? ["turn"] : step === "play" ? ["go"] : step === "recap" ? ["time"] : []), ...(last ? [last] : [])];
};
/** Fill in the blank and Worst advice (Deck.tsx). */
export const deckCues: Sounds["on"] = (v, was) => {
  const step = reached(v, was);
  if (step) return step === "play" ? ["deal"] : step === "vote" ? ["flip"] : step === "show" ? ["show"] : [];
  return more(v.played, was.played) ? ["card"] : more(v.voted, was.voted) ? ["tap"] : [];
};
