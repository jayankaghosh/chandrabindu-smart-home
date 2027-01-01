// Six hitter: cricket seen from behind the stumps, one press a ball. Which way you press should suit the ball; when you
// press is how far it goes. The ball flies by the hub's clock, so the TV and the hub agree on where it was at a press.
import { levelOf, type Act, type Ctx, type Game, type GameRecord, type Level } from "./engine.ts";

/** Left, straight, right: as the TV shows it. */
export type Dir = -1 | 0 | 1;
export type Kind = "fast" | "rocket" | "slower" | "yorker" | "bouncer" | "swing" | "spin";
/** How long each takes to reach the bat, and how far along it bounces. */
export const KINDS: Record<Kind, { ms: number; bounce: number }> = {
  fast: { ms: 760, bounce: 0.7 }, rocket: { ms: 640, bounce: 0.74 }, slower: { ms: 1060, bounce: 0.68 }, yorker: { ms: 700, bounce: 0.95 },
  bouncer: { ms: 720, bounce: 0.56 }, swing: { ms: 820, bounce: 0.72 }, spin: { ms: 1120, bounce: 0.7 },
};
export interface Bowler { name: string; say: string; kinds: Kind[] }
export const BOWLERS: Bowler[] = [
  { name: "Rocket Rani", say: "Has been fined for speeding. On foot.", kinds: ["rocket", "fast", "rocket", "yorker"] },
  { name: "Googly Kaka", say: "Smiles just before it turns.", kinds: ["spin", "spin", "slower", "fast"] },
  { name: "Bouncer Bubai", say: "Aims for your eyebrows.", kinds: ["bouncer", "fast", "bouncer", "slower"] },
  { name: "Slow Motion Mashi", say: "Her slower one takes a tea break.", kinds: ["slower", "spin", "slower", "rocket"] },
  { name: "Toe Crusher Tutul", say: "Sponsored by a shoe shop.", kinds: ["yorker", "yorker", "fast", "slower"] },
  { name: "Banana Bapi", say: "Never bowled a straight one in his life.", kinds: ["swing", "swing", "fast", "yorker"] },
  { name: "Mystery Mitra", say: "Doesn't know what's coming either.", kinds: ["spin", "swing", "slower", "bouncer", "rocket", "yorker"] },
  { name: "Uncle Overarm", say: "Played once for the office team.", kinds: ["fast", "slower", "spin", "bouncer"] },
];

export interface Ball { n: number; kind: Kind; /** When it leaves the hand. */ t0: number; ms: number; from: Dir; line: Dir }
export interface Hit { swung: boolean; dir: Dir; /** How early (-) or late (+) the press was, in ms. */ off: number; runs: number; how: "hit" | "edge" | "missed" | "left"; out: "bowled" | "caught" | null; /** When the bat started to move. */ tap: number; /** When it met the ball, or the ball went past. */ at: number; /** When the hub knew: until then nobody is out. */ sure: number }
interface Now { id: string; runs: number; outs: number; bowled: number; marks: string[] }

export interface SixState {
  level: Level; /** The long one: twelve overs and ten wickets between everyone. */ innings: boolean; step: "next" | "ball" | "hit" | "end";
  queue: string[]; now: Now | null; team: { runs: number; outs: number; balls: number }; bowlers: number[]; bowler: number; ball: Ball | null; hit: Hit | null;
  best: Record<string, number>; ended: { id: string; runs: number; out: boolean; sixes: number } | null; tie: Record<string, number> | null;
  record: GameRecord | null; broke: boolean;
  /** How long after the hub's clock the ball is seen and pressed for, in ms: a TV shows its picture late. Learnt from the presses. */
  lag: number;
}

const NEXT = 7_000, SAME = 3_600, LATE = 400, MOST_LAG = 260;
export const OVERS = 12, WICKETS = 10;
/** The bat takes this long to come through, so that is how far ahead of the ball the right press is. */
export const LEAD = 170;
/** The last `lag` learnt, for the next game: it is mostly the same TV. */
let lastLag = 80;
/** How far off a press may be, in ms: middled, well hit, mistimed, a nick. */
export const WINDOWS = [48, 100, 155, 210];
/** Once the ball is through to the stumps it is too late, whatever the level. */
const GONE = LEAD + 50;
const WIDER: Record<Level, number> = { easy: 1.45, hard: 1 };
/** What each of those is worth: playing to the side the ball is on, next to it, and right across it. W is out, 0 finds a fielder. */
const WORTH = [[6, 4, 2, 1], [4, 2, 1, "W"], [2, 1, 0, "W"]] as const;
const LIVES: Record<Level, number> = { easy: 3, hard: 2 };
export const livesOf = (s: SixState) => (s.innings ? WICKETS : LIVES[s.level]);
const score = (s: SixState, id: string) => (s.best[id] ?? 0) * 1000 + (s.tie?.[id] ?? 0);
export const ranked = (s: SixState) => Object.keys(s.best).sort((a, b) => score(s, b) - score(s, a));
const ballsOf = (s: SixState) => (s.tie ? 3 : 6);
const one = <T>(ctx: Ctx, list: readonly T[]) => list[Math.floor(ctx.random() * list.length)];
const allOut = (s: SixState) => s.innings && (s.team.outs >= WICKETS || s.team.balls >= OVERS * 6);

function next(s: SixState, ctx: Ctx): void {
  s.step = "next";
  s.now = s.ball = s.hit = null;
  if (!s.queue.length) return over(s, ctx);
  if (!s.bowlers.length) s.bowlers = ctx.shuffle(BOWLERS.map((_, i) => i).filter((i) => i !== s.bowler));
  s.bowler = s.bowlers.shift()!;
  // Nobody has to pass anything on when the same one bats again.
  ctx.after(s.ended?.id === s.queue[0] ? SAME : NEXT, "begin");
}
function begin(s: SixState, ctx: Ctx): void {
  const id = s.queue.shift();
  if (!id) return over(s, ctx);
  s.now = { id, runs: 0, outs: 0, bowled: 0, marks: [] };
  s.ended = null;
  bowl(s, ctx);
}
function bowl(s: SixState, ctx: Ctx): void {
  const kind = one(ctx, BOWLERS[s.bowler].kinds), bends = kind === "swing" || kind === "spin";
  // A bouncer at the stumps would go over them.
  const from = one(ctx, (kind === "bouncer" ? [-1, 1] : [-1, 0, 1]) as Dir[]), line: Dir = !bends ? from : from ? 0 : one(ctx, [-1, 1] as Dir[]);
  const ms = Math.round(KINDS[kind].ms * (s.level === "hard" ? 1 : 1.25) * (0.96 + ctx.random() * 0.08));
  // Never the same wait twice: nobody can count it out.
  const t0 = ctx.now() + 1_150 + Math.round(ctx.random() * 800);
  s.ball = { n: (s.ball?.n ?? 0) + 1, kind, t0, ms, from, line };
  s.hit = null;
  s.step = "ball";
  ctx.after(t0 + ms + GONE - LEAD + 100 + s.lag - ctx.now(), "past");
}

function settle(s: SixState, did: Omit<Hit, "sure">, ctx: Ctx): void {
  const n = s.now!, hit = { ...did, sure: ctx.now() };
  s.hit = hit;
  s.step = "hit";
  n.runs += hit.runs; s.team.runs += hit.runs;
  if (hit.out) { n.outs++; s.team.outs++; }
  n.bowled++; s.team.balls++;
  n.marks.push(hit.out ? "W" : String(hit.runs));
  if (hit.runs === 6 || hit.out) ctx.blink();
  ctx.after(Math.max(0, hit.at - ctx.now()) + (hit.out ? 3_000 : hit.runs >= 4 ? 2_700 : 2_200), "on");
}

function swing(s: SixState, at: number, dir: Dir, ctx: Ctx): void {
  const b = s.ball!, t = Math.round(Math.min(ctx.now(), Math.max(ctx.now() - LATE, at))), meets = b.t0 + b.ms;
  // A finger resting on the phone while the bowler comes in isn't a swing.
  if (t < b.t0 + b.ms * 0.2) return;
  const off = t - (meets - LEAD) - s.lag, q = Math.abs(off), good = off > GONE ? -1 : WINDOWS.findIndex((x) => q <= x * WIDER[s.level]), worth = good < 0 ? null : WORTH[Math.abs(dir - b.line)][good];
  // An honest try says how late this TV is; a wild one doesn't.
  if (q < 300) s.lag = lastLag = Math.max(0, Math.min(MOST_LAG, Math.round(s.lag + off * 0.35)));
  const seen = { swung: true, dir, off, tap: t, at: meets, runs: 0, out: null };
  if (worth === null) return settle(s, { ...seen, how: "missed", out: b.line === 0 ? "bowled" : null }, ctx);
  // However late this TV is, the bat is seen to get there.
  seen.at = Math.max(meets, t + 70);
  settle(s, { ...seen, how: good === 3 ? "edge" : "hit", runs: worth === "W" ? 0 : worth, out: worth === "W" && s.level === "hard" ? "caught" : null }, ctx);
}

/** A record of each length of game. Relaxed bowling doesn't make any. */
function keep(s: SixState, runs: number, name: string, ctx: Ctx): void {
  const was = s.innings ? s.record?.long : s.record;
  if (s.level !== "hard" || runs <= (was?.score ?? 0)) return;
  const now = { score: runs, name, at: ctx.now() };
  s.record = s.innings ? { ...(s.record ?? { score: 0, name: "", at: 0 }), long: now } : { ...now, long: s.record?.long };
  s.broke = true;
  ctx.keep(s.record);
}
function on(s: SixState, ctx: Ctx): void {
  const n = s.now!;
  if (s.innings ? s.team.balls % 6 && !allOut(s) : n.bowled < ballsOf(s) && n.outs < livesOf(s)) return bowl(s, ctx);
  s.ended = { id: n.id, runs: n.runs, out: !s.innings && n.outs >= livesOf(s), sixes: n.marks.filter((m) => m === "6").length };
  if (s.innings) {
    s.best[n.id] = (s.best[n.id] ?? 0) + n.runs;
    s.queue.push(n.id);
    if (allOut(s)) { keep(s, s.team.runs, Object.keys(s.best).length > 1 ? "Everyone" : ctx.name(n.id), ctx); return over(s, ctx); }
  } else if (s.tie && n.id in s.tie) s.tie[n.id] = Math.max(s.tie[n.id], n.runs);
  else s.best[n.id] = Math.max(s.best[n.id] ?? 0, n.runs);
  if (!s.tie && !s.innings) keep(s, n.runs, ctx.name(n.id), ctx);
  next(s, ctx);
}

function over(s: SixState, ctx: Ctx): void {
  const list = ranked(s), top = list.filter((id) => s.best[id] > 0 && score(s, id) === score(s, list[0]) && ctx.players.includes(id));
  if (!s.innings && !s.tie && top.length > 1) {
    s.tie = Object.fromEntries(top.map((id) => [id, 0]));
    s.queue = top;
    return next(s, ctx);
  }
  s.step = "end";
  ctx.finish();
}

const six: Game<SixState> = {
  start(ctx, last, how) {
    const asked = (how as { innings?: unknown } | undefined)?.innings;
    const old = ctx.record();
    // More than six sixes can only be from when some balls counted double: nobody could beat it now.
    const record = old && old.score > 36 ? { ...old, score: 0 } : old;
    const s: SixState = {
      level: levelOf(how, last), innings: typeof asked === "boolean" ? asked : last?.innings ?? true, step: "next", queue: ctx.shuffle(ctx.players), now: null, team: { runs: 0, outs: 0, balls: 0 }, bowlers: [], bowler: -1, ball: null, hit: null,
      best: {}, ended: null, tie: null, record, broke: false, lag: lastLag,
    };
    next(s, ctx);
    return s;
  },
  act(s: SixState, a: Act, ctx: Ctx) {
    if (s.step === "end") return;
    if (a.by === "come") { if (!s.tie) s.queue.push(a.id); return; }
    if (a.by === "back") { if (s.ball) s.ball.t0 += a.ms; if (s.hit) { s.hit.at += a.ms; s.hit.tap += a.ms; s.hit.sure += a.ms; } return; }
    if (a.by === "gone") {
      const first = s.queue[0], batting = s.now?.id === a.id;
      s.queue = s.queue.filter((x) => x !== a.id);
      // What they made for everyone stays made.
      if (!s.innings) delete s.best[a.id];
      else if (batting) s.best[a.id] = (s.best[a.id] ?? 0) + s.now!.runs;
      if (s.tie) delete s.tie[a.id];
      if (s.ended?.id === a.id) s.ended = null;
      if (!ctx.players.length) { s.step = "end"; return ctx.finish(); }
      if (batting || (s.step === "next" && first === a.id)) next(s, ctx);
      return;
    }
    if (a.by === "clock") {
      if (a.type === "begin") return begin(s, ctx);
      if (a.type === "on" && s.step === "hit") return on(s, ctx);
      if (a.type === "past" && s.step === "ball") {
        const b = s.ball!, at = b.t0 + b.ms;
        return settle(s, { swung: false, dir: 0, off: 0, tap: at, at, runs: 0, how: "left", out: b.line === 0 ? "bowled" : null }, ctx);
      }
      return;
    }
    if (a.by === "host") {
      if (s.step !== "next") return;
      if (a.type === "go") begin(s, ctx);
      if (a.type === "skip" && s.queue.length > 1) { const id = s.queue.shift()!; if (s.innings) s.queue.push(id); next(s, ctx); }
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
    level: s.level, innings: s.innings, step: s.step, now: s.now, team: s.team, ball: s.ball, hit: s.hit, balls: ballsOf(s), lives: livesOf(s), bowler: BOWLERS[s.bowler],
    queue: s.queue.slice(0, 3), left: s.queue.length, best: s.best, ranked: ranked(s), ended: s.ended, tie: s.tie, record: (s.innings ? s.record?.long : s.record?.score && s.record) || null, broke: s.broke,
  }),
  phone(s, id) {
    const list = ranked(s), top = list.find((x) => x !== id) ?? null, n = s.now;
    return {
      step: s.step, mine: n?.id === id, now: n?.id ?? null, runs: n?.runs ?? 0, marks: n?.marks ?? [], lives: livesOf(s) - (s.innings ? s.team.outs : n?.outs ?? 0), togo: s.innings ? 6 - (s.team.balls % 6) : ballsOf(s) - (n?.bowled ?? 0),
      ball: s.ball?.n ?? 0, hit: s.hit && { runs: s.hit.runs, how: s.hit.how, out: s.hit.out, off: s.hit.off, swung: s.hit.swung }, tie: !!s.tie, team: s.innings ? s.team : null,
      ahead: s.queue.indexOf(id), last: s.queue.length < 2, best: s.best[id] ?? null, place: list.indexOf(id), beat: top && !s.innings ? { id: top, runs: s.best[top] } : null,
      list: [...new Set([...list, ...(n ? [n.id] : []), ...s.queue])].slice(0, 12).map((x) => ({ id: x, best: s.best[x] ?? null })), next: s.queue[0] ?? null,
    };
  },
};
export default six;
