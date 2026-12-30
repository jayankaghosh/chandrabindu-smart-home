// Alibi: you are accused of something silly and have to explain where you were. Your phone gives you odd words to slip into the
// story: tap each as you say it. The others buzz when they think they heard one. Two questions from the detective on the way.
import { fresh, levelOf, type Ctx, type Game, type Level } from "./engine.ts";
import { dropTurns, give, party, rounds, settle, standing, type Party } from "./party.ts";
import { ADULT, CRIMES, QUESTIONS, WORDS } from "./alibiCards.ts";

const READY = 60_000, PART = 28_000, PARTS = 3, SHOW = 14_000, BUZZES = 3;
/** A buzz counts from just before the tap (people are slow to tap their own word) to a few seconds after it. */
const BEFORE = 3_000, AFTER = 6_000;
export interface AlibiState extends Party {
  step: "ready" | "tell" | "show" | "end"; level: Level; order: string[]; turn: number; crime: string; words: { word: string; at: number | null; by: string[] }[];
  part: number; questions: string[]; buzzes: Record<string, number[]>;
}
function next(s: AlibiState, ctx: Ctx, turn: number): void {
  s.turn = turn;
  if (turn >= s.order.length) { s.step = "end"; return settle(s, ctx); }
  // One list of what was used for all three kinds, so each leaves the others' alone.
  s.step = "ready";
  s.crime = fresh(ctx, s.adult ? ADULT.crimes : CRIMES, 1, (x) => x)[0];
  s.words = fresh(ctx, s.adult ? ADULT.words : WORDS, s.level === "hard" ? 4 : 3, (x) => x).map((word) => ({ word, at: null, by: [] }));
  s.questions = fresh(ctx, s.adult ? ADULT.questions : QUESTIONS, PARTS - 1, (x) => x);
  s.part = 0;
  s.buzzes = {};
  ctx.after(READY, "ready");
}
function show(s: AlibiState, ctx: Ctx): void {
  s.step = "show";
  const teller = s.order[s.turn];
  for (const w of s.words) {
    if (w.at === null) continue;
    w.by = Object.keys(s.buzzes).filter((id) => s.buzzes[id].some((t) => t >= w.at! - BEFORE && t <= w.at! + AFTER));
    if (!w.by.length) give(s, teller, 2);
    for (const id of w.by) give(s, id, 1);
  }
  ctx.after(SHOW, "show");
}
const alibi: Game<AlibiState> = {
  start(ctx, last, how) {
    const s: AlibiState = { ...party(how, last), step: "ready", level: levelOf(how, last), order: rounds(ctx, ctx.players.length > 3 ? 1 : 2), turn: 0, crime: "", words: [], part: 0, questions: [], buzzes: {} };
    next(s, ctx, 0);
    return s;
  },
  act(s, a, ctx) {
    if (s.step === "end") return;
    const teller = s.order[s.turn], on = a.by === "clock" || (a.by === "host" && a.type === "next");
    if (a.by === "gone") {
      Object.assign(s, dropTurns(s.order, s.turn, a.id));
      delete s.buzzes[a.id];
      for (const w of s.words) w.by = w.by.filter((x) => x !== a.id);
      if (a.id === teller) next(s, ctx, s.turn);
      return;
    }
    if (s.step === "ready") {
      if (on || (a.by === "player" && a.id === teller && a.type === "go")) { s.step = "tell"; ctx.after(PART, "tell"); }
    } else if (s.step === "show") { if (on) next(s, ctx, s.turn + 1); }
    else if (a.by === "back") {
      for (const w of s.words) if (w.at !== null) w.at += a.ms;
      for (const l of Object.values(s.buzzes)) l.forEach((t, i) => { l[i] = t + a.ms; });
    } else if (on) {
      if (++s.part >= PARTS) show(s, ctx); else ctx.after(PART, "tell");
    } else if (a.by === "player") {
      if (a.id === teller) {
        const w = a.type === "said" ? s.words.find((x) => x.word === a.data) : undefined;
        if (w) w.at ??= ctx.now();
        if (a.type === "done" && s.words.every((x) => x.at !== null) && s.part === PARTS - 1) show(s, ctx);
      } else if (a.type === "buzz") {
        const mine = (s.buzzes[a.id] ??= []);
        if (mine.length < BUZZES && ctx.now() - (mine.at(-1) ?? 0) > 1_500) mine.push(ctx.now());
      }
    }
  },
  // The TV never says that a word was tapped: it would give it away.
  tv: (s, ctx) => ({ step: s.step, teller: s.order[s.turn] ?? null, crime: s.crime, how: s.words.length, question: s.step === "tell" && s.part ? s.questions[s.part - 1] : null, buzzes: Object.fromEntries(Object.entries(s.buzzes).map(([id, l]) => [id, l.length])), most: BUZZES, words: s.step === "show" ? s.words : null, turn: s.turn + 1, turns: s.order.length, table: standing(s, ctx), pay: s.pay }),
  phone(s, id) {
    const mine = s.order[s.turn] === id;
    return { step: s.step, teller: s.order[s.turn] ?? null, mine, crime: s.crime, words: mine || s.step === "show" ? s.words.map((w) => ({ word: w.word, said: w.at !== null, by: s.step === "show" ? w.by : [] })) : null, question: s.step === "tell" && s.part ? s.questions[s.part - 1] : null, left: BUZZES - (s.buzzes[id]?.length ?? 0), last: s.part === PARTS - 1, score: s.scores[id] ?? 0, pay: s.pay };
  },
};
export default alibi;
