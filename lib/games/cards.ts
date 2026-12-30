// The rules Don't say it and Act it out share. One person has a card and a minute, the others shout what it is, and
// whoever has the card taps who got it: a point for both (with two players only for the one with the card, or
// they would always be level). In Don't say it the card also has words that can't be said, and one of the others holds it too, to
// buzz. On Tricky the second time round comes with a twist.
import { fresh, levelOf, type Ctx, type Game, type Level } from "./engine.ts";
import { dropTurns, give, party, rounds, settle, standing, type Party } from "./party.ts";

export interface Card { word: string; ban?: string[] }
interface Rules { deck: Record<Level | "adult", Card[]>; twists: string[]; watched: boolean }
const READY = 45_000, PLAY = 60_000, RECAP = 9_000, SKIPS = 3, HAND = 16;

export interface CardState extends Party {
  step: "ready" | "play" | "recap" | "end";
  level: Level;
  order: string[];
  turn: number;
  hand: Card[];
  twist: string | null;
  skips: number;
  done: { word: string; how: "got" | "skip" | "slip"; by?: string }[];
}

export function cardGame({ deck, twists, watched }: Rules): Game<CardState> {
  const holder = (s: CardState) => s.order[s.turn];
  /** The one who listens for words that can't be said. With two there is nobody to spare: the one with the card owns up. */
  const watcher = (s: CardState, ctx: Ctx) => (watched && ctx.players.length > 2 ? s.order.find((id, i) => i > s.turn && id !== holder(s)) ?? s.order.find((id) => id !== holder(s))! : null);
  function next(s: CardState, ctx: Ctx, turn: number): void {
    s.turn = turn;
    s.done = [];
    s.skips = SKIPS;
    if (turn >= s.order.length) { s.step = "end"; return settle(s, ctx); }
    s.step = "ready";
    s.twist = s.level === "hard" && turn >= s.order.length / 2 ? ctx.shuffle(twists.filter((t) => t !== s.twist))[0] : null;
    ctx.after(READY, "ready");
  }
  function play(s: CardState, ctx: Ctx): void {
    s.step = "play";
    s.hand = fresh(ctx, deck[s.adult ? "adult" : s.level], HAND, (c) => c.word);
    ctx.after(PLAY, "play");
  }
  function close(s: CardState, ctx: Ctx): void {
    s.step = "recap";
    // What was never seen goes back to the front of the queue.
    const unseen = s.hand.slice(s.done.length + 1).map((c) => c.word);
    ctx.use(ctx.used().filter((w) => !unseen.includes(w)));
    ctx.after(RECAP, "recap");
  }
  return {
    start(ctx, last, how) {
      const s: CardState = { ...party(how, last), step: "ready", level: levelOf(how, last), order: rounds(ctx, ctx.players.length > 6 ? 1 : 2), turn: 0, hand: [], twist: null, skips: SKIPS, done: [] };
      next(s, ctx, 0);
      return s;
    },
    act(s, a, ctx) {
      if (s.step === "end") return;
      if (a.by === "gone") {
        const was = holder(s);
        Object.assign(s, dropTurns(s.order, s.turn, a.id));
        if (a.id === was) next(s, ctx, s.turn);
        return;
      }
      const mine = a.by === "player" && a.id === holder(s), on = a.by === "clock" || (a.by === "host" && a.type === "next");
      if (s.step === "ready") { if (on || (mine && a.type === "go")) play(s, ctx); }
      else if (s.step === "recap") { if (on) next(s, ctx, s.turn + 1); }
      else if (on) close(s, ctx);
      else if (a.by === "player") {
        const card = s.hand[s.done.length], two = ctx.players.length === 2;
        // Every tap says which card it means: a second tap on the same one does nothing.
        const { n, who } = (a.data ?? {}) as { n?: unknown; who?: unknown };
        if (n !== s.done.length) return;
        if (mine && a.type === "got" && typeof who === "string" && who !== a.id && who !== watcher(s, ctx) && ctx.players.includes(who)) {
          s.done.push({ word: card.word, how: "got", by: who });
          give(s, a.id, 1);
          if (!two) give(s, who, 1);
        } else if (mine && a.type === "skip" && s.skips > 0) {
          s.skips--;
          s.done.push({ word: card.word, how: "skip" });
        } else if (watched && a.type === "slip" && (a.id === watcher(s, ctx) || (mine && two))) {
          s.done.push({ word: card.word, how: "slip" });
          if (!mine) give(s, a.id, 1);
        } else return;
        if (s.done.length >= s.hand.length) close(s, ctx);
      }
    },
    tv: (s, ctx) => ({ step: s.step, holder: holder(s) ?? null, watcher: s.step === "end" ? null : watcher(s, ctx), next: s.order[s.turn + 1] ?? null, twist: s.twist, done: s.done, turn: s.turn + 1, turns: s.order.length, table: standing(s, ctx), pay: s.pay }),
    phone(s, id, ctx) {
      const mine = id === holder(s), watch = s.step !== "end" && id === watcher(s, ctx);
      return {
        step: s.step, holder: holder(s) ?? null, mine, watch, twist: s.twist, n: s.done.length, got: s.done.filter((d) => d.how === "got").length, skips: s.skips, two: ctx.players.length === 2,
        card: s.step === "play" && (mine || watch) ? s.hand[s.done.length] : null,
        guessers: mine ? ctx.players.filter((x) => x !== id && x !== watcher(s, ctx)) : [], score: s.scores[id] ?? 0, pay: s.pay,
      };
    },
  };
}
