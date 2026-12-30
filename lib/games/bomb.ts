// Defuse the bomb: one player sees it (on the TV) and has the cutters, the others have the manual. Every bomb has another few of the
// seven kinds of puzzle, and a manual written for it alone (bombManual.ts).
import { choosePages, order, rightColour, rightDial, rightDigit, rightWire, rightWord, toward, WAYS, write, type Manual, type Page, type Parts, type Way } from "./bombManual.ts";
import { levelOf, type Ctx, type Game, type Level } from "./engine.ts";

const READY = 25_000, MISTAKES = 3;
/** What gets harder each time a bomb is beaten: how many puzzles, and the seconds there are for each. */
const COUNT: Record<Level, number[]> = { easy: [3, 3, 3, 4, 4], hard: [3, 4, 4, 5, 5] };
const EACH: Record<Level, number[]> = { easy: [100, 88, 76, 72, 62], hard: [80, 72, 62, 58, 50] };
/** The button counts a little before and after its second, for the way a tap has to come. */
const GRACE = 600;

export interface BombState {
  step: "ready" | "live" | "safe" | "boom";
  level: Level;
  /** How many were beaten in a row, more or less: see COUNT. */
  stage: number;
  seconds: number;
  defuser: string;
  experts: string[];
  serial: string;
  pages: Page[];
  manual: Partial<Manual>;
  parts: Partial<Parts>;
  cut: number[];
  pressed: string[];
  /** How many of the colours are in, and where the maze has got to. */
  lit: number;
  at: number;
  solved: Page[];
  mistakes: number;
  why: "time" | "mistakes" | "left" | null;
  /** Counts everything that went wrong, so a screen can shake once for each. */
  hurt: number;
  began: number;
  took: number;
  beaten: number;
}

const pick = <T>(ctx: Ctx, list: readonly T[]): T => list[Math.floor(ctx.random() * list.length)];

/** Which pages of the manual this expert holds: shared out, so that everyone is needed. */
export function pagesOf(s: BombState, id: string): Page[] {
  const i = s.experts.indexOf(id), n = s.experts.length, all = s.pages.length;
  return i < 0 ? [] : n < all ? s.pages.filter((_, p) => p % n === i) : [s.pages[i % all]];
}

function over(s: BombState, ctx: Ctx, step: "safe" | "boom", why: BombState["why"] = null): void {
  s.step = step;
  s.why = why;
  s.took = ctx.now() - s.began;
  if (step === "safe") s.beaten++;
  ctx.blink();
  ctx.finish();
}
function solve(s: BombState, page: Page, ctx: Ctx): void {
  s.solved.push(page);
  if (s.solved.length === s.pages.length) over(s, ctx, "safe");
}
function mistake(s: BombState, ctx: Ctx): void {
  s.mistakes++;
  // The colours mean something else now.
  s.lit = 0;
  s.hurt++;
  if (s.mistakes >= MISTAKES) over(s, ctx, "boom", "mistakes");
  else ctx.blink();
}
function light(s: BombState, ctx: Ctx): void {
  s.step = "live";
  s.began = ctx.now();
  ctx.after(s.seconds * 1000, "boom");
}

const bomb: Game<BombState> = {
  start(ctx, last, how) {
    const level = levelOf(how, last), stage = last?.level === level ? Math.min(4, last.stage + (last.step === "safe" ? 1 : 0)) : 0;
    const pages = choosePages(ctx, level, COUNT[level][stage], last?.pages);
    const serial = `${Array.from({ length: 3 }, () => pick(ctx, [..."ABCDEFGHJKLMNPRSTUVWXYZ"])).join("")} ${Math.floor(ctx.random() * 10)}`;
    const { manual, parts } = write(ctx, pages, level, stage, serial);
    // The cutters go round the table.
    const i = last ? ctx.players.indexOf(last.defuser) : Math.floor(ctx.random() * ctx.players.length) - 1;
    const defuser = ctx.players[(i + 1) % ctx.players.length];
    ctx.after(READY, "light");
    return {
      step: "ready", level, stage, seconds: pages.length * EACH[level][stage], defuser, experts: ctx.players.filter((p) => p !== defuser), serial, pages, manual, parts,
      cut: [], pressed: [], lit: 0, at: parts.maze?.at ?? 0, solved: [], mistakes: 0, why: null, hurt: 0, began: 0, took: 0, beaten: last?.beaten ?? 0,
    };
  },

  act(s, a, ctx) {
    if (s.step === "safe" || s.step === "boom") return;
    if (a.by === "back") { s.began += a.ms; return; }
    if (a.by === "gone") {
      s.experts = s.experts.filter((x) => x !== a.id);
      if (a.id === s.defuser || !s.experts.length) over(s, ctx, "boom", "left");
      return;
    }
    if (a.by === "come") return;
    if (a.by === "clock") return a.type === "light" ? light(s, ctx) : over(s, ctx, "boom", "time");
    if (s.step === "ready") {
      if (a.type === "light" && (a.by === "host" || (a.by === "player" && a.id === s.defuser))) light(s, ctx);
      return;
    }
    if (a.by !== "player" || a.id !== s.defuser) return;
    const { manual: m, parts: p } = s, page = a.type as Page;
    if (!s.pages.includes(page) || s.solved.includes(page)) return;
    const check = (right: boolean, last = true) => { if (!right) mistake(s, ctx); else if (last) solve(s, page, ctx); };
    if (page === "wires") {
      const i = Number(a.data);
      if (!Number.isInteger(i) || i < 0 || i >= p.wires!.length || s.cut.includes(i)) return;
      s.cut.push(i);
      check(i === rightWire(m.wires!, p.wires!, s.serial));
    } else if (page === "pictures") {
      const x = String(a.data);
      if (!p.pictures!.includes(x) || s.pressed.includes(x)) return;
      const right = order(m.pictures!, p.pictures!)[s.pressed.length] === x;
      if (right) s.pressed.push(x);
      check(right, s.pressed.length === p.pictures!.length);
    } else if (page === "lamp") {
      const n = Number(a.data);
      if (Number.isInteger(n) && n >= 1 && n <= 6) check(n === rightDial(m.lamp!, p.lamp!));
    } else if (page === "maze") {
      const way = String(a.data) as Way, to = way in WAYS ? toward(p.maze!.size, s.at, way) : null;
      if (to === null) return;
      const right = Boolean(m.maze!.open[s.at] & WAYS[way]);
      if (right) s.at = to;
      check(right, s.at === p.maze!.goal);
    } else if (page === "button") {
      const left = s.seconds * 1000 - (ctx.now() - s.began), digit = rightDigit(m.button!, p.button!);
      check([left - GRACE, left, left + GRACE].some((t) => Math.ceil(t / 1000) % 10 === digit));
    } else if (page === "words") {
      const x = String(a.data);
      if (p.words!.buttons.includes(x)) check(x === rightWord(m.words!, p.words!));
    } else if (page === "colours") {
      const right = rightColour(m.colours!, p.colours!, s.lit, s.mistakes) === a.data;
      if (right) s.lit++;
      check(right, s.lit === p.colours!.length);
    }
  },

  tv({ manual: _, ...s }) {
    return { ...s, manualOf: Object.fromEntries(s.experts.map((id) => [id, pagesOf(s as BombState, id)])) };
  },

  phone(s, id) {
    const all = { step: s.step, defuser: s.defuser, mine: s.defuser === id, solved: s.solved, mistakes: s.mistakes, hurt: s.hurt, why: s.why, took: s.took };
    if (s.defuser !== id) return { ...all, pages: pagesOf(s, id), manual: Object.fromEntries(pagesOf(s, id).map((p) => [p, s.manual[p]])) };
    // What the defuser has to say aloud is only on the TV.
    const { wires, pictures, words, maze, colours } = s.parts;
    return { ...all, pages: s.pages, wires, cut: s.cut, pictures, pressed: s.pressed, words: words?.buttons, size: maze?.size, lit: s.lit, lights: colours?.length };
  },
};
export default bomb;
