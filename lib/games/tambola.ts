// Tambola (Housie): the TV calls 1 to 90 in a random order, each phone has a ticket. First to claim a prize gets it. A
// claim counts only the numbers the player marked, and a wrong one keeps them out of the next number.
import type { Ctx, Game } from "./engine.ts";

const FIRST = 6_000, EVERY = 7_000, LAST = 20_000;
export const PRIZES = ["five", "top", "middle", "bottom", "full"] as const;
export type Prize = (typeof PRIZES)[number];
const POINTS: Record<Prize, number> = { five: 2, top: 3, middle: 3, bottom: 3, full: 6 };
/** Three rows of nine, 0 where there is no number. */
export type Ticket = number[][];

export interface TambolaState {
  bag: number[];
  called: number[];
  tickets: Record<string, Ticket>;
  marks: Record<string, number[]>;
  won: Partial<Record<Prize, string>>;
  /** How many numbers must be out before this player may claim again. */
  wait: Record<string, number>;
  claim: { id: string; what: Prize; ok: boolean; n: number } | null;
  how: "full" | "out" | "short" | null;
  scores: Record<string, number>;
}

export function makeTicket(ctx: Pick<Ctx, "random" | "shuffle">): Ticket {
  // Each column has one to three numbers, fifteen in all.
  const count = Array(9).fill(1);
  for (let left = 6; left; ) {
    const c = Math.floor(ctx.random() * 9);
    if (count[c] < 3) { count[c]++; left--; }
  }
  const rows: Ticket = [0, 1, 2].map(() => Array(9).fill(0));
  const room = [5, 5, 5];
  // The fullest columns first, always into the emptiest rows: that is what makes every row come out at five.
  for (const c of ctx.shuffle([...count.keys()]).sort((a, b) => count[b] - count[a])) {
    const at = ctx.shuffle([0, 1, 2]).sort((a, b) => room[b] - room[a]).slice(0, count[c]).sort();
    const from = c ? c * 10 : 1, to = c === 8 ? 90 : c * 10 + 9;
    const nums = ctx.shuffle(Array.from({ length: to - from + 1 }, (_, i) => from + i)).slice(0, at.length).sort((a, b) => a - b);
    at.forEach((r, i) => { rows[r][c] = nums[i]; room[r]--; });
  }
  return rows;
}

const need = (t: Ticket, what: Prize) => (what === "five" || what === "full" ? t.flat() : t[{ top: 0, middle: 1, bottom: 2 }[what]]).filter(Boolean);
const has = (t: Ticket, marks: number[], what: Prize) => (what === "five" ? marks.length >= 5 : need(t, what).every((n) => marks.includes(n)));

function call(s: TambolaState, ctx: Ctx): void {
  const n = s.bag.pop();
  if (n === undefined) return end(s, ctx, "out");
  s.called.push(n);
  ctx.after(s.bag.length ? EVERY : LAST, "call");
}

function end(s: TambolaState, ctx: Ctx, how: NonNullable<TambolaState["how"]>): void {
  s.how = how;
  for (const [what, id] of Object.entries(s.won)) s.scores[id] = (s.scores[id] ?? 0) + POINTS[what as Prize];
  ctx.finish();
}

const tambola: Game<TambolaState> = {
  start(ctx, last) {
    ctx.after(FIRST, "call");
    return {
      bag: ctx.shuffle(Array.from({ length: 90 }, (_, i) => i + 1)), called: [],
      tickets: Object.fromEntries(ctx.players.map((id) => [id, makeTicket(ctx)])),
      marks: Object.fromEntries(ctx.players.map((id) => [id, []])),
      won: {}, wait: {}, claim: null, how: null, scores: { ...last?.scores },
    };
  },

  act(s, a, ctx) {
    if (s.how) return;
    if (a.by === "clock" || (a.by === "host" && a.type === "next")) return call(s, ctx);
    if (a.by === "gone") { delete s.tickets[a.id]; if (ctx.players.length < 2) end(s, ctx, "short"); return; }
    if (a.by !== "player" || !s.tickets[a.id]) return;
    const t = s.tickets[a.id], marks = s.marks[a.id];
    if (a.type === "mark") {
      const n = Number(a.data);
      if (n && t.flat().includes(n) && s.called.includes(n) && !marks.includes(n)) marks.push(n);
    } else if (a.type === "claim") {
      const what = PRIZES.find((p) => p === a.data);
      if (!what || s.won[what] || s.called.length < (s.wait[a.id] ?? 0)) return;
      const ok = has(t, marks, what);
      s.claim = { id: a.id, what, ok, n: (s.claim?.n ?? 0) + 1 };
      if (!ok) { s.wait[a.id] = Math.min(90, s.called.length + 2); return; }
      s.won[what] = a.id;
      ctx.blink();
      if (what === "full") end(s, ctx, "full");
      else if (s.bag.length) ctx.after(EVERY, "call");
    }
  },

  tv: (s) => ({ called: s.called, won: s.won, claim: s.claim, how: s.how, scores: s.how ? s.scores : null }),

  phone(s, id) {
    const barred = (s.wait[id] ?? 0) - s.called.length;
    return {
      ticket: s.tickets[id], marks: s.marks[id], called: s.called, won: s.won,
      barred: Math.max(0, barred), how: s.how, mine: PRIZES.filter((p) => s.won[p] === id),
    };
  },
};
export default tambola;
