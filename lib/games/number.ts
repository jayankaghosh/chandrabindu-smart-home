// Make the number: a target and a handful of numbers, each used once at most. Everyone works at the same time, on their own phone.
import { levelOf, type Act, type Ctx, type Game, type GameRecord, type Level } from "./engine.ts";
import { OPS, allowed, banned, lines, sum, work, type Puzzle, type Rule, type Step } from "./numberMath.ts";

export const ROUNDS = 5;
const TIME: Record<Level, number> = { easy: 100_000, hard: 80_000 };
const SHOW = 22_000;
export const TWISTS: Rule[] = ["gold", "all", "notimes", "noplus", "few"];

interface Try { steps: Step[]; value: number; off: number; spare: number; at: number }
export interface NumberState {
  level: Level; n: number; step: "play" | "show" | "end"; rules: Rule[]; puzzle: Puzzle; answer: Step[]; t0: number; ends: number;
  tries: Record<string, Try>; done: string[]; got: Record<string, number>; points: Record<string, number>; record: GameRecord | null; broke: boolean;
}

/** Numbers and a target that can be reached, because the target is made out of the numbers. */
export function makePuzzle(ctx: Pick<Ctx, "random" | "shuffle">, rule: Rule, level: Level): { puzzle: Puzzle; answer: Step[] } {
  const hard = level === "hard", int = (a: number, b: number) => a + Math.floor(ctx.random() * (b - a + 1));
  const count = rule === "all" ? (hard ? 5 : 4) : hard ? 6 : 5, [low, high] = hard ? [101, 999] : [20, 150];
  for (;;) {
    const big = hard ? ctx.shuffle([25, 50, 75, 100]).slice(0, rule === "all" ? 1 : int(1, 2)) : ctx.shuffle([10, 15, 20, 25]).slice(0, 1);
    const small = ctx.shuffle([1, 2, 2, 3, 3, 4, 5, 5, 6, 7, 8, 9, 10]).slice(0, count - big.length);
    const numbers = ctx.shuffle([...big, ...small]), gold = rule === "gold" ? int(0, count - 1) : -1;
    const use = rule === "all" ? count : hard ? int(4, count) : int(3, count - 1);
    let left = ctx.shuffle(numbers.map((_, i) => i));
    if (gold >= 0) left = [gold, ...left.filter((i) => i !== gold)];
    left = ctx.shuffle(left.slice(0, use));
    const list = [...numbers], answer: Step[] = [], ops = new Set<string>();
    while (left.length > 1) {
      const [i, j, ...rest] = ctx.shuffle(left), op = ctx.shuffle([...OPS, "×" as const]).find((o) => {
        const v = banned(rule, o) ? null : sum(list[i], o, list[j]);
        // Nothing that gives back a number that was already there.
        return v !== null && v !== list[i] && v !== list[j];
      });
      if (!op) break;
      list.push(sum(list[i], op, list[j])!);
      answer.push([i, op, j]);
      ops.add(op);
      left = [...rest, list.length - 1];
    }
    const target = list[list.length - 1];
    if (left.length === 1 && ops.size > 1 && target >= low && target <= high && !numbers.includes(target)) return { puzzle: { numbers, target, rule, gold }, answer };
  }
}

function round(s: NumberState, ctx: Ctx): void {
  Object.assign(s, makePuzzle(ctx, s.rules[s.n], s.level), { step: "play", tries: {}, done: [], got: {}, t0: ctx.now(), ends: ctx.now() + TIME[s.level] });
  ctx.after(TIME[s.level], "time");
}
/** Ten for hitting it, and up to five more for being quick. Close is worth something too. */
function worth(s: NumberState, t: Try): number {
  if (t.off === 0) return 10 + Math.max(0, Math.ceil((5 * (s.ends - t.at)) / TIME[s.level])) + (s.puzzle.rule === "few" ? 2 * t.spare : 0);
  return t.off <= 5 ? 6 : t.off <= 10 ? 4 : t.off <= 25 ? 2 : 0;
}
function show(s: NumberState, ctx: Ctx): void {
  s.step = "show";
  for (const id of ctx.players) s.points[id] = (s.points[id] ?? 0) + (s.got[id] = s.tries[id] ? worth(s, s.tries[id]) : 0);
  if (Object.values(s.tries).some((t) => t.off === 0)) ctx.blink();
  ctx.after(SHOW, "next");
}
function next(s: NumberState, ctx: Ctx): void {
  if (++s.n < ROUNDS) return round(s, ctx);
  s.step = "end";
  const top = ranked(s).find((id) => ctx.players.includes(id));
  if (top && s.level === "hard" && s.points[top] > (s.record?.score ?? 0)) {
    s.record = { score: s.points[top], name: ctx.name(top), at: ctx.now() };
    s.broke = true;
    ctx.keep(s.record);
  }
  ctx.finish();
}
export const ranked = (s: NumberState) => Object.keys(s.points).sort((a, b) => s.points[b] - s.points[a]);
const allDone = (s: NumberState, ctx: Ctx) => ctx.players.length > 0 && ctx.players.every((id) => s.done.includes(id));

function tried(s: NumberState, id: string, data: unknown, ctx: Ctx): void {
  if (s.done.includes(id) || !Array.isArray(data) || data.length > 5 || !data.every((x) => Array.isArray(x) && x.length === 3 && Number.isInteger(x[0]) && Number.isInteger(x[2]))) return;
  const steps = data as Step[], w = work(s.puzzle, steps);
  if (!w || !allowed(s.puzzle, w)) return;
  const off = Math.abs(w.value - s.puzzle.target), was = s.tries[id];
  if (was && was.off <= off) return;
  s.tries[id] = { steps, value: w.value, off, spare: s.puzzle.numbers.length - w.used.length, at: ctx.now() };
  if (off === 0) finished(s, id, ctx);
}
function finished(s: NumberState, id: string, ctx: Ctx): void {
  s.done.push(id);
  if (allDone(s, ctx)) ctx.after(900, "time");
}

const number: Game<NumberState> = {
  start(ctx, last, how) {
    const level = levelOf(how, last), twists = ctx.shuffle(TWISTS);
    const rules: Rule[] = level === "easy" ? ["plain", "plain", twists[0], "plain", twists[1]] : ["plain", ...twists.slice(0, ROUNDS - 1)];
    const s = { level, n: 0, rules, points: Object.fromEntries(ctx.players.map((id) => [id, 0])), record: ctx.record(), broke: false } as unknown as NumberState;
    round(s, ctx);
    return s;
  },
  act(s: NumberState, a: Act, ctx: Ctx) {
    if (s.step === "end") return;
    if (a.by === "come") { s.points[a.id] ??= 0; return; }
    if (a.by === "back") { s.t0 += a.ms; s.ends += a.ms; return; }
    if (a.by === "gone") {
      delete s.points[a.id]; delete s.tries[a.id]; delete s.got[a.id];
      s.done = s.done.filter((x) => x !== a.id);
      if (!ctx.players.length) { s.step = "end"; return ctx.finish(); }
      if (s.step === "play" && allDone(s, ctx)) ctx.after(900, "time");
      return;
    }
    if (a.by === "clock" || a.by === "host") {
      if (s.step === "play" && (a.type === "time" || a.type === "stop")) show(s, ctx);
      else if (s.step === "show" && a.type === "next") next(s, ctx);
      return;
    }
    if (s.step === "show" && a.type === "next" && ctx.players.length === 1) return next(s, ctx);
    if (s.step !== "play") return;
    if (a.type === "try") tried(s, a.id, a.data, ctx);
    if (a.type === "done" && s.tries[a.id] && !s.done.includes(a.id)) finished(s, a.id, ctx);
  },
  tv(s, ctx) {
    const out = s.step !== "play";
    return {
      level: s.level, n: s.n + 1, of: ROUNDS, step: s.step, puzzle: s.puzzle, t0: s.t0, ends: s.ends, points: s.points, ranked: ranked(s), record: s.record, broke: s.broke,
      // While they work, the TV says how close people are but never how.
      near: Object.fromEntries(ctx.players.map((id) => [id, { off: s.tries[id]?.off ?? null, done: s.done.includes(id) }])),
      ...(out && { answer: lines(s.puzzle, s.answer), got: s.got, ways: Object.fromEntries(Object.entries(s.tries).map(([id, t]) => [id, { value: t.value, off: t.off, lines: lines(s.puzzle, t.steps) }])) }),
    };
  },
  phone(s, id, ctx) {
    const t = s.tries[id], list = ranked(s);
    return {
      n: s.n + 1, of: ROUNDS, step: s.step, puzzle: s.puzzle, best: t ? { value: t.value, off: t.off } : null, done: s.done.includes(id), solo: ctx.players.length === 1,
      got: s.got[id] ?? null, points: s.points[id] ?? 0, place: list.indexOf(id), of2: list.length, ...(s.step !== "play" && { answer: lines(s.puzzle, s.answer) }),
    };
  },
};
export default number;
