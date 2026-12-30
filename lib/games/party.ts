// What the party games have in common: whoever comes last pays a forfeit the table chose, and turns go round fairly.
import type { Ctx } from "./engine.ts";

export type Forfeit = "none" | "sip" | "water" | "dare";
export const FORFEITS: Record<Forfeit, string> = { none: "Nothing", sip: "A sip", water: "A glass of water", dare: "A silly dare" };
const DARES = [
  "Sing the chorus of a song the others pick.", "Talk like a newsreader until the next game ends.", "Do your best walk down a red carpet.", "Give everyone here a sincere compliment.", "Do an impression of someone in this room.",
  "Dance for 20 seconds with no music.", "Make the next round of snacks.", "Speak only in questions for five minutes.", "Tell the worst joke you know, with total confidence.", "Let the others choose your name for the next game.",
  "Hold a dramatic farewell speech for your glass.", "Be the house butler for ten minutes.",
];
export interface Party { forfeit: Forfeit; scores: Record<string, number>; pay: { who: string[]; text: string } | null; /** The 18+ cards are out. The room asks every phone first, and everything turns red. */ adult: boolean }

export function party(how: unknown, last?: Party): Party {
  const { forfeit: asked, adult } = (how ?? {}) as { forfeit?: unknown; adult?: unknown };
  return { forfeit: typeof asked === "string" && Object.hasOwn(FORFEITS, asked) ? (asked as Forfeit) : last?.forfeit ?? "none", scores: { ...last?.scores }, pay: null, adult: typeof adult === "boolean" ? adult : last?.adult ?? false };
}
export function give(s: Party, id: string, n: number): void {
  if (n) s.scores[id] = (s.scores[id] ?? 0) + n;
}
/** The game is over: the last one, or ones, pay. Nobody does when all are level. */
export function settle(s: Party, ctx: Ctx): void {
  const n = ctx.players.map((id) => s.scores[id] ?? 0), low = Math.min(...n);
  if (s.forfeit !== "none" && Math.max(...n) > low) s.pay = { who: ctx.players.filter((id) => (s.scores[id] ?? 0) === low), text: s.forfeit === "dare" ? ctx.shuffle(DARES)[0] : s.forfeit === "sip" ? "One sip of whatever is in your glass." : "One big glass of water. You'll be glad tomorrow." };
  ctx.blink();
  ctx.finish();
}
/** Everyone `times` over, never the same one twice in a row unless there is only one. */
export const rounds = (ctx: Ctx, times: number): string[] => { const l = ctx.shuffle(ctx.players); return Array.from({ length: times }, () => l).flat(); };
/** Takes someone out of the turns still to come, and says how many of theirs were before `turn`. */
export function dropTurns(order: string[], turn: number, id: string): { order: string[]; turn: number } {
  return { order: order.filter((x) => x !== id), turn: turn - order.slice(0, turn).filter((x) => x === id).length };
}
export const standing = (s: Party, ctx: Ctx) => ctx.players.map((id) => ({ id, n: s.scores[id] ?? 0 })).sort((a, b) => b.n - a.n);
