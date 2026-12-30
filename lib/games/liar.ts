// Find the liar: everyone gets the same secret word except one. Two rounds of spoken clues, an argument, a vote. A caught
// liar gets one guess at the word.
import type { Ctx, Game } from "./engine.ts";
import { WORDS } from "./liarWords.ts";

const PEEK = 40_000, CLUE = 25_000, ARGUE = 120_000, VOTE = 45_000, GUESS = 30_000;
const ROUNDS = 2;
const CHOICES = 6;

export interface LiarState {
  step: "peek" | "clue" | "argue" | "vote" | "guess" | "end";
  about: string;
  word: string;
  liar: string;
  order: string[];
  turn: number;
  seen: string[];
  votes: Record<string, string>;
  choices: string[];
  guess: string | null;
  /** caught: found, and guessed wrong. guessed: found, but named the word. away: nobody was sure enough. ran: left the game. short: too few left. */
  how: "caught" | "guessed" | "away" | "ran" | "short" | null;
  got: Record<string, number>;
  scores: Record<string, number>;
  used: string[];
}

function pickWord(ctx: Ctx, used: string[]): { about: string; word: string; used: string[] } {
  let left = Object.entries(WORDS).flatMap(([about, list]) => list.map((word) => ({ about, word }))).filter((w) => !used.includes(w.word));
  if (!left.length) { left = Object.entries(WORDS).flatMap(([about, list]) => list.map((word) => ({ about, word }))); used = []; }
  const w = left[Math.floor(ctx.random() * left.length)];
  return { ...w, used: [...used, w.word] };
}

function speak(s: LiarState, ctx: Ctx, turn: number): void {
  s.turn = turn;
  if (turn >= s.order.length * ROUNDS) {
    s.step = "argue";
    ctx.after(ARGUE, "argue");
  } else {
    s.step = "clue";
    ctx.after(CLUE, "clue");
  }
}

function vote(s: LiarState, ctx: Ctx): void {
  s.step = "vote";
  ctx.after(VOTE, "vote");
}

function count(s: LiarState, ctx: Ctx): void {
  const n: Record<string, number> = {};
  for (const id of Object.values(s.votes)) n[id] = (n[id] ?? 0) + 1;
  const most = Math.max(0, ...Object.values(n));
  const top = Object.keys(n).filter((id) => n[id] === most);
  if (top.length !== 1 || top[0] !== s.liar) return end(s, ctx, "away");
  s.step = "guess";
  s.choices = ctx.shuffle([s.word, ...ctx.shuffle(WORDS[s.about].filter((w) => w !== s.word)).slice(0, CHOICES - 1)]);
  ctx.after(GUESS, "guess");
}

function end(s: LiarState, ctx: Ctx, how: NonNullable<LiarState["how"]>): void {
  s.step = "end";
  s.how = how;
  if (how === "away" || how === "guessed") s.got = { [s.liar]: 3 };
  else if (how === "caught") s.got = Object.fromEntries(Object.entries(s.votes).filter(([, v]) => v === s.liar).map(([id]) => [id, 2]));
  for (const [id, p] of Object.entries(s.got)) s.scores[id] = (s.scores[id] ?? 0) + p;
  ctx.blink();
  ctx.finish();
}

const liar: Game<LiarState> = {
  start(ctx, last) {
    const { about, word, used } = pickWord(ctx, last?.used ?? []);
    ctx.after(PEEK, "peek");
    return {
      step: "peek", about, word, used,
      liar: ctx.players[Math.floor(ctx.random() * ctx.players.length)],
      order: ctx.shuffle(ctx.players), turn: 0, seen: [], votes: {}, choices: [], guess: null, how: null, got: {}, scores: { ...last?.scores },
    };
  },

  act(s, a, ctx) {
    if (s.step === "end") return;
    if (a.by === "gone") {
      const at = s.order.indexOf(a.id), before = s.order.length;
      s.order = s.order.filter((x) => x !== a.id);
      s.seen = s.seen.filter((x) => x !== a.id);
      delete s.votes[a.id];
      for (const [who, whom] of Object.entries(s.votes)) if (whom === a.id) delete s.votes[who];
      if (a.id === s.liar) return end(s, ctx, "ran");
      if (s.order.length < 3) return end(s, ctx, "short");
      if (s.step === "clue") {
        // The same place in the same round, for whoever sits there now.
        const round = Math.floor(s.turn / before), seat = s.turn % before;
        const turn = round * s.order.length + seat - (at < seat ? 1 : 0);
        if (at === seat) speak(s, ctx, turn);
        else s.turn = turn;
      }
    }
    if (a.by === "player" && !s.order.includes(a.id)) return;

    if (s.step === "peek") {
      if (a.by === "player" && a.type === "seen" && !s.seen.includes(a.id)) s.seen.push(a.id);
      if (a.by === "clock" || s.seen.length === s.order.length) speak(s, ctx, 0);
    } else if (s.step === "clue") {
      if (a.by === "clock" || (a.by === "host" && a.type === "next") || (a.by === "player" && a.type === "done" && a.id === s.order[s.turn % s.order.length])) speak(s, ctx, s.turn + 1);
      else if (a.by === "host" && a.type === "vote") vote(s, ctx);
    } else if (s.step === "argue") {
      if (a.by === "clock" || (a.by === "host" && (a.type === "vote" || a.type === "next"))) vote(s, ctx);
    } else if (s.step === "vote") {
      if (a.by === "player" && a.type === "vote" && typeof a.data === "string" && a.data !== a.id && s.order.includes(a.data)) s.votes[a.id] = a.data;
      if (a.by === "clock" || Object.keys(s.votes).length === s.order.length) count(s, ctx);
    } else if (s.step === "guess") {
      if (a.by === "player" && a.id === s.liar && a.type === "guess" && s.choices.includes(String(a.data))) {
        s.guess = String(a.data);
        end(s, ctx, s.guess === s.word ? "guessed" : "caught");
      } else if (a.by === "clock") end(s, ctx, "caught");
    }
  },

  tv(s) {
    const speaking = s.step === "clue";
    return {
      step: s.step, about: s.about, order: s.order, seen: s.seen,
      speaker: speaking ? s.order[s.turn % s.order.length] : null,
      next: speaking && s.turn + 1 < s.order.length * ROUNDS ? s.order[(s.turn + 1) % s.order.length] : null,
      round: Math.floor(s.turn / s.order.length) + 1, rounds: ROUNDS,
      voted: Object.keys(s.votes),
      // Who it was is out as soon as the votes are counted; the word only at the very end.
      caught: s.step === "guess" || s.step === "end" ? s.liar : null,
      ...(s.step === "end" ? { how: s.how, word: s.word, guess: s.guess, got: s.got, scores: s.scores } : {}),
    };
  },

  phone(s, id) {
    const mine = id === s.liar;
    return {
      step: s.step, about: s.about, word: mine && s.step !== "end" ? null : s.word,
      seen: s.seen.includes(id), speaking: s.step === "clue" && s.order[s.turn % s.order.length] === id,
      others: s.order.filter((x) => x !== id), vote: s.votes[id] ?? null,
      choices: mine && s.step === "guess" ? s.choices : null,
      ...(s.step === "end" ? { how: s.how, got: s.got[id] ?? 0 } : {}),
    };
  },
};
export default liar;
