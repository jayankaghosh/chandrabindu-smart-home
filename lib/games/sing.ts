// Hit the note: a ball floats along, and planks with one hole each stand in its way. Singing higher lifts it, singing lower
// drops it. One player at a time, quickest to the end wins. The phone only says how high the voice is; the ball is flown here.
import type { Act, Ctx, Game, GameRecord } from "./engine.ts";

/** "do": an F. The same note lower or higher counts too, so every voice can play. */
export const DO = 65;
/** Half tones off the middle of a hole that still fit: nobody has to be quite in tune. */
export const FITS = 1.5;
/** One plank to the next is 1. The ball and half a plank's thickness together take this much of it. */
export const NEAR = 0.05;
export const FROM = -1, END = 7.7;
const FAST = 1.1, SLOW = 0.35, BACK = 1.25, PUSH = 2, STEP = 16;
export const GAP = 2_500;
const READY = 45_000, AFTER = 4_500, LIMIT = 90_000, IDLE = 12_000, TRAIL = 700;
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];

export type Kind = "up" | "hop" | "new";
const KINDS: Kind[] = ["up", "hop", "new"];
export interface Run {
  id: string; t0: number;
  /** How far the ball has been flown, where it is, how fast, and the planks behind it. */
  t: number; x: number; y: number; v: number; n: number; inside: boolean; hits: number;
  /** The voice, in half tones (60 is the middle C). null: silent. */
  m: number | null;
  /** Where it was lately, for the TV: [time, x, y]. */
  trail: [number, number, number][];
}
export interface Went { ms: number | null; n: number }
export interface SingState {
  kind: Kind; course: number[];
  step: "next" | "sing" | "end";
  queue: string[]; run: Run | null;
  best: Record<string, Went>;
  ended: ({ id: string } & Went) | null;
  /** Who didn't come when it was their turn. */
  late: Record<string, number>;
  record: GameRecord | null; broke: boolean;
  /** When the clock for a silent phone was last put back. */
  heard: number;
}

/** The voice in half tones above "do", taken in the octave that is nearest to the hole. */
export function near(m: number, hole: number): number {
  let s = m - DO;
  s += 12 * Math.round((hole - s) / 12);
  return s < -2 ? s + 12 : s > 14 ? s - 12 : s;
}

/** Flies the ball on until `to`. True when it is through. */
export function fly(r: Run, course: number[], to: number): boolean {
  while (r.t + STEP <= to) {
    const dt = STEP / 1000, hole = course[Math.min(r.n, course.length - 1)], s = r.m === null ? null : near(r.m, hole);
    r.t += STEP;
    r.y = s === null ? Math.max(-1, r.y - 2.5 * dt) : r.y + (s - r.y) * (1 - Math.exp(-9 * dt));
    // On the right note it hurries.
    const want = s !== null && Math.abs(s - hole) <= FITS ? FAST : SLOW;
    r.v = r.v < want ? Math.min(want, r.v + PUSH * dt) : Math.max(want, r.v - 2 * PUSH * dt);
    r.x += r.v * dt;
    let turned = false;
    if (r.n < course.length) {
      if (!r.inside && r.x >= r.n - NEAR) {
        if (Math.abs(r.y - hole) <= FITS) r.inside = true;
        else { r.x = r.n - NEAR; r.v = -BACK; r.hits++; turned = true; }
      }
      if (r.inside) {
        r.y = Math.max(hole - FITS, Math.min(hole + FITS, r.y));
        if (r.x >= r.n + NEAR) { r.inside = false; r.n++; }
      }
    }
    if (turned || r.t - (r.trail.at(-1)?.[0] ?? 0) >= 40) r.trail.push([r.t, +r.x.toFixed(3), +r.y.toFixed(2)]);
    if (r.x >= END) { r.trail.push([r.t + 1, +r.x.toFixed(3), +r.y.toFixed(2)]); return true; }
  }
  while (r.trail.length > 2 && r.trail[0][0] < r.t - TRAIL) r.trail.shift();
  return false;
}

/** Eight holes nobody has sung before: no note twice running, and no jump further than most people can sing. */
function made(ctx: Pick<Ctx, "random">): number[] {
  const l = [0];
  while (l.length < 8) { const can = SCALE.filter((n) => n !== l.at(-1) && Math.abs(n - l.at(-1)!) <= 5); l.push(can[Math.floor(ctx.random() * can.length)]); }
  return l;
}
const courseOf = (kind: Kind, ctx: Ctx) => (kind === "up" ? SCALE : kind === "hop" ? [0, 4, 7, 12, 9, 5, 2, 0] : made(ctx));

const better = (a: Went, b: Went | undefined) => !b || (a.ms ?? Infinity) < (b.ms ?? Infinity) || (a.ms === null && b.ms === null && a.n > b.n);
export const ranked = (s: SingState) => Object.keys(s.best).sort((a, b) => (better(s.best[a], s.best[b]) ? -1 : better(s.best[b], s.best[a]) ? 1 : 0));
const kept = (r: GameRecord | null, kind: Kind) => (kind === "up" ? (r?.score ? r : null) : kind === "hop" ? r?.long ?? null : null);

/** The next in the queue has to switch the microphone on, so nothing begins without them. */
function next(s: SingState, ctx: Ctx): void {
  s.step = "next";
  s.run = null;
  if (!s.queue.length && !s.ended) { s.step = "end"; return ctx.finish(); }
  ctx.after(s.queue.length ? READY : AFTER, "wait");
}
function begin(s: SingState, ctx: Ctx): void {
  const id = s.queue.shift()!, t0 = ctx.now() + GAP;
  s.run = { id, t0, t: t0, x: FROM, y: 0, v: 0, n: 0, inside: false, hits: 0, m: null, trail: [[t0, FROM, 0]] };
  s.step = "sing";
  s.ended = null;
  s.heard = ctx.now();
  ctx.after(GAP + IDLE, "idle");
}
function ended(s: SingState, ctx: Ctx, through: boolean): void {
  const r = s.run!, went: Went = { ms: through ? r.t - r.t0 : null, n: r.n };
  s.ended = { id: r.id, ...went };
  s.broke = false;
  if (better(went, s.best[r.id])) s.best[r.id] = went;
  if (went.ms !== null && s.kind !== "new" && went.ms < (kept(s.record, s.kind)?.score ?? Infinity)) {
    const mine = { score: went.ms, name: ctx.name(r.id), at: ctx.now() };
    s.record = s.kind === "up" ? { ...mine, long: s.record?.long } : { ...(s.record ?? { score: 0, name: "", at: 0 }), long: mine };
    s.broke = true;
    ctx.keep(s.record);
  }
  ctx.blink();
  next(s, ctx);
}

const sing: Game<SingState> = {
  start(ctx, last, how) {
    const asked = (how as { kind?: unknown } | undefined)?.kind, kind = KINDS.find((k) => k === asked) ?? last?.kind ?? "up";
    const s: SingState = { kind, course: courseOf(kind, ctx), step: "next", queue: ctx.shuffle(ctx.players), run: null, best: {}, ended: null, late: {}, record: ctx.record(), broke: false, heard: 0 };
    next(s, ctx);
    return s;
  },

  act(s: SingState, a: Act, ctx: Ctx) {
    if (s.step === "end") return;
    const r = s.run;
    if (a.by === "come") { s.queue.push(a.id); if (s.step === "next" && s.queue.length === 1) ctx.after(READY, "wait"); return; }
    if (a.by === "back") { if (r) { r.t0 += a.ms; r.t += a.ms; r.trail.forEach((p) => { p[0] += a.ms; }); } return; }
    if (a.by === "gone") {
      const first = s.queue[0] === a.id;
      s.queue = s.queue.filter((x) => x !== a.id);
      delete s.best[a.id];
      if (s.ended?.id === a.id) s.ended = null;
      if (!ctx.players.length) { s.step = "end"; return ctx.finish(); }
      if (r?.id === a.id || (first && s.step === "next")) next(s, ctx);
      return;
    }
    const pass = () => {
      const id = s.queue.shift();
      s.ended = null;
      // Once more at the end of the queue, and then it goes on without them.
      if (id && (s.late[id] = (s.late[id] ?? 0) + 1) < 2) s.queue.push(id);
      next(s, ctx);
    };
    if (a.by === "clock") {
      if (s.step === "sing") return ended(s, ctx, false);
      if (!s.queue.length) s.ended = null;
      return s.queue.length ? pass() : next(s, ctx);
    }
    if (a.by === "host") { if (a.type === "skip" && s.step === "next" && s.queue.length > 1) pass(); return; }
    if (a.type === "go" && s.step === "next" && s.queue[0] === a.id) return begin(s, ctx);
    if (a.type === "later" && s.queue.length > 1 && s.queue.includes(a.id)) {
      const first = s.queue[0] === a.id;
      s.queue = [...s.queue.filter((x) => x !== a.id), a.id];
      if (first && s.step === "next") next(s, ctx);
      return;
    }
    if (!r || s.step !== "sing" || r.id !== a.id) return;
    if (a.type === "stop") return ended(s, ctx, false);
    if (a.type !== "sing") return;
    const { t, m } = (a.data ?? {}) as { t?: unknown; m?: unknown }, now = ctx.now();
    const at = Math.min(now, Math.max(now - 1_000, typeof t === "number" && Number.isFinite(t) ? t : now));
    if (at < r.t0) return;
    // A phone that wasn't heard for a while wasn't singing either.
    let through = false;
    if (at > r.t + 600) { through = fly(r, s.course, r.t + 600); r.m = null; }
    if (through || fly(r, s.course, at)) return ended(s, ctx, true);
    r.m = typeof m === "number" && m > 20 && m < 110 ? m : null;
    if (r.t - r.t0 > LIMIT) return ended(s, ctx, false);
    // Every screen is told when the clock changes, so not with every note.
    if (now - s.heard > 4_000) { s.heard = now; ctx.after(IDLE, "idle"); }
  },

  tv: (s) => ({
    kind: s.kind, course: s.course, step: s.step, queue: s.queue.slice(0, 3), left: s.queue.length, best: s.best, ranked: ranked(s), ended: s.ended, broke: s.broke, record: kept(s.record, s.kind),
    run: s.run && { id: s.run.id, t0: s.run.t0, n: s.run.n, hits: s.run.hits, trail: s.run.trail },
  }),

  phone(s, id) {
    const list = ranked(s), mine = s.run?.id === id;
    return {
      step: s.step, mine, now: s.run?.id ?? null, course: mine ? s.course : null, n: mine ? s.run!.n : 0, t0: mine ? s.run!.t0 : 0,
      ahead: s.queue.indexOf(id), last: s.queue.length < 2, next: s.queue[0] ?? null, best: s.best[id] ?? null, place: list.indexOf(id),
      list: [...new Set([...list, ...(s.run ? [s.run.id] : []), ...s.queue])].slice(0, 12).map((x) => ({ id: x, best: s.best[x] ?? null })),
    };
  },
};
export default sing;
