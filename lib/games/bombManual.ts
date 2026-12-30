// The manual of a bomb. A new one is written for every bomb, so there is nothing to learn by heart: the hub makes the rules, sends
// each expert their pages, and checks against the very same rules.
import type { Ctx, Level } from "./engine.ts";

export const PAGES = ["wires", "pictures", "lamp", "maze", "button", "words", "colours"] as const;
export type Page = (typeof PAGES)[number];
/** The ones that read easily, for a table with children. */
const EASY: Page[] = ["wires", "pictures", "lamp", "maze", "button"];

type Dice = Pick<Ctx, "random" | "shuffle">;
const upto = (d: Dice, n: number) => Math.floor(d.random() * n);
const pick = <T>(d: Dice, list: readonly T[]): T => list[upto(d, list.length)];

// ---- wires: lines of rules, and the first that fits counts
export const WIRES = ["red", "blue", "yellow", "white", "black"] as const;
export type Wire = (typeof WIRES)[number];
type Test = { is: "none" | "two" | "many" | "first" | "last"; c: Wire } | { is: "odd" } | { is: "even" } | { is: "twins" };
/** A place counted from 0 (-1 is the last one), or the first or last of a colour. */
type Cut = number | { of: "first" | "last"; c: Wire };
export interface Rule { when: Test | null; cut: Cut }

const PLACE = ["first", "second", "third", "fourth", "fifth"];
export function fits(t: Test | null, wires: readonly Wire[], serial: string): boolean {
  if (!t) return true;
  const digit = Number(serial.at(-1));
  if (t.is === "odd") return digit % 2 === 1;
  if (t.is === "even") return digit % 2 === 0;
  if (t.is === "twins") return wires.some((w, i) => w === wires[i + 1]);
  const n = wires.filter((w) => w === t.c).length;
  return t.is === "none" ? !n : t.is === "two" ? n === 2 : t.is === "many" ? n > 1 : wires.at(t.is === "first" ? 0 : -1) === t.c;
}
export function sayRule({ when: t, cut }: Rule): [string, string] {
  const where = typeof cut === "number" ? (cut < 0 ? "last" : PLACE[cut]) : `${cut.of} ${cut.c}`;
  const say = !t ? "Otherwise" : t.is === "odd" || t.is === "even" ? `Serial number ends in an ${t.is} number?` : t.is === "twins" ? "Two of the same colour next to each other?"
    : t.is === "none" ? `No ${t.c}?` : t.is === "two" ? `Exactly two ${t.c}?` : t.is === "many" ? `More than one ${t.c}?` : `Is the ${t.is} one ${t.c}?`;
  return [say, `${t ? "Cut" : "cut"} the ${where}.`];
}
const ruleFor = (rules: Rule[], wires: readonly Wire[], serial: string) => rules.findIndex((r) => fits(r.when, wires, serial));
export function rightWire(m: WireManual, wires: readonly Wire[], serial: string): number {
  const { cut } = m[wires.length][ruleFor(m[wires.length], wires, serial)];
  return typeof cut === "number" ? (cut < 0 ? wires.length - 1 : cut) : cut.of === "first" ? wires.indexOf(cut.c) : wires.lastIndexOf(cut.c);
}
/** `say` is what the experts read. */
export type WireManual = Record<number, (Rule & { say: [string, string] })[]>;
function wireRules(d: Dice, lines: number): WireManual {
  return Object.fromEntries([3, 4, 5].map((n) => {
    const c = d.shuffle(WIRES), places = d.shuffle([...Array(n - 1).keys(), -1]);
    const tests = d.shuffle<Test>([{ is: "none", c: c[0] }, { is: n > 3 ? "two" : "many", c: c[1] }, { is: "last", c: c[2] }, { is: "first", c: c[3] }, { is: d.random() < 0.5 ? "odd" : "even" }, { is: "twins" }]);
    const rules: Rule[] = tests.slice(0, lines).map((when, i) =>
      ({ when, cut: (when.is === "two" || when.is === "many") && d.random() < 0.7 ? { of: d.random() < 0.5 ? "first" : "last", c: when.c } : places[i % n] }));
    return [n, [...rules, { when: null, cut: places[lines % n] }].map((r) => ({ ...r, say: sayRule(r) }))];
  }));
}

// ---- pictures: only one column has all four of a bomb's
export const PICTURES = ["ball", "boots", "bulb", "camera", "duck", "elephant", "fruit", "hat", "vase", "watch"];
function pictureColumns(d: Dice): string[][] {
  for (;;) {
    const cols: string[][] = [];
    // Two columns that share four pictures could both be the right one.
    for (let tries = 0; cols.length < 5 && tries < 200; tries++) {
      const c = d.shuffle(PICTURES).slice(0, 6);
      if (cols.every((o) => o.filter((p) => c.includes(p)).length < 4)) cols.push(c);
    }
    if (cols.length === 5) return cols;
  }
}
/** The order to press them in. */
export const order = (cols: string[][], pictures: string[]) => cols.find((c) => pictures.every((p) => c.includes(p)))!.filter((p) => pictures.includes(p));

// ---- lamp: a number for the dial, and words that change it
export const LAMPS = ["red", "green", "blue", "white"] as const;
export type Lamp = (typeof LAMPS)[number];
const LABELS = ["HOLD", "PRESS", "HOT", "COLD", "OPEN", "SHUT", "PULL", "STOP"];
export type Twist = "add" | "less" | "other";
export interface LampManual { dial: Record<Lamp, [number, number]>; twist: Record<string, Twist> }
export interface LampPart { lamp: Lamp; blinks: boolean; label: string }
export function rightDial(m: LampManual, l: LampPart): number {
  const twist = m.twist[l.label], blinks = twist === "other" ? !l.blinks : l.blinks;
  return m.dial[l.lamp][blinks ? 1 : 0] + (twist === "add" ? 1 : twist === "less" ? -1 : 0);
}

// ---- maze: walls only the experts can see
/** What is open from each square, row by row: 1 up, 2 right, 4 down, 8 left. */
export interface MazeManual { size: number; open: number[] }
export interface MazePart { size: number; at: number; goal: number }
export const WAYS = { up: 1, right: 2, down: 4, left: 8 } as const;
export type Way = keyof typeof WAYS;
/** The square that way, or null off the edge. */
export function toward(size: number, at: number, way: Way): number | null {
  const x = at % size, y = Math.floor(at / size);
  if (way === "up") return y ? at - size : null;
  if (way === "down") return y < size - 1 ? at + size : null;
  if (way === "left") return x ? at - 1 : null;
  return x < size - 1 ? at + 1 : null;
}
const BACK: Record<Way, Way> = { up: "down", down: "up", left: "right", right: "left" };
const ALL = Object.keys(WAYS) as Way[];
function maze(d: Dice, size: number): MazeManual {
  const open: number[] = Array(size * size).fill(0), seen = new Set([0]), path = [0];
  while (path.length) {
    const at = path.at(-1)!, way = d.shuffle(ALL).find((w) => { const to = toward(size, at, w); return to !== null && !seen.has(to); });
    if (!way) { path.pop(); continue; }
    const to = toward(size, at, way)!;
    open[at] |= WAYS[way];
    open[to] |= WAYS[BACK[way]];
    seen.add(to);
    path.push(to);
  }
  return { size, open };
}
/** How many steps every square is from `from`. */
export function steps(m: MazeManual, from: number): number[] {
  const far = Array(m.open.length).fill(-1), next = [from];
  far[from] = 0;
  for (const at of next) for (const w of ALL) {
    const to = m.open[at] & WAYS[w] ? toward(m.size, at, w)! : -1;
    if (to >= 0 && far[to] < 0) { far[to] = far[at] + 1; next.push(to); }
  }
  return far;
}

// ---- button: pressed at the right second
export const PAINTS = ["red", "blue", "yellow", "green"] as const;
export type Paint = (typeof PAINTS)[number];
export interface ButtonManual { says: [string, string]; digit: Record<Paint, [number, number]> }
export interface ButtonPart { paint: Paint; says: string }
export const rightDigit = (m: ButtonManual, b: ButtonPart) => m.digit[b.paint][m.says.indexOf(b.says)];

// ---- words: they sound the same, and that is the trouble
const SOUND = [["WAIT", "WEIGHT"], ["RIGHT", "WRITE"], ["TO", "TOO", "TWO"], ["THERE", "THEIR", "THEY'RE"], ["READ", "RED"], ["SEE", "SEA", "C"], ["KNOW", "NO"], ["HERE", "HEAR"], ["ONE", "WON"], ["YOUR", "YOU'RE"], ["FOR", "FOUR"], ["BY", "BUY", "BYE"], ["WHERE", "WEAR"], ["PEACE", "PIECE"], ["SON", "SUN"]];
/** For the word on the bomb, the words to look for: the first one the defuser has is it. */
export type WordManual = Record<string, string[]>;
export interface WordPart { shown: string; buttons: string[] }
export const rightWord = (m: WordManual, w: WordPart) => m[w.shown].find((x) => w.buttons.includes(x))!;
function wordLines(d: Dice): WordManual {
  const words: string[] = [];
  for (const g of d.shuffle(SOUND)) if (words.length < 6) words.push(...g);
  // At most eight words and four buttons, so five in a line always hold one of the buttons.
  return Object.fromEntries(d.shuffle(words).map((w) => [w, d.shuffle(words).slice(0, 5)]));
}

// ---- colours: each stands for another, and after a mistake for yet another
/** One line for each number of mistakes so far. A single line is for the whole bomb. */
export type ColourManual = Record<Paint, Paint>[];
export const rightColour = (m: ColourManual, lights: Paint[], pressed: number, mistakes: number) => m[Math.min(mistakes, m.length - 1)][lights[pressed]];

export interface Manual { wires: WireManual; pictures: string[][]; lamp: LampManual; maze: MazeManual; button: ButtonManual; words: WordManual; colours: ColourManual }
export interface Parts { wires: Wire[]; pictures: string[]; lamp: LampPart; maze: MazePart; button: ButtonPart; words: WordPart; colours: Paint[] }

/** What is on a bomb this time: things that weren't on the last one first. */
export function choosePages(d: Dice, level: Level, count: number, last: Page[] = []): Page[] {
  const all = d.shuffle(level === "easy" ? EASY : PAGES);
  return [...all.filter((p) => !last.includes(p)), ...all.filter((p) => last.includes(p))].slice(0, count).sort((a, b) => PAGES.indexOf(a) - PAGES.indexOf(b));
}

/** A manual and a bomb that goes with it. */
export function write(d: Dice, pages: Page[], level: Level, stage: number, serial: string): { manual: Partial<Manual>; parts: Partial<Parts> } {
  const hard = level === "hard", manual: Partial<Manual> = {}, parts: Partial<Parts> = {};
  for (const page of pages) {
    if (page === "wires") {
      const rules = (manual.wires = wireRules(d, hard ? 3 : 1));
      const n = 3 + upto(d, hard || stage ? 3 : 2), aim = upto(d, rules[n].length);
      // Every line gets its turn: at random it would nearly always be the last.
      for (let tries = 0; tries < 200; tries++) {
        parts.wires = Array.from({ length: n }, () => pick(d, WIRES));
        if (ruleFor(rules[n], parts.wires, serial) === aim) break;
      }
    } else if (page === "pictures") {
      const cols = (manual.pictures = pictureColumns(d));
      parts.pictures = d.shuffle(pick(d, cols)).slice(0, 4);
    } else if (page === "lamp") {
      const labels = d.shuffle(LABELS), twists: Twist[] = hard ? ["add", "less", "other"] : ["add"];
      manual.lamp = {
        dial: Object.fromEntries(LAMPS.map((l) => [l, d.shuffle([2, 3, 4, 5]).slice(0, 2)])) as LampManual["dial"],
        twist: Object.fromEntries(twists.map((t, i) => [labels[i], t])),
      };
      parts.lamp = { lamp: pick(d, LAMPS), blinks: d.random() < 0.5, label: labels[upto(d, twists.length + 1)] };
    } else if (page === "maze") {
      const size = hard ? 5 : 4, m = (manual.maze = maze(d, size)), at = upto(d, size * size), far = steps(m, at), most = Math.max(...far);
      parts.maze = { size, at, goal: pick(d, far.flatMap((n, i) => (n >= Math.min(most, size + 1) ? [i] : []))) };
    } else if (page === "button") {
      const says = d.shuffle(["ABORT", "PRESS", "BOOM", "SORRY", "DON'T", "EASY"]).slice(0, 2) as [string, string], digits = d.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
      manual.button = { says, digit: Object.fromEntries(PAINTS.map((p, i) => [p, [digits[i], digits[i + 4]]])) as ButtonManual["digit"] };
      parts.button = { paint: pick(d, PAINTS), says: pick(d, says) };
    } else if (page === "words") {
      const m = (manual.words = wordLines(d)), words = Object.keys(m);
      parts.words = { shown: pick(d, words), buttons: d.shuffle(words).slice(0, 4) };
    } else {
      manual.colours = Array.from({ length: 3 }, () => { const to = d.shuffle(PAINTS); return Object.fromEntries(PAINTS.map((p, i) => [p, to[i]])) as Record<Paint, Paint>; });
      parts.colours = Array.from({ length: stage > 2 ? 5 : 4 }, () => pick(d, PAINTS));
    }
  }
  return { manual, parts };
}
