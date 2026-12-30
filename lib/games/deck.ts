// The rules Fill in the blank and Worst advice share. Everyone holds a hand of cards and puts one down for what the TV says; nobody
// knows whose is whose until they are judged, by one of them in turn or by the whole room. One point for each vote.
import { fresh, type Ctx, type Game } from "./engine.ts";
import { dropTurns, give, party, rounds, settle, standing, type Party } from "./party.ts";

export type Heat = "mild" | "spicy" | "wild";
export interface Cards { prompts: readonly string[]; cards: readonly string[] }
/** Cards in a text, one a line. */
export const lines = (t: string): string[] => t.trim().split("\n");

export const HAND = 7;
const PLAY = 75_000, VOTE = 60_000, SHOW = 14_000, LONG = 70;
interface Option { text: string; by: string }
export interface DeckState extends Party {
  step: "play" | "vote" | "show" | "end";
  heat: Heat;
  /** Whose turn it is to judge, round by round. Empty names when everyone votes. */
  order: string[];
  n: number;
  prompt: string;
  hands: Record<string, string[]>;
  played: Record<string, string>;
  options: Option[];
  votes: Record<string, number>;
  /** Who has had their one new hand. */
  swapped: string[];
}
const tidy = (t: unknown) => (typeof t === "string" ? [...t.normalize("NFKC").replace(/[\s\p{C}]+/gu, " ").trim()].slice(0, LONG).join("").trim() : "");

export function deckGame({ sets, judged, times, own }: { sets: Partial<Record<Heat, Cards>>; /** One of them judges, instead of a vote. */ judged?: boolean; /** Rounds. */ times: (players: number) => number; /** They may write one too. */ own?: boolean }): Game<DeckState> {
  const first = Object.keys(sets)[0] as Heat;
  const voters = (s: DeckState, ctx: Ctx) => (judged ? [s.order[s.n]] : [...ctx.players]);
  const makers = (s: DeckState, ctx: Ctx) => (judged ? ctx.players.filter((id) => id !== s.order[s.n]) : [...ctx.players]);

  /** Fills every hand up again. Nobody gets a card that is on the table or in a hand. */
  function deal(s: DeckState, ctx: Ctx): void {
    const out = new Set([...Object.values(s.hands).flat(), ...Object.values(s.played)]);
    const need = ctx.players.reduce((n, id) => n + HAND - (s.hands[id]?.length ?? 0), 0);
    const got = need ? fresh(ctx, sets[s.heat]!.cards.filter((c) => !out.has(c)), need, (c) => c) : [];
    for (const id of ctx.players) { const hand = (s.hands[id] ??= []); hand.push(...got.splice(0, HAND - hand.length)); }
  }
  function ask(s: DeckState, ctx: Ctx, n: number): void {
    s.n = n;
    s.played = {};
    s.options = [];
    s.votes = {};
    if (n >= s.order.length) { s.step = "end"; return settle(s, ctx); }
    s.step = "play";
    [s.prompt] = fresh(ctx, sets[s.heat]!.prompts, 1, (p) => p);
    deal(s, ctx);
    ctx.after(PLAY, "play");
  }
  function put(s: DeckState, id: string, card: string): void {
    s.hands[id] = s.hands[id].filter((c) => c !== card);
    s.played[id] = card;
  }
  function vote(s: DeckState, ctx: Ctx): void {
    // Whoever dozed off plays whatever is on top: often the best one.
    for (const id of makers(s, ctx)) if (!s.played[id]) put(s, id, ctx.shuffle(s.hands[id])[0]);
    s.options = ctx.shuffle(Object.entries(s.played)).map(([by, text]) => ({ by, text }));
    s.step = "vote";
    ctx.after(VOTE, "vote");
  }
  function show(s: DeckState, ctx: Ctx): void {
    s.step = "show";
    for (const i of Object.values(s.votes)) give(s, s.options[i].by, 1);
    ctx.after(SHOW, "show");
  }
  const count = (s: DeckState, i: number) => Object.values(s.votes).filter((v) => v === i).length;

  return {
    start(ctx, last, how) {
      const base = party(how, last), asked = (how as { heat?: unknown } | undefined)?.heat;
      // Wild is 18+: it takes the room's word for that, not the choice alone.
      const heat = base.adult ? "wild" : ([asked, last?.heat] as Heat[]).find((h) => h !== "wild" && typeof h === "string" && Object.hasOwn(sets, h)) ?? first;
      const n = times(ctx.players.length);
      const s: DeckState = { ...base, step: "play", heat, order: judged ? rounds(ctx, Math.ceil(n / ctx.players.length)) : Array(n).fill(""), n: 0, prompt: "", hands: {}, played: {}, options: [], votes: {}, swapped: [] };
      ask(s, ctx, 0);
      return s;
    },
    act(s, a, ctx) {
      if (s.step === "end") return;
      if (a.by === "gone") {
        const judge = judged && s.order[s.n] === a.id;
        if (judged) { const left = dropTurns(s.order, s.n, a.id); s.order = left.order; s.n = left.turn; }
        delete s.hands[a.id];
        delete s.votes[a.id];
        if (s.step === "play") delete s.played[a.id];
        if (judge) {
          // Nobody is left to judge it: everyone gets their card back, and the turn is already on the next.
          if (s.step !== "show") for (const [id, card] of Object.entries(s.played)) s.hands[id]?.push(card);
          return ask(s, ctx, s.n);
        }
      }
      const on = a.by === "clock" || (a.by === "host" && a.type === "next"), who = a.by === "player" ? a.id : "";
      if (s.step === "play") {
        if (who && s.hands[who] && !s.played[who] && makers(s, ctx).includes(who)) {
          const [type, data] = a.by === "player" ? [a.type, a.data] : [];
          if (type === "play" && typeof data === "string" && s.hands[who].includes(data)) put(s, who, data);
          else if (type === "own" && own && /[\p{L}\p{N}]/u.test(tidy(data))) s.played[who] = tidy(data);
          else if (type === "swap" && !s.swapped.includes(who)) { s.swapped.push(who); s.hands[who] = []; deal(s, ctx); }
        }
        if (on || makers(s, ctx).every((id) => s.played[id])) vote(s, ctx);
      } else if (s.step === "vote") {
        if (a.by === "player" && a.type === "vote" && voters(s, ctx).includes(who) && Number.isInteger(a.data) && s.options[a.data as number] && s.options[a.data as number].by !== who) s.votes[who] = a.data as number;
        if (on || voters(s, ctx).every((id) => s.votes[id] !== undefined)) show(s, ctx);
      } else if (on) ask(s, ctx, s.n + 1);
    },
    tv(s, ctx) {
      const open = s.step === "show", most = Math.max(1, ...s.options.map((_, i) => count(s, i)));
      return { step: s.step, heat: s.heat, n: s.n + 1, of: s.order.length, prompt: s.prompt, judge: s.order[s.n] || null, makers: s.step === "play" ? makers(s, ctx) : [], played: Object.keys(s.played), voted: Object.keys(s.votes),
        options: s.options.map((o, i) => (open ? { text: o.text, by: o.by, n: count(s, i), won: count(s, i) === most } : { text: o.text })), table: standing(s, ctx), pay: s.pay };
    },
    phone(s, id, ctx) {
      const votes = s.step === "vote" && voters(s, ctx).includes(id), at = s.options.findIndex((o) => o.by === id);
      return { step: s.step, prompt: s.prompt, judge: s.order[s.n] || null, hand: s.step === "play" ? s.hands[id] ?? [] : [], played: s.played[id] ?? null, swap: !s.swapped.includes(id), own: !!own,
        options: votes ? s.options.map((o) => ({ text: o.text, mine: o.by === id })) : null, vote: s.votes[id] ?? null, got: s.step === "show" && at >= 0 ? count(s, at) : 0, score: s.scores[id] ?? 0, pay: s.pay };
    },
  };
}
