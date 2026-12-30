// Photo hunt: a prompt, a run through the house, one photo each, and a vote. The photos are the room's (room.ts): this
// holds only their names, and lets go of them as soon as the wall comes down.
import { fresh, levelOf, type Ctx, type Game, type Level } from "./engine.ts";
import { PROMPTS, TWISTS } from "./photoPrompts.ts";
import { cleanText } from "./words.ts";

const ROUNDS = 5, HUNT = 90_000, VOTE = 45_000, RESULT = 20_000;

interface Shot { id: string; photo: string; words: string }
export interface PhotoState {
  round: number;
  step: "hunt" | "vote" | "result" | "end";
  prompt: string;
  wall: string;
  level: Level;
  /** How the photo has to be taken, and the ones for the rounds to come. */
  twist: string | null;
  twists: string[];
  shots: Shot[];
  votes: Record<string, string>;
  scores: Record<string, number>;
  /** The winner of every round so far, kept for the last page. */
  best: Shot[];
}

const hearts = (s: PhotoState, id: string) => Object.values(s.votes).filter((v) => v === id).length;

function round(s: PhotoState, ctx: Ctx): void {
  for (const x of s.shots) if (!s.best.includes(x)) ctx.drop(x.photo);
  const [[prompt, wall]] = fresh(ctx, PROMPTS, 1, (p) => p[0]);
  Object.assign(s, { round: s.round + 1, step: "hunt", prompt, wall, twist: s.twists.pop() ?? null, shots: [], votes: {} });
  ctx.after(HUNT, "time");
}

function toVote(s: PhotoState, ctx: Ctx): void {
  // One photo has nobody to beat.
  if (s.shots.length < 2) {
    if (s.shots[0]) s.scores[s.shots[0].id]++;
    return result(s, ctx);
  }
  s.shots = ctx.shuffle(s.shots);
  s.step = "vote";
  ctx.after(VOTE, "count");
}

function result(s: PhotoState, ctx: Ctx): void {
  s.step = "result";
  for (const id of Object.values(s.votes)) if (id in s.scores) s.scores[id]++;
  const top = Math.max(0, ...s.shots.map((x) => hearts(s, x.id))), won = s.shots.find((x) => hearts(s, x.id) === top);
  if (won) { s.best.push(won); ctx.blink(); }
  ctx.after(RESULT, "on");
}

function next(s: PhotoState, ctx: Ctx): void {
  if (s.step === "hunt") return toVote(s, ctx);
  if (s.step === "vote") return result(s, ctx);
  if (s.round < ROUNDS) return round(s, ctx);
  for (const x of s.shots) if (!s.best.includes(x)) ctx.drop(x.photo);
  s.shots = [];
  s.step = "end";
  ctx.finish();
}
const allIn = (s: PhotoState, ctx: Ctx) => ctx.players.every((id) => s.shots.some((x) => x.id === id));
const allVoted = (s: PhotoState, ctx: Ctx) => ctx.players.every((id) => id in s.votes);

const photo: Game<PhotoState> = {
  start(ctx, last, how) {
    const level = levelOf(how, last);
    const s = { round: 0, level, twists: level === "hard" ? ctx.shuffle(TWISTS).slice(0, ROUNDS) : [], shots: [], best: [], votes: {}, scores: Object.fromEntries(ctx.players.map((id) => [id, 0])) } as unknown as PhotoState;
    round(s, ctx);
    return s;
  },

  act(s, a, ctx) {
    const sent = a.by === "player" ? (a.data as { photo?: string } | null | undefined)?.photo : undefined;
    if (a.by === "player" && a.type === "snap" && sent && s.step === "hunt") {
      const old = s.shots.find((x) => x.id === a.id);
      if (old) ctx.drop(old.photo);
      s.shots = [...s.shots.filter((x) => x !== old), { id: a.id, photo: sent, words: cleanText((a.data as { words?: unknown }).words, 28) }];
      if (allIn(s, ctx)) toVote(s, ctx);
      return;
    }
    // Too late, or not asked for: the room must not keep it.
    if (sent) ctx.drop(sent);
    if (s.step === "end") return;
    if (a.by === "clock" || (a.by === "host" && a.type === "next")) return next(s, ctx);
    if (a.by === "gone") {
      const theirs = s.shots.find((x) => x.id === a.id);
      delete s.votes[a.id];
      delete s.scores[a.id];
      if (s.step !== "result") {
        if (theirs) ctx.drop(theirs.photo);
        s.shots = s.shots.filter((x) => x !== theirs);
        for (const [v, to] of Object.entries(s.votes)) if (to === a.id) delete s.votes[v];
      }
      if (ctx.players.length < 2) { s.step = "end"; return ctx.finish(); }
      if (s.step === "hunt" && allIn(s, ctx)) toVote(s, ctx);
      else if (s.step === "vote" && (s.shots.length < 2 || allVoted(s, ctx))) result(s, ctx);
      return;
    }
    if (a.by === "player" && a.type === "vote" && s.step === "vote" && a.data !== a.id && s.shots.some((x) => x.id === a.data)) {
      s.votes[a.id] = String(a.data);
      if (allVoted(s, ctx)) result(s, ctx);
    }
  },

  tv: (s, ctx) => ({
    step: s.step, round: s.round, rounds: ROUNDS, prompt: s.prompt, twist: s.twist, wall: s.wall, sent: s.shots.map((x) => x.id), voted: Object.keys(s.votes).length, players: ctx.players,
    // Each photo is seen by everyone at the same moment.
    shots: s.step === "hunt" ? [] : s.shots.map((x) => ({ ...x, hearts: hearts(s, x.id) })), best: s.step === "end" ? s.best : [], scores: s.scores,
  }),

  phone(s, id) {
    const mine = s.shots.find((x) => x.id === id);
    return {
      step: s.step, round: s.round, rounds: ROUNDS, prompt: s.prompt, twist: s.twist, wall: s.wall, mine: mine ?? null, hearts: hearts(s, id), vote: s.votes[id] ?? null,
      shots: s.step === "vote" ? s.shots.filter((x) => x.id !== id) : [], score: s.scores[id] ?? 0, place: 1 + Object.values(s.scores).filter((n) => n > (s.scores[id] ?? 0)).length,
    };
  },
};
export default photo;
