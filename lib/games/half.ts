// Cut in half: everyone gets the same piece of food and one straight cut. The hub weighs both sides.
import { fresh, levelOf, type Act, type Ctx, type Game, type GameRecord, type Level } from "./engine.ts";
import { FOODS, HOLED, makeFood, share, type Food, type Line } from "./halfShapes.ts";

/** half, a third, a quarter, both at once with one cut, or from memory. */
export type Ask = "half" | "third" | "quarter" | "both" | "memory";
export const PART: Record<Ask, number> = { half: 1 / 2, third: 1 / 3, quarter: 1 / 4, both: 1 / 2, memory: 1 / 2 };
const ROUNDS: Record<Level, number> = { easy: 5, hard: 8 };
const TIME: Record<Level, number> = { easy: 45_000, hard: 25_000 };
const LOOK = 4_000, SHOW = 11_000;

interface Cut { line: Line; /** The smaller part of each piece, in hundredths. */ parts: number[]; off: number; pts: number }
export interface HalfState {
  level: Level; n: number; step: "look" | "cut" | "show" | "end"; asks: Ask[]; skins: string[]; ask: Ask; foods: Food[];
  cuts: Record<string, Cut>; points: Record<string, number>; record: GameRecord | null; broke: boolean;
}

/** How far a cut is from what was asked, in hundredths of the whole. */
export function weigh(foods: Food[], ask: Ask, line: Line): Omit<Cut, "line"> {
  const each = foods.map((f) => { const s = share(f, line); return Math.min(s, 1 - s) * 100; });
  const off = each.reduce((s, p) => s + Math.abs(p - PART[ask] * 100), 0) / each.length;
  return { parts: each.map((p) => Math.round(p * 10) / 10), off: Math.round(off * 10) / 10, pts: Math.max(0, Math.round(100 - off * 8)) };
}

function round(s: HalfState, ctx: Ctx): void {
  const r = () => ctx.random();
  s.ask = s.asks[s.n];
  const skin = s.skins[s.n];
  s.foods = s.ask === "both" ? [makeFood(skin, r, { size: 54, x: -46, y: -34 + r() * 20 }), makeFood(s.skins[ROUNDS[s.level]], r, { size: 44, x: 54, y: 30 + r() * 20 })] : [makeFood(skin, r)];
  s.cuts = {};
  s.step = s.ask === "memory" ? "look" : "cut";
  ctx.after(s.step === "look" ? LOOK : TIME[s.level], s.step === "look" ? "hide" : "time");
}
function show(s: HalfState, ctx: Ctx): void {
  s.step = "show";
  for (const id of ctx.players) s.points[id] = (s.points[id] ?? 0) + (s.cuts[id]?.pts ?? 0);
  if (Object.values(s.cuts).some((c) => c.off < 1)) ctx.blink();
  ctx.after(SHOW, "next");
}
/** Out of 100, over all the rounds so far. */
const average = (s: HalfState, id: string) => Math.round((s.points[id] ?? 0) / Math.max(1, s.step === "cut" || s.step === "look" ? s.n : Math.min(s.n + 1, s.asks.length)));
export const ranked = (s: HalfState) => Object.keys(s.points).sort((a, b) => s.points[b] - s.points[a]);
function next(s: HalfState, ctx: Ctx): void {
  if (s.n + 1 < s.asks.length) { s.n++; return round(s, ctx); }
  s.step = "end";
  const top = ranked(s).find((id) => ctx.players.includes(id));
  if (top && s.level === "hard" && average(s, top) > (s.record?.score ?? 0)) {
    s.record = { score: average(s, top), name: ctx.name(top), at: ctx.now() };
    s.broke = true;
    ctx.keep(s.record);
  }
  ctx.finish();
}
const allIn = (s: HalfState, ctx: Ctx) => ctx.players.length > 0 && ctx.players.every((id) => s.cuts[id]);

const half: Game<HalfState> = {
  start(ctx, last, how) {
    const level = levelOf(how, last), n = ROUNDS[level];
    const asks: Ask[] = level === "easy" ? ["half", "half", "half", "third", "half"] : ["half", ...ctx.shuffle<Ask>(["memory", "third", "both", "quarter", "memory", "both", "half"])];
    const skins = ctx.shuffle(fresh(ctx, Object.keys(FOODS), n + 1, (x) => x));
    // Holes are for grown-ups, and never with two on the plate: there may be no fair cut to find by eye.
    const plain = Object.keys(FOODS).filter((f) => !HOLED.includes(f) && !skins.includes(f));
    asks.forEach((a, i) => { if (HOLED.includes(skins[i]) && (level === "easy" || a === "both")) skins[i] = plain.pop() ?? "dough"; });
    if (HOLED.includes(skins[n])) skins[n] = plain.pop() ?? "dough";
    const s = { level, n: 0, asks, skins, points: Object.fromEntries(ctx.players.map((id) => [id, 0])), record: ctx.record(), broke: false } as unknown as HalfState;
    round(s, ctx);
    return s;
  },
  act(s: HalfState, a: Act, ctx: Ctx) {
    if (s.step === "end") return;
    if (a.by === "come") { s.points[a.id] ??= 0; return; }
    if (a.by === "back") return;
    if (a.by === "gone") {
      delete s.points[a.id]; delete s.cuts[a.id];
      if (!ctx.players.length) { s.step = "end"; return ctx.finish(); }
      if (s.step === "cut" && allIn(s, ctx)) ctx.after(700, "time");
      return;
    }
    if (a.by === "clock" || a.by === "host") {
      if (s.step === "look" && a.type === "hide") { s.step = "cut"; ctx.after(TIME[s.level], "time"); }
      else if (s.step === "cut" && (a.type === "time" || a.type === "stop")) show(s, ctx);
      else if (s.step === "show" && a.type === "next") next(s, ctx);
      return;
    }
    if (s.step === "show" && a.type === "next" && ctx.players.length === 1) return next(s, ctx);
    if (a.type !== "cut" || s.step !== "cut" || s.cuts[a.id]) return;
    const l = a.data;
    if (!Array.isArray(l) || l.length !== 4 || !l.every((x) => typeof x === "number" && Math.abs(x) <= 400) || Math.hypot(l[2] - l[0], l[3] - l[1]) < 5) return;
    s.cuts[a.id] = { line: l as Line, ...weigh(s.foods, s.ask, l as Line) };
    if (allIn(s, ctx)) ctx.after(700, "time");
  },
  tv(s) {
    const out = s.step === "show" || s.step === "end";
    return {
      level: s.level, n: s.n + 1, of: s.asks.length, step: s.step, ask: s.ask, foods: s.ask === "memory" && s.step === "cut" ? null : s.foods, in: Object.keys(s.cuts), cuts: out ? s.cuts : null,
      ranked: ranked(s), average: Object.fromEntries(Object.keys(s.points).map((id) => [id, average(s, id)])), record: s.record, broke: s.broke,
    };
  },
  phone(s, id, ctx) {
    const out = s.step === "show" || s.step === "end", list = ranked(s);
    return {
      n: s.n + 1, of: s.asks.length, step: s.step, ask: s.ask, foods: s.ask === "memory" && s.step === "cut" ? null : s.foods, sent: !!s.cuts[id], line: s.cuts[id]?.line ?? null, solo: ctx.players.length === 1,
      cut: out ? s.cuts[id] ?? null : null, average: average(s, id), place: list.indexOf(id), of2: list.length,
    };
  },
};
export default half;
