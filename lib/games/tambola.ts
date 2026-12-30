// Tambola (Housie): the TV calls 1 to 90 in a random order, each phone has a ticket. First to claim a prize gets it. A
// claim counts only the numbers the player marked, and a wrong one keeps them out of the next number.
import { levelOf, type Ctx, type Game, type Level } from "./engine.ts";
import { CLASSIC, missing, POINTS, PRIZES, type Prize } from "./tambolaPrizes.ts";

const FIRST = 6_000, EVERY = 7_000, LAST = 20_000;
/** Three rows of nine, 0 where there is no number. */
export type Ticket = number[][];

export interface TambolaState {
  bag: number[];
  called: number[];
  tickets: Record<string, Ticket>;
  marks: Record<string, number[]>;
  level: Level;
  /** What there is to win this time: the usual five, or five drawn from all of them. The full house always. */
  prizes: Prize[];
  won: Partial<Record<Prize, string>>;
  /** How many numbers must be out before this player may claim again. */
  wait: Record<string, number>;
  claim: { id: string; what: Prize; ok: boolean; n: number } | null;
  how: "full" | "out" | null;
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

const has = (t: Ticket, marks: number[], what: Prize) => { const left = missing(t, new Set(marks), what); return Array.isArray(left) ? !left.length : !left; };
function choosePrizes(ctx: Ctx, level: Level, last?: Prize[]): Prize[] {
  if (level === "easy") return CLASSIC;
  // What wasn't there last time comes first.
  const all = ctx.shuffle(PRIZES.filter((p) => p !== "full")), five = [...all.filter((p) => !last?.includes(p)), ...all.filter((p) => last?.includes(p))].slice(0, 5);
  return PRIZES.filter((p) => p === "full" || five.includes(p));
}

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
  start(ctx, last, how) {
    const level = levelOf(how, last);
    ctx.after(FIRST, "call");
    return {
      bag: ctx.shuffle(Array.from({ length: 90 }, (_, i) => i + 1)), called: [],
      tickets: Object.fromEntries(ctx.players.map((id) => [id, makeTicket(ctx)])),
      marks: Object.fromEntries(ctx.players.map((id) => [id, []])),
      level, prizes: choosePrizes(ctx, level, last?.prizes), won: {}, wait: {}, claim: null, how: null, scores: { ...last?.scores },
    };
  },

  act(s, a, ctx) {
    if (s.how) return;
    if (a.by === "clock" || (a.by === "host" && a.type === "next")) return call(s, ctx);
    if (a.by === "gone") { delete s.tickets[a.id]; return; }
    if (a.by !== "player" || !s.tickets[a.id]) return;
    const t = s.tickets[a.id], marks = s.marks[a.id];
    if (a.type === "mark") {
      const n = Number(a.data);
      if (n && t.flat().includes(n) && s.called.includes(n) && !marks.includes(n)) marks.push(n);
    } else if (a.type === "claim") {
      const what = s.prizes.find((p) => p === a.data);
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

  tv: (s) => ({ called: s.called, prizes: s.prizes, won: s.won, claim: s.claim, how: s.how, scores: s.how ? s.scores : null }),

  phone(s, id) {
    const barred = (s.wait[id] ?? 0) - s.called.length;
    return {
      ticket: s.tickets[id], marks: s.marks[id], called: s.called, prizes: s.prizes, won: s.won,
      barred: Math.max(0, barred), how: s.how, mine: s.prizes.filter((p) => s.won[p] === id),
    };
  },
};
export default tambola;
