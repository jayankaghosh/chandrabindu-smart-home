// Six hitter: six balls each. Where you tap is where the shot goes, when you tap is how well it goes.
// The ball flies by the hub's clock, so the TV and the hub agree on where it was at the moment of a tap.
import { levelOf, type Act, type Ctx, type Game, type GameRecord, type Level } from "./engine.ts";

/** Left, straight, right: as the TV shows it. */
export type Dir = -1 | 0 | 1;
export type Kind = "fast" | "rocket" | "slower" | "yorker" | "bouncer" | "swing" | "spin";
/** How long each takes to reach the bat, and how far along it bounces. */
export const KINDS: Record<Kind, { ms: number; bounce: number; name: string }> = {
  fast: { ms: 860, bounce: 0.62, name: "Good and quick" },
  rocket: { ms: 690, bounce: 0.66, name: "A rocket" },
  slower: { ms: 1240, bounce: 0.6, name: "The slower one" },
  yorker: { ms: 780, bounce: 0.97, name: "A yorker" },
  bouncer: { ms: 800, bounce: 0.46, name: "A bouncer" },
  swing: { ms: 940, bounce: 0.68, name: "It swung" },
  spin: { ms: 1320, bounce: 0.64, name: "It turned" },
};
export interface Bowler { name: string; say: string; look: "fast" | "spin"; kinds: Kind[] }
export const BOWLERS: Bowler[] = [
  { name: "Rocket Rani", say: "Has been fined for speeding. On foot.", look: "fast", kinds: ["rocket", "fast", "rocket", "yorker"] },
  { name: "Googly Kaka", say: "Smiles just before it turns.", look: "spin", kinds: ["spin", "spin", "slower", "fast"] },
  { name: "Bouncer Bubai", say: "Aims for your eyebrows.", look: "fast", kinds: ["bouncer", "fast", "bouncer", "slower"] },
  { name: "Slow Motion Mashi", say: "Her slower one takes a tea break.", look: "spin", kinds: ["slower", "spin", "slower", "rocket"] },
  { name: "Toe Crusher Tutul", say: "Sponsored by a shoe shop.", look: "fast", kinds: ["yorker", "yorker", "fast", "slower"] },
  { name: "Banana Bapi", say: "Never bowled a straight one in his life.", look: "fast", kinds: ["swing", "swing", "fast", "yorker"] },
  { name: "Mystery Mitra", say: "Doesn't know what's coming either.", look: "spin", kinds: ["spin", "swing", "slower", "bouncer", "rocket", "yorker"] },
  { name: "Uncle Overarm", say: "Played once for the office team.", look: "spin", kinds: ["fast", "slower", "spin", "bouncer"] },
];

export interface Ball { n: number; kind: Kind; t0: number; ms: number; from: Dir; line: Dir; /** Too far out to hit: leave it for a free run. */ wide: boolean; /** Counts double. */ gold: boolean; /** Where the fielders are. */ field: Dir[] }
export interface Hit { swung: boolean; dir: Dir; /** How early (-) or late (+) the tap was, in ms. */ off: number; runs: number; how: "six" | "four" | "two" | "one" | "stopped" | "edge" | "missed" | "left" | "wide"; out: "bowled" | "caught" | null; at: number }
interface Now { id: string; runs: number; outs: number; bowled: number; marks: string[]; row: number }

export interface SixState {
  level: Level; turns: 1 | 3; step: "next" | "ball" | "hit" | "end";
  queue: string[]; now: Now | null; bowlers: number[]; bowler: number; ball: Ball | null; hit: Hit | null; gold: number;
  best: Record<string, number>; ended: { id: string; runs: number; out: boolean; sixes: number } | null; tie: Record<string, number> | null;
  record: GameRecord | null; broke: boolean;
  /** How long after the hub's clock the ball is seen and tapped, in ms: a TV shows its picture late. Learnt from the taps. */
  lag: number;
}

const NEXT = 7_000, LATE = 400, AFTER = 480, MOST_LAG = 260;
/** The last `lag` learnt, for the next game: it is mostly the same TV. */
let lastLag = 80;
/** How far off a tap may be, in ms: middled, well hit, mistimed, a nick. */
export const WINDOWS = [48, 100, 160, 215];
const WIDER: Record<Level, number> = { easy: 1.45, hard: 1 };
export const LIVES: Record<Level, number> = { easy: 3, hard: 2 };
const score = (s: SixState, id: string) => (s.best[id] ?? 0) * 1000 + (s.tie?.[id] ?? 0);
export const ranked = (s: SixState) => Object.keys(s.best).sort((a, b) => score(s, b) - score(s, a));
const ballsOf = (s: SixState) => (s.tie ? 3 : 6);
const one = <T>(ctx: Ctx, list: readonly T[]) => list[Math.floor(ctx.random() * list.length)];

function next(s: SixState, ctx: Ctx): void {
  s.step = "next";
  s.now = s.ball = s.hit = null;
  if (!s.queue.length) return over(s, ctx);
  if (!s.bowlers.length) s.bowlers = ctx.shuffle(BOWLERS.map((_, i) => i).filter((i) => i !== s.bowler));
  s.bowler = s.bowlers.shift()!;
  ctx.after(NEXT, "begin");
}
function begin(s: SixState, ctx: Ctx): void {
  const id = s.queue.shift();
  if (!id) return over(s, ctx);
  s.now = { id, runs: 0, outs: 0, bowled: 0, marks: [], row: 0 };
  s.ended = null;
  s.gold = Math.floor(ctx.random() * ballsOf(s));
  bowl(s, ctx);
}
function bowl(s: SixState, ctx: Ctx): void {
  const kind = one(ctx, BOWLERS[s.bowler].kinds), hard = s.level === "hard";
  const bends = kind === "swing" || kind === "spin", from = one(ctx, [-1, 0, 1] as Dir[]);
  const line: Dir = !bends ? from : from ? 0 : one(ctx, [-1, 1] as Dir[]);
  const guarded = ctx.shuffle([-1, 0, 1] as Dir[]).slice(0, hard && ctx.random() < 0.65 ? 2 : 1);
  const ms = Math.round(KINDS[kind].ms * (hard ? 1 : 1.2) * (0.96 + ctx.random() * 0.08));
  // The run-up is never the same length twice: nobody can count it out.
  const t0 = ctx.now() + 1_500 + Math.round(ctx.random() * 1_100);
  s.ball = { n: (s.ball?.n ?? 0) + 1, kind, t0, ms, from, line, wide: hard && line !== 0 && ctx.random() < 0.22 && s.now!.marks.filter((m) => m === "wd").length < 2, gold: s.now!.bowled === s.gold, field: guarded };
  s.hit = null;
  s.step = "ball";
  ctx.after(t0 + ms + AFTER + s.lag - ctx.now(), "past");
}

function settle(s: SixState, h: Omit<Hit, "runs"> & { runs?: number }, ctx: Ctx): void {
  const n = s.now!, b = s.ball!, base = h.runs ?? 0, runs = h.how === "wide" ? 1 : base * (b.gold ? 2 : 1);
  s.hit = { ...h, runs };
  s.step = "hit";
  n.runs += runs;
  if (h.out) n.outs++;
  // A wide is bowled again.
  if (h.how !== "wide") n.bowled++;
  n.row = h.how === "six" ? n.row + 1 : 0;
  n.marks.push(h.out ? "W" : h.how === "wide" ? "wd" : String(runs));
  if (h.how === "six" || h.out) ctx.blink();
  ctx.after(Math.max(0, h.at - ctx.now()) + (h.how === "six" ? 3_100 : h.out ? 2_900 : 2_300), "on");
}

function swing(s: SixState, at: number, dir: Dir, ctx: Ctx): void {
  const b = s.ball!, t = Math.min(ctx.now(), Math.max(ctx.now() - LATE, at)), meets = b.t0 + b.ms;
  // A finger resting on the phone during the run-up isn't a swing.
  if (t < b.t0 + b.ms * 0.3) return;
  const off = Math.round(t - meets - s.lag), away = Math.abs(dir - b.line);
  // Hitting across the line leaves less room for a mistake.
  const w = WIDER[s.level] * [1, 0.9, 0.72][away], [mid, well, poor, nick] = WINDOWS.map((x) => x * w), q = Math.abs(off);
  const seen = { swung: true, dir, off, at: Math.max(Math.round(t - s.lag), meets) }, guarded = b.field.includes(dir), hard = s.level === "hard";
  // An honest try says how late this TV is; a wild one doesn't.
  if (!b.wide && q < 300) s.lag = lastLag = Math.max(0, Math.min(MOST_LAG, Math.round(s.lag + off * 0.35)));
  if (b.wide || q > nick) return settle(s, { ...seen, how: "missed", out: !b.wide && b.line === 0 ? "bowled" : null }, ctx);
  if (q <= mid) return settle(s, { ...seen, how: "six", runs: 6, out: null }, ctx);
  if (q <= well) return settle(s, guarded ? { ...seen, how: "one", runs: 1, out: null } : { ...seen, how: "four", runs: 4, out: null }, ctx);
  if (q <= poor) return settle(s, guarded ? { ...seen, how: "stopped", out: hard ? "caught" : null } : { ...seen, how: "two", runs: 2, out: null }, ctx);
  settle(s, { ...seen, how: "edge", runs: 1, out: null }, ctx);
}

function on(s: SixState, ctx: Ctx): void {
  const n = s.now!;
  if (n.bowled < ballsOf(s) && n.outs < LIVES[s.level]) return bowl(s, ctx);
  s.ended = { id: n.id, runs: n.runs, out: n.outs >= LIVES[s.level], sixes: n.marks.filter((m) => m === "6" || m === "12").length };
  if (s.tie && n.id in s.tie) s.tie[n.id] = Math.max(s.tie[n.id], n.runs);
  else s.best[n.id] = Math.max(s.best[n.id] ?? 0, n.runs);
  // Relaxed bowling doesn't make records.
  if (!s.tie && s.level === "hard" && n.runs > (s.record?.score ?? 0)) {
    s.record = { score: n.runs, name: ctx.name(n.id), at: ctx.now() };
    s.broke = true;
    ctx.keep(s.record);
  }
  next(s, ctx);
}

function over(s: SixState, ctx: Ctx): void {
  const list = ranked(s), top = list.filter((id) => s.best[id] > 0 && score(s, id) === score(s, list[0]) && ctx.players.includes(id));
  if (!s.tie && top.length > 1) {
    s.tie = Object.fromEntries(top.map((id) => [id, 0]));
    s.queue = top;
    return next(s, ctx);
  }
  s.step = "end";
  ctx.finish();
}

const six: Game<SixState> = {
  start(ctx, last, how) {
    const asked = (how as { turns?: unknown } | undefined)?.turns;
    const turns = asked === 3 || (asked === undefined && last?.turns === 3) ? 3 : 1;
    const s: SixState = {
      level: levelOf(how, last), turns, step: "next", queue: Array(turns).fill(ctx.shuffle(ctx.players)).flat(), now: null, bowlers: [], bowler: -1, ball: null, hit: null, gold: 0,
      best: {}, ended: null, tie: null, record: ctx.record(), broke: false, lag: lastLag,
    };
    next(s, ctx);
    return s;
  },
  act(s: SixState, a: Act, ctx: Ctx) {
    if (s.step === "end") return;
    if (a.by === "come") { if (!s.tie) s.queue.push(...Array(s.turns).fill(a.id)); return; }
    if (a.by === "back") { if (s.ball) s.ball.t0 += a.ms; if (s.hit) s.hit.at += a.ms; return; }
    if (a.by === "gone") {
      const first = s.queue[0];
      s.queue = s.queue.filter((x) => x !== a.id);
      delete s.best[a.id];
      if (s.tie) delete s.tie[a.id];
      if (s.ended?.id === a.id) s.ended = null;
      if (!ctx.players.length) { s.step = "end"; return ctx.finish(); }
      if (s.now?.id === a.id || (s.step === "next" && first === a.id)) next(s, ctx);
      return;
    }
    if (a.by === "clock") {
      if (a.type === "begin") return begin(s, ctx);
      if (a.type === "on" && s.step === "hit") return on(s, ctx);
      if (a.type === "past" && s.step === "ball") {
        const b = s.ball!, at = b.t0 + b.ms;
        return settle(s, { swung: false, dir: 0, off: 0, at, how: b.wide ? "wide" : "left", out: !b.wide && b.line === 0 ? "bowled" : null }, ctx);
      }
      return;
    }
    if (a.by === "host") {
      if (s.step !== "next") return;
      if (a.type === "go") begin(s, ctx);
      if (a.type === "skip" && s.queue.length > 1) { s.queue.shift(); next(s, ctx); }
      return;
    }
    if (a.type === "swing" && s.step === "ball" && s.now!.id === a.id) {
      const d = a.data as { at?: unknown; dir?: unknown } | null, dir = Number(d?.dir);
      if (dir === -1 || dir === 0 || dir === 1) swing(s, Number(d?.at) || ctx.now(), dir, ctx);
    }
    if (a.type === "go" && s.step === "next" && s.queue[0] === a.id) begin(s, ctx);
    if (a.type === "later") {
      const i = s.queue.indexOf(a.id);
      if (i < 0 || s.queue.length < 2) return;
      s.queue.splice(i, 1);
      s.queue.push(a.id);
      if (i === 0 && s.step === "next") next(s, ctx);
    }
  },
  tv: (s) => ({
    level: s.level, turns: s.turns, step: s.step, now: s.now, ball: s.ball, hit: s.hit, balls: ballsOf(s), lives: LIVES[s.level], bowler: BOWLERS[s.bowler], kind: s.hit && s.ball ? KINDS[s.ball.kind].name : null,
    queue: s.queue.slice(0, 3), left: s.queue.length, best: s.best, ranked: ranked(s), ended: s.ended, tie: s.tie, record: s.record, broke: s.broke,
  }),
  phone(s, id) {
    const list = ranked(s), top = list.find((x) => x !== id) ?? null, n = s.now;
    return {
      step: s.step, mine: n?.id === id, now: n?.id ?? null, runs: n?.runs ?? 0, marks: n?.marks ?? [], lives: LIVES[s.level] - (n?.outs ?? 0), togo: ballsOf(s) - (n?.bowled ?? 0),
      ball: s.ball?.n ?? 0, hit: s.hit && { runs: s.hit.runs, how: s.hit.how, out: s.hit.out, off: s.hit.off, swung: s.hit.swung }, tie: !!s.tie,
      ahead: s.queue.indexOf(id), last: s.queue.length < 2, best: s.best[id] ?? null, place: list.indexOf(id), beat: top ? { id: top, runs: s.best[top] } : null,
      list: [...new Set([...list, ...(n ? [n.id] : []), ...s.queue])].slice(0, 12).map((x) => ({ id: x, best: s.best[x] ?? null })), next: s.queue[0] ?? null,
    };
  },
};
export default six;
