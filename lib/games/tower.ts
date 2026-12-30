// Stack the tower: one player at a time, one tap a block. Whatever hangs over is cut off, a complete miss ends the turn.
// The block slides by the hub's clock, so the TV and the hub agree on where it was at the moment of a tap.
import type { Act, Ctx, Game, GameRecord } from "./engine.ts";

export const SIZE = 230;
/** How far past the tower the block slides, each way. */
export const REACH = 300;
const CLOSE = 5, NEXT = 6_000, IDLE = 20_000, GAP = 260, LATE = 400, WINDY = 8;
/** One crossing, in ms: quicker with every floor. */
const speed = (floor: number) => Math.max(820, 1_900 - floor * 48);

/** x from, x to, z from, z to. */
export type Block = [number, number, number, number];
export interface Slide { t0: number; ms: number; axis: 0 | 1; from: 1 | -1 }
interface Now { id: string; floors: number; top: Block; blocks: Block[]; slide: Slide }

export interface TowerState {
  turns: 1 | 3;
  step: "next" | "build" | "end";
  /** Whose turns are still to come, in order. The first is up next. */
  queue: string[];
  now: Now | null;
  best: Record<string, number>;
  /** The turn that just ended, and the piece the last drop lost. */
  ended: { id: string; floors: number; slept: boolean } | null;
  cut: { block: Block; axis: 0 | 1; side: 1 | -1; n: number; exact: boolean } | null;
  /** One last turn for everyone who tied. */
  tie: Record<string, number> | null;
  record: GameRecord | null;
  broke: boolean;
}

/** Where the sliding block is at `at`, off the middle of the tower. */
export function slideAt(s: Slide, at: number): number {
  const t = Math.max(0, at - s.t0) / s.ms, leg = Math.floor(t), part = t - leg;
  return s.from * REACH * (leg % 2 ? 1 - 2 * part : 2 * part - 1);
}

const score = (s: TowerState, id: string) => (s.best[id] ?? 0) * 1000 + (s.tie?.[id] ?? 0);
export const ranked = (s: TowerState) => Object.keys(s.best).sort((a, b) => score(s, b) - score(s, a));

function slide(ctx: Ctx, floor: number): Slide {
  // High up nothing can be counted on: the side it comes from and its speed change, so a rhythm learnt by heart is no use.
  const windy = floor >= WINDY, from = (windy ? ctx.random() < 0.5 : Math.floor(floor / 2) % 2) ? -1 : 1;
  return { t0: ctx.now() + GAP, ms: Math.round(speed(floor) * (windy ? 0.85 + ctx.random() * 0.4 : 1)), axis: (floor % 2) as 0 | 1, from };
}

function begin(s: TowerState, ctx: Ctx): void {
  const id = s.queue.shift();
  if (!id) return over(s, ctx);
  const top: Block = [0, SIZE, 0, SIZE];
  s.now = { id, floors: 0, top, blocks: [top], slide: slide(ctx, 0) };
  s.step = "build";
  s.ended = s.cut = null;
  ctx.after(IDLE, "idle");
}

/** The next in the queue gets a moment to look up. */
function next(s: TowerState, ctx: Ctx): void {
  s.step = "next";
  s.now = null;
  if (!s.queue.length) return over(s, ctx);
  ctx.after(NEXT, "begin");
}

function over(s: TowerState, ctx: Ctx): void {
  const list = ranked(s), top = list.filter((id) => s.best[id] > 0 && score(s, id) === score(s, list[0]) && ctx.players.includes(id));
  if (!s.tie && top.length > 1) {
    s.tie = Object.fromEntries(top.map((id) => [id, 0]));
    s.queue = top;
    s.step = "next";
    ctx.after(NEXT, "begin");
    return;
  }
  s.step = "end";
  ctx.finish();
}

function ended(s: TowerState, ctx: Ctx, slept = false): void {
  const { id, floors } = s.now!;
  s.ended = { id, floors, slept };
  if (s.tie && id in s.tie) s.tie[id] = Math.max(s.tie[id], floors);
  else s.best[id] = Math.max(s.best[id] ?? 0, floors);
  if (floors > (s.record?.score ?? 0)) {
    s.record = { score: floors, name: ctx.name(id), at: ctx.now() };
    s.broke = true;
    ctx.keep(s.record);
  }
  ctx.blink();
  s.step = "next";
  // The last block gets to fall before the scores come up.
  ctx.after(s.queue.length ? NEXT : 3_500, "begin");
}

function drop(s: TowerState, at: number, ctx: Ctx): void {
  const n = s.now!, t = Math.min(ctx.now(), Math.max(ctx.now() - LATE, at));
  if (t < n.slide.t0) return;
  let off = Math.round(slideAt(n.slide, t));
  const a = n.slide.axis * 2, [from, to] = [n.top[a], n.top[a + 1]], wide = to - from;
  const exact = Math.abs(off) <= CLOSE;
  if (exact) off = 0;
  const side = off > 0 ? 1 : -1;
  const fell = [...n.top] as Block, kept = [...n.top] as Block;
  if (Math.abs(off) >= wide) {
    fell[a] += off; fell[a + 1] += off;
    s.cut = { block: fell, axis: n.slide.axis, side, n: n.floors + 1, exact: false };
    return ended(s, ctx);
  }
  if (off > 0) { kept[a] += off; fell[a] = to; fell[a + 1] = to + off; }
  else { kept[a + 1] += off; fell[a] = from + off; fell[a + 1] = from; }
  n.floors++;
  s.cut = { block: fell, axis: n.slide.axis, side, n: n.floors, exact };
  n.top = kept;
  // The TV shows only the top of a tall one.
  n.blocks = [...n.blocks, kept].slice(-13);
  n.slide = slide(ctx, n.floors);
  ctx.after(IDLE, "idle");
}

const tower: Game<TowerState> = {
  start(ctx, last, how) {
    const asked = (how as { turns?: unknown } | undefined)?.turns;
    const turns = asked === 3 || (asked === undefined && last?.turns === 3) ? 3 : 1;
    const order = ctx.shuffle(ctx.players);
    const s: TowerState = {
      turns, step: "next", queue: Array(turns).fill(order).flat(), now: null, best: {}, ended: null, cut: null, tie: null, record: ctx.record(), broke: false,
    };
    next(s, ctx);
    return s;
  },

  act(s: TowerState, a: Act, ctx: Ctx) {
    if (s.step === "end") return;
    if (a.by === "come") { s.queue.push(...Array(s.turns).fill(a.id)); return; }
    if (a.by === "back") { if (s.now) s.now.slide.t0 += a.ms; return; }
    if (a.by === "gone") {
      const first = s.queue[0];
      s.queue = s.queue.filter((x) => x !== a.id);
      delete s.best[a.id];
      if (s.tie) delete s.tie[a.id];
      if (s.ended?.id === a.id) s.ended = null;
      if (!ctx.players.length) { s.step = "end"; return ctx.finish(); }
      if (s.now?.id === a.id && s.step === "build") next(s, ctx);
      else if (s.step === "next" && first === a.id) next(s, ctx);
      return;
    }
    if (a.by === "clock") {
      if (a.type === "idle") { if (s.step === "build") ended(s, ctx, true); return; }
      return s.queue.length ? begin(s, ctx) : over(s, ctx);
    }
    if (a.by === "host") {
      if (s.step !== "next") return;
      if (a.type === "go") s.queue.length ? begin(s, ctx) : over(s, ctx);
      if (a.type === "skip" && s.queue.length > 1) { s.queue.shift(); next(s, ctx); }
      return;
    }
    if (a.type === "drop" && s.step === "build" && s.now!.id === a.id) drop(s, Number(a.data) || ctx.now(), ctx);
    if (a.type === "go" && s.step === "next" && s.queue[0] === a.id) begin(s, ctx);
    if (a.type === "later") {
      const i = s.queue.indexOf(a.id);
      if (i < 0 || s.queue.length < 2) return;
      s.queue.splice(i, 1);
      s.queue.push(a.id);
      if (i === 0 && s.step === "next") next(s, ctx);
    }
  },

  tv: (s) => ({ ...s, queue: s.queue.slice(0, 3), left: s.queue.length, ranked: ranked(s), broke: s.broke }),

  phone(s, id) {
    const list = ranked(s), top = list.find((x) => x !== id) ?? null;
    return {
      step: s.step, mine: s.now?.id === id, now: s.now?.id ?? null, floors: s.now?.floors ?? 0, turns: s.turns, tie: !!s.tie, ended: s.ended,
      // How many turns are before mine.
      ahead: s.queue.indexOf(id), left: s.queue.filter((x) => x === id).length, last: s.queue.length < 2,
      best: s.best[id] ?? null, place: list.indexOf(id), beat: top ? { id: top, floors: s.best[top] } : null,
      list: [...new Set([...list, ...(s.now ? [s.now.id] : []), ...s.queue])].slice(0, 12).map((x) => ({ id: x, best: s.best[x] ?? null })), next: s.queue[0] ?? null, record: s.record,
    };
  },
};
export default tower;
