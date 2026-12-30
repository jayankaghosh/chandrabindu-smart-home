// Draw and guess: one draws a word on their phone, the TV shows the lines as they come, the others type what they think it is.
import { DRAW_WORDS, HARD_DRAW_WORDS } from "./drawWords.ts";
import { fresh, levelOf, type Ctx, type Game, type Level } from "./engine.ts";
import { cleanText, judge } from "./words.ts";

const PICK = 15_000, DRAW = 80_000, SHOWN = 12_000;
const POINTS = [5, 4, 3], REST = 2, FOR_DRAWER = 2, FOR_HARD = 2;
/** The drawing is this many across and down, whatever the screen. */
export const WIDE = 1000, HIGH = 900;
const COLOURS = 6, MOST_PIECES = 4_000, MOST_NUMBERS = 60_000;

/** One piece of a line: which line, colour, thick brush or not, then x, y, x, y… A long line comes in pieces that share an end. */
export type Piece = number[];
export interface DrawState {
  queue: string[];
  turns: number;
  turn: number;
  drawer: string | null;
  step: "pick" | "draw" | "shown" | "end";
  words: string[][];
  word: string[] | null;
  level: Level;
  /** What each point is worth on top, for a hard word. */
  extra: number;
  lines: Piece[];
  /** Undo and Clear start the list again under a new name. */
  rev: number;
  numbers: number;
  guesses: { id: string; text: string | null; at: number }[];
  close: Record<string, { text: string; close: boolean }>;
  got: string[];
  gained: Record<string, number>;
  scores: Record<string, number>;
  began: number;
  left: boolean;
}

function nextTurn(s: DrawState, ctx: Ctx): void {
  const drawer = s.queue.shift();
  if (!drawer || ctx.players.length < 2) { s.step = "end"; ctx.finish(); return; }
  Object.assign(s, {
    drawer, turn: s.turn + 1, step: "pick", word: null, lines: [], rev: 0, numbers: 0, guesses: [], close: {}, got: [], gained: {}, left: false,
    // One easy way out, and two that are worth more.
    words: s.level === "hard" ? [...fresh(ctx, DRAW_WORDS, 1, (w) => w[0]), ...fresh(ctx, HARD_DRAW_WORDS, 2, (w) => w[0])] : fresh(ctx, DRAW_WORDS, 3, (w) => w[0]),
  });
  ctx.after(PICK, "pick");
}

function choose(s: DrawState, i: number, ctx: Ctx): void {
  s.word = s.words[i] ?? s.words[0];
  s.extra = HARD_DRAW_WORDS.includes(s.word) ? FOR_HARD : 0;
  s.step = "draw";
  s.began = ctx.now();
  ctx.after(DRAW, "time");
}

function show(s: DrawState, ctx: Ctx, left = false): void {
  s.step = "shown";
  s.left = left;
  s.lines = left ? [] : s.lines;
  if (left) s.rev++;
  ctx.after(left ? 4_000 : SHOWN, "on");
}

const guessers = (s: DrawState, ctx: Ctx) => ctx.players.filter((id) => id !== s.drawer);
const whole = (v: unknown, most: number) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most;
const isPiece = (p: unknown): p is Piece =>
  Array.isArray(p) && p.length >= 5 && p.length % 2 === 1 && p.length < 1200 && whole(p[0], 100_000) && whole(p[1], COLOURS - 1) && whole(p[2], 1) && p.slice(3).every((v, i) => whole(v, i % 2 ? HIGH : WIDE));

const draw: Game<DrawState> = {
  start(ctx, last, how) {
    // A small table goes round twice.
    const order = ctx.shuffle(ctx.players), queue = order.length <= 4 ? [...order, ...order] : order;
    const s = { queue, turns: queue.length, turn: 0, scores: Object.fromEntries(ctx.players.map((id) => [id, 0])), level: levelOf(how, last), extra: 0, began: 0 } as unknown as DrawState;
    nextTurn(s, ctx);
    return s;
  },

  act(s, a, ctx) {
    if (s.step === "end") return;
    if (a.by === "back") { s.began += a.ms; return; }
    if (a.by === "gone") {
      s.queue = s.queue.filter((x) => x !== a.id);
      delete s.scores[a.id];
      s.guesses = s.guesses.filter((g) => g.id !== a.id);
      s.got = s.got.filter((x) => x !== a.id);
      if (ctx.players.length < 2) { s.step = "end"; return ctx.finish(); }
      if (a.id === s.drawer && s.step !== "shown") show(s, ctx, true);
      else if (s.step === "draw" && guessers(s, ctx).every((id) => s.got.includes(id))) show(s, ctx);
      return;
    }
    if (a.by === "clock" || (a.by === "host" && a.type === "next")) {
      if (s.step === "pick") choose(s, 0, ctx);
      else if (s.step === "draw") { if (a.by === "clock" || a.type === "next") show(s, ctx); }
      else nextTurn(s, ctx);
      return;
    }
    if (a.by !== "player") return;
    if (a.id === s.drawer) {
      if (a.type === "word" && s.step === "pick") return choose(s, Number(a.data), ctx);
      if (s.step !== "draw") return;
      if (a.type === "draw" && Array.isArray(a.data)) {
        for (const p of a.data.slice(0, 20)) {
          if (!isPiece(p) || s.lines.length >= MOST_PIECES || s.numbers + p.length > MOST_NUMBERS) continue;
          s.lines.push(p);
          s.numbers += p.length;
        }
      } else if ((a.type === "undo" || a.type === "clear") && s.lines.length) {
        const last = s.lines.at(-1)![0];
        s.lines = a.type === "clear" ? [] : s.lines.filter((p) => p[0] !== last);
        s.rev++;
      }
      return;
    }
    if (a.type !== "guess" || s.step !== "draw" || s.got.includes(a.id) || !(a.id in s.scores)) return;
    const text = cleanText(a.data, 40);
    if (!text) return;
    const how = judge(text, s.word!);
    if (how !== "yes") {
      s.close[a.id] = { text, close: how === "close" };
      // A near miss would give it away.
      s.guesses.push({ id: a.id, text: how === "close" ? "So close!" : text, at: ctx.now() - s.began });
      s.guesses = s.guesses.slice(-8);
      return;
    }
    const points = (POINTS[s.got.length] ?? REST) + s.extra, drawer = FOR_DRAWER + s.extra;
    s.got.push(a.id);
    s.gained[a.id] = points;
    s.scores[a.id] += points;
    s.gained[s.drawer!] = (s.gained[s.drawer!] ?? 0) + drawer;
    s.scores[s.drawer!] = (s.scores[s.drawer!] ?? 0) + drawer;
    s.guesses.push({ id: a.id, text: null, at: ctx.now() - s.began });
    s.guesses = s.guesses.slice(-8);
    if (s.got.length === 1) ctx.blink();
    if (guessers(s, ctx).every((id) => s.got.includes(id))) show(s, ctx);
  },

  tv: (s) => ({
    step: s.step, turn: s.turn, turns: s.turns, drawer: s.drawer, extra: s.step === "draw" ? s.extra : 0, blanks: s.word && s.step === "draw" ? s.word[0].replace(/[^ -]/g, "_") : null,
    word: s.step === "shown" && !s.left ? s.word![0] : null, left: s.left, guesses: s.guesses.slice(-4), got: s.got, gained: s.gained, scores: s.scores, next: s.queue[0] ?? null,
  }),

  phone(s, id) {
    const mine = s.drawer === id;
    return {
      step: s.step, turn: s.turn, drawer: s.drawer, drawing: mine, words: mine && s.step === "pick" ? s.words.map((w) => w[0]) : null, extras: mine && s.step === "pick" ? s.words.map((w) => (HARD_DRAW_WORDS.includes(w) ? FOR_HARD : 0)) : null,
      word: s.word && (mine || s.step === "shown") && !s.left ? s.word[0] : null, got: s.got.includes(id), first: s.got[0] === id, gained: s.gained[id] ?? 0,
      last: s.close[id] ?? null, score: s.scores[id] ?? 0, next: s.queue[0] === id, place: 1 + Object.values(s.scores).filter((n) => n > (s.scores[id] ?? 0)).length,
    };
  },

  feed: (s, player) => (player === null || (player === s.drawer && s.step === "draw") ? { id: `${s.turn}.${s.rev}`, items: s.lines } : null),
};
export default draw;
