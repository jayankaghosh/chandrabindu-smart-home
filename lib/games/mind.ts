// Mind range: two secret numbers, and a guess in turn at the other's. Every guess is answered higher or lower, on the TV for all.
// The first to find a number wins there and then: there is no last turn for the other. On Tricky each may have one answer about their
// own number turned round, so halving what is left no longer does it.
import type { Ctx, Game } from "./engine.ts";

export const RANGES = [100, 1_000, 10_000];
const PICK = 90_000, TURN = 60_000, SHOWN = 12;

export interface Guess { by: string; n: number; say: "higher" | "lower" | "found"; lie?: true }
export interface MindState {
  range: number;
  step: "pick" | "guess" | "end";
  /** Each player's own number. Only ever theirs to see until the end. */
  secret: Record<string, number>;
  first: string;
  turn: string;
  guesses: Guess[];
  /** Each one's lie: kept, to be told at the next guess, or told. Null when nobody may. */
  lies: Record<string, "kept" | "next" | "told"> | null;
  /** Whose time ran out, right before this turn. */
  slept: string | null;
  winner: string | null;
  /** Rounds won in this room. */
  wins: Record<string, number>;
}

const other = (ctx: Ctx, id: string) => ctx.players.find((x) => x !== id)!;
const whole = (v: unknown, from: number, to: number): v is number => Number.isInteger(v) && (v as number) >= from && (v as number) <= to;

/** What `id`'s guesses have left of the other's number. */
export function span(s: MindState, id: string): [number, number] {
  let from = 1, to = s.range;
  for (const g of s.guesses) {
    if (g.by !== id) continue;
    if (g.say !== "lower") from = Math.max(from, g.say === "found" ? g.n : g.n + 1);
    if (g.say !== "higher") to = Math.min(to, g.say === "found" ? g.n : g.n - 1);
  }
  return [from, to];
}

function pick(s: MindState, id: string, n: number, ctx: Ctx): void {
  s.secret[id] = n;
  if (!ctx.players.every((x) => x in s.secret)) return;
  s.step = "guess";
  ctx.after(TURN, "turn");
}

function guess(s: MindState, id: string, n: number, ctx: Ctx): void {
  const them = other(ctx, id), real = s.secret[them];
  const lie = s.lies?.[them] === "next" && n !== real;
  if (lie) s.lies![them] = "told";
  s.guesses.push({ by: id, n, say: n === real ? "found" : n < real !== lie ? "higher" : "lower", ...(lie && { lie }) });
  s.slept = null;
  if (n !== real) {
    s.turn = them;
    return ctx.after(TURN, "turn");
  }
  s.step = "end";
  s.winner = id;
  s.wins[id] = (s.wins[id] ?? 0) + 1;
  ctx.blink();
  ctx.finish();
}

const otherOf = (s: MindState, id: string) => Object.keys(s.secret).find((x) => x !== id)!;
const hunt = (s: MindState, id: string) => {
  const mine = s.guesses.filter((g) => g.by === id), [low, high] = span(s, id), odd = low > high, [from, to] = odd ? [1, s.range] : [low, high];
  // `odd`: the answers can't all be true.
  return { from, to, odd, tries: mine.length, last: mine.slice(-SHOWN).map(({ n, say }) => ({ n, say })) };
};
/** What everyone may know. A secret is in it only once the round is over. */
const open = (s: MindState) => ({
  range: s.range, step: s.step, first: s.first, turn: s.turn, slept: s.slept, winner: s.winner, wins: s.wins,
  said: s.guesses.length ? { by: s.guesses.at(-1)!.by, n: s.guesses.at(-1)!.n, say: s.guesses.at(-1)!.say } : null, tricky: Boolean(s.lies),
  told: s.step === "end" ? s.guesses.filter((g) => g.lie).map((g) => ({ by: otherOf(s, g.by), n: g.n })) : [], count: s.guesses.length, numbers: s.step === "end" ? s.secret : null,
});

const mind: Game<MindState> = {
  start(ctx, last, how) {
    const { range: asked, level } = (how ?? {}) as { range?: unknown; level?: unknown }, tricky = level ? level === "hard" : Boolean(last?.lies);
    const range = RANGES.find((r) => r === asked) ?? last?.range ?? RANGES[0];
    // The start goes back and forth. With someone new in the chair, whoever lost the last round has it.
    const here = (id?: string | null) => (id && ctx.players.includes(id) ? id : null);
    const loser = last?.winner ? Object.keys(last.secret).find((id) => id !== last.winner) : null;
    const first = (here(last?.first) && other(ctx, last!.first)) ?? here(loser) ?? ctx.shuffle(ctx.players)[0];
    ctx.after(PICK, "pick");
    return { range, step: "pick", secret: {}, first, turn: first, guesses: [], lies: tricky ? Object.fromEntries(ctx.players.map((id) => [id, "kept" as const])) : null, slept: null, winner: null, wins: { ...last?.wins } };
  },

  act(s, a, ctx) {
    if (a.by === "clock") {
      // Nobody is kept waiting: a number is picked for whoever didn't, and a turn slept through goes to the other.
      if (s.step === "pick") for (const id of ctx.players) { if (!(id in s.secret)) pick(s, id, 1 + Math.floor(ctx.random() * s.range), ctx); }
      else if (s.step === "guess") {
        s.slept = s.turn;
        s.turn = other(ctx, s.turn);
        ctx.after(TURN, "turn");
      }
      return;
    }
    if (a.by !== "player") return;
    if (a.type === "pick" && s.step === "pick" && !(a.id in s.secret) && whole(a.data, 1, s.range)) pick(s, a.id, a.data, ctx);
    // One that is already ruled out would only waste the turn.
    if (a.type === "guess" && s.step === "guess" && s.turn === a.id && whole(a.data, ...((s.lies ? [1, s.range] : span(s, a.id)) as [number, number]))) guess(s, a.id, a.data, ctx);
    if (a.type === "lie" && s.lies && s.step === "guess" && s.turn !== a.id && s.lies[a.id] !== "told") s.lies[a.id] = s.lies[a.id] === "next" ? "kept" : "next";
  },

  tv: (s, ctx) => ({ ...open(s), players: ctx.players.map((id) => ({ id, ready: id in s.secret, ...hunt(s, id) })) }),
  phone: (s, id, ctx) => ({ ...open(s), them: other(ctx, id), theirsReady: other(ctx, id) in s.secret, mine: s.secret[id] ?? null, lie: s.lies?.[id] ?? null, ...hunt(s, id) }),
};
export default mind;
