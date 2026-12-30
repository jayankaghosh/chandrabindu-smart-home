// Defend the impossible: pick one of two ridiculous claims and argue for it. "Facts" land on the TV while you talk, and have to be worked in.
// The others say how convinced they are; nobody hears who said what.
import { fresh, levelOf, type Ctx, type Game, type Level } from "./engine.ts";
import { dropTurns, give, party, rounds, settle, standing, type Party } from "./party.ts";
import { ADULT, CLAIMS, FACTS } from "./pleadCards.ts";

const CHOOSE = 30_000, PART = 15_000, VOTE = 30_000, SHOW = 9_000;
export interface PleadState extends Party { step: "choose" | "speak" | "vote" | "show" | "end"; level: Level; order: string[]; turn: number; two: string[]; claim: string; facts: string[]; part: number; votes: Record<string, number>; got: number }
function next(s: PleadState, ctx: Ctx, turn: number): void {
  s.turn = turn;
  if (turn >= s.order.length) { s.step = "end"; return settle(s, ctx); }
  s.step = "choose";
  s.two = fresh(ctx, s.adult ? ADULT.claims : CLAIMS, 2, (x) => x);
  s.facts = fresh(ctx, s.adult ? ADULT.facts : FACTS, s.level === "hard" ? 3 : 1, (x) => x);
  s.claim = "";
  s.votes = {};
  s.part = 0;
  ctx.after(CHOOSE, "choose");
}
function speak(s: PleadState, ctx: Ctx, claim: string): void {
  s.claim = claim;
  s.step = "speak";
  ctx.after(PART, "speak");
}
function count(s: PleadState, ctx: Ctx): void {
  const v = Object.values(s.votes);
  s.step = "show";
  // Out of ten, however many are listening.
  s.got = v.length ? Math.round((v.reduce((x, y) => x + y, 0) / v.length) * 2) : 0;
  give(s, s.order[s.turn], s.got);
  ctx.after(SHOW, "show");
}
const plead: Game<PleadState> = {
  start(ctx, last, how) {
    const s: PleadState = { ...party(how, last), step: "choose", level: levelOf(how, last), order: rounds(ctx, ctx.players.length > 3 ? 1 : 2), turn: 0, two: [], claim: "", facts: [], part: 0, votes: {}, got: 0 };
    next(s, ctx, 0);
    return s;
  },
  act(s, a, ctx) {
    if (s.step === "end") return;
    const speaker = s.order[s.turn], on = a.by === "clock" || (a.by === "host" && a.type === "next");
    if (a.by === "gone") {
      Object.assign(s, dropTurns(s.order, s.turn, a.id));
      delete s.votes[a.id];
      if (a.id === speaker) return next(s, ctx, s.turn);
    }
    const mine = a.by === "player" && a.id === speaker;
    if (s.step === "choose") {
      if (mine && a.type === "claim" && s.two.includes(String(a.data))) speak(s, ctx, String(a.data));
      else if (on) speak(s, ctx, s.two[0]);
    } else if (s.step === "speak") {
      if ((a.by === "clock" && ++s.part > 3) || (a.by === "host" && a.type === "next") || (mine && a.type === "done" && s.part >= s.facts.length)) { s.step = "vote"; ctx.after(VOTE, "vote"); }
      else if (a.by === "clock") ctx.after(PART, "speak");
    } else if (s.step === "vote") {
      if (a.by === "player" && !mine && a.type === "vote" && [1, 2, 3, 4, 5].includes(a.data as number)) s.votes[a.id] = a.data as number;
      if (on || Object.keys(s.votes).length >= ctx.players.length - 1) count(s, ctx);
    } else if (on) next(s, ctx, s.turn + 1);
  },
  tv: (s, ctx) => ({ step: s.step, speaker: s.order[s.turn] ?? null, claim: s.claim, facts: s.facts.slice(0, s.part), part: s.part, voted: Object.keys(s.votes), votes: s.step === "show" ? Object.values(s.votes).sort() : [], got: s.step === "show" ? s.got : null, turn: s.turn + 1, turns: s.order.length, table: standing(s, ctx), pay: s.pay }),
  phone(s, id) {
    const mine = s.order[s.turn] === id;
    return { step: s.step, speaker: s.order[s.turn] ?? null, mine, two: mine && s.step === "choose" ? s.two : null, claim: s.claim, fact: s.step === "speak" ? s.facts.slice(0, s.part).at(-1) ?? null : null, ready: s.part >= s.facts.length, vote: s.votes[id] ?? null, got: s.step === "show" ? s.got : null, score: s.scores[id] ?? 0, pay: s.pay };
  },
};
export default plead;
