// Uno, by the standard rules: no stacking, a drawn card may be played at once, and a wild draw four only when nothing of the
// colour is held (checked here, so there is nothing to challenge). The hub deals, and nobody is sent anyone else's cards.
import type { Ctx, Game } from "./engine.ts";

const TURN = 30_000, HAND = 7;
/** A penalty is dealt a card at a time, so everyone sees and hears it: the wait before the first card, between two, and after the last. */
const FIRST = 1_100, EACH = 700, REST = 1_000;
export const COLOURS = ["r", "y", "g", "b"];
/** A card is its colour and then 0 to 9, s(kip), r(everse) or d(raw two): "g7", "rs". "w" is a wild, "wf" a wild draw four. */
export const DECK = [...COLOURS.flatMap((c) => [`${c}0`, ...[..."123456789srd"].flatMap((v) => [c + v, c + v])]), ..."wwww", ...Array(4).fill("wf")] as string[];

export interface Last {
  by: string;
  what: "deal" | "play" | "draw" | "keep" | "slept" | "catch";
  card?: string;
  colour?: string;
  /** Who lost their turn to it, or was caught. */
  hit?: string;
  /** How many cards were drawn. Which ones is nobody's business. */
  took?: number;
}
export interface UnoState {
  order: string[];
  dealer: string;
  dir: 1 | -1;
  turn: string;
  /** "colour": the round opened with a wild, so the first player names its colour. "drawn": they may play the card they just drew. */
  step: "colour" | "play" | "drawn" | "take" | "end";
  /** "take": who still has cards coming, one after another, and the step to go back to. `turn` is already whoever plays next. */
  owed: { id: string; left: number; of: number }[];
  back: "colour" | "play" | "drawn";
  /** The last card anyone drew. Only `id` may know which; `n` counts them all. */
  drew: { id: string; n: number; card: string } | null;
  drawn: string | null;
  /** Goes up with every turn, so a late second tap can't play in the next one. */
  turns: number;
  hands: Record<string, string[]>;
  /** The top of each is its last. */
  pile: string[];
  heap: string[];
  colour: string | null;
  said: string[];
  /** Down to one card and hasn't said so: can be caught until the next player acts. */
  open: string | null;
  last: Last | null;
  /** What happened before that. */
  before: Last | null;
  winner: string | null;
  /** Rounds won in this room. */
  wins: Record<string, number>;
}

const next = (s: UnoState, from: string, by = 1) => {
  const n = s.order.length;
  return s.order[(s.order.indexOf(from) + s.dir * by + n * 2) % n];
};

export function fits(s: UnoState, hand: string[], card: string): boolean {
  const top = s.heap.at(-1)!;
  if (card === "w") return true;
  if (card === "wf") return !hand.some((c) => c[0] === s.colour);
  return card[0] === s.colour || (top[0] !== "w" && card[1] === top[1]);
}

/** What `id` may play right now. */
function can(s: UnoState, id: string): string[] {
  if (s.turn !== id || (s.step !== "play" && s.step !== "drawn")) return [];
  return s.step === "drawn" ? [s.drawn!] : [...new Set(s.hands[id])].filter((c) => fits(s, s.hands[id], c));
}

function take(s: UnoState, id: string, n: number, ctx: Ctx): number {
  let got = 0;
  for (; got < n; got++) {
    if (!s.pile.length) s.pile = ctx.shuffle(s.heap.splice(0, s.heap.length - 1));
    if (!s.pile.length) break;
    const card = s.pile.pop()!;
    s.hands[id].push(card);
    s.drew = { id, n: (s.drew?.n ?? 0) + 1, card };
  }
  if (got) s.said = s.said.filter((x) => x !== id);
  return got;
}

/** `n` cards are coming to `id`, or as many as there are. */
function owe(s: UnoState, id: string, n: number, ctx: Ctx): number {
  const of = Math.min(n, s.pile.length + s.heap.length - 1 - s.owed.reduce((sum, o) => sum + o.left, 0));
  if (of <= 0) return 0;
  s.owed.push({ id, left: of, of });
  if (s.step !== "take") { s.back = s.step as UnoState["back"]; s.step = "take"; ctx.after(FIRST, "card"); }
  return of;
}

function deal(s: UnoState, ctx: Ctx): void {
  const o = s.owed[0];
  if (o?.left) { take(s, o.id, 1, ctx); o.left--; return ctx.after(o.left ? EACH : REST, "card"); }
  s.owed.shift();
  if (s.owed.length) return ctx.after(FIRST, "card");
  s.step = s.back;
  ctx.after(TURN, "turn");
}

function begin(s: UnoState, id: string, ctx: Ctx): void {
  s.turn = id;
  s.drawn = null;
  s.turns++;
  if (s.owed.length) { s.back = "play"; return; }
  s.step = "play";
  ctx.after(TURN, "turn");
}

function say(s: UnoState, last: Last): void {
  s.before = s.last;
  s.last = last;
}

/** The card on top does what it says: to the next player, or at the deal to the first. */
function effect(s: UnoState, card: string, from: string, ctx: Ctx): { hit?: string; took?: number; to: string } {
  const v = card[1];
  if (v === "r") s.dir = s.dir === 1 ? -1 : 1;
  if (!(v === "s" || v === "d" || v === "f" || (v === "r" && s.order.length === 2))) return { to: next(s, from) };
  const hit = next(s, from);
  return { hit, took: v === "d" ? owe(s, hit, 2, ctx) : v === "f" ? owe(s, hit, 4, ctx) : undefined, to: next(s, from, 2) };
}

function play(s: UnoState, id: string, card: string, colour: string, ctx: Ctx): void {
  const hand = s.hands[id];
  hand.splice(hand.indexOf(card), 1);
  s.heap.push(card);
  s.colour = colour;
  say(s, { by: id, what: "play", card, colour });
  if (card === "wf") ctx.blink();
  if (!hand.length) {
    s.step = "end";
    s.winner = id;
    s.wins[id] = (s.wins[id] ?? 0) + 1;
    ctx.blink();
    return ctx.finish();
  }
  if (hand.length === 1 && !s.said.includes(id)) s.open = id;
  const { to, ...did } = effect(s, card, id, ctx);
  Object.assign(s.last!, did);
  begin(s, to, ctx);
}

const sorted = (hand: string[]) => [...hand].sort((a, b) => DECK.indexOf(a) - DECK.indexOf(b));
/** What everyone may know: how many cards each holds, never which. */
const open = (s: UnoState) => ({
  step: s.step, top: s.heap.at(-1), laid: s.heap.length, colour: s.colour, dir: s.dir, turn: s.turn, turns: s.turns, taking: s.owed[0] ?? null, drew: s.drew && { id: s.drew.id, n: s.drew.n }, last: s.last, before: s.before, open: s.open, winner: s.winner,
  players: s.order.map((id) => ({ id, n: s.hands[id].length, uno: s.said.includes(id), wins: s.wins[id] ?? 0 })),
});

const uno: Game<UnoState> = {
  start(ctx, last) {
    const order = [...ctx.players], was = order.indexOf(last?.dealer ?? "");
    const dealer = was < 0 ? ctx.shuffle(order)[0] : order[(was + 1) % order.length];
    const pile = ctx.shuffle(DECK), hands = Object.fromEntries(order.map((id) => [id, pile.splice(-HAND)]));
    // A wild draw four can't open a round: it goes back in, and another card is turned.
    const at = pile.findLastIndex((c) => c !== "wf"), [top] = pile.splice(at, 1);
    const s: UnoState = {
      order, dealer, dir: 1, turn: dealer, step: "play", drawn: null, turns: 0, owed: [], back: "play", drew: null, hands, pile: ctx.shuffle(pile), heap: [top],
      colour: top === "w" ? null : top[0], said: [], open: null, last: null, before: null, winner: null, wins: { ...last?.wins },
    };
    // A reverse turned up at the deal: the dealer goes first, and the other way round.
    const { to, ...did } = effect(s, top, dealer, ctx);
    s.last = { by: dealer, what: "deal", card: top, ...did };
    begin(s, top[1] === "r" ? dealer : to, ctx);
    if (top === "w") s.step = "colour";
    return s;
  },

  act(s, a, ctx) {
    if (a.by === "gone") {
      const to = next(s, a.id), naming = s.step === "colour";
      s.pile = ctx.shuffle([...s.pile, ...s.hands[a.id]]);
      delete s.hands[a.id];
      s.order = s.order.filter((x) => x !== a.id);
      s.said = s.said.filter((x) => x !== a.id);
      if (s.open === a.id) s.open = null;
      if (s.last?.by === a.id || s.last?.hit === a.id) s.last = null;
      if (s.before?.by === a.id || s.before?.hit === a.id) s.before = null;
      if (s.drew?.id === a.id) s.drew = null;
      s.owed = s.owed.filter((o) => o.id !== a.id);
      if (s.turn !== a.id) { if (s.step === "take" && !s.owed.length) deal(s, ctx); return; }
      begin(s, to, ctx);
      if (naming) s.step = "colour";
      return;
    }
    if (a.by === "clock") {
      if (s.step === "take") return deal(s, ctx);
      const id = s.turn;
      s.open = null;
      s.colour ??= COLOURS[Math.floor(ctx.random() * 4)];
      say(s, { by: id, what: "slept", took: s.step === "drawn" ? 0 : take(s, id, 1, ctx) });
      return begin(s, next(s, id), ctx);
    }
    if (a.by !== "player" || s.step === "end" || !s.hands[a.id]) return;
    const id = a.id, mine = s.turn === id;

    if (a.type === "uno" && !s.said.includes(id) && (s.open === id || (mine && s.hands[id].length === 2))) {
      s.said.push(id);
      if (s.open === id) s.open = null;
      ctx.blink();
    }
    if (a.type === "catch" && s.open && s.open !== id) {
      say(s, { by: id, what: "catch", hit: s.open, took: owe(s, s.open, 2, ctx) });
      s.open = null;
    }
    if (!mine) return;
    const named = (v: unknown): v is string => COLOURS.includes(v as string);
    if (a.type === "colour" && s.step === "colour" && named(a.data)) {
      s.colour = a.data;
      begin(s, id, ctx);
    }
    if (a.type === "play") {
      const { card, colour, turns } = (a.data ?? {}) as { card?: unknown; colour?: unknown; turns?: unknown };
      if (turns !== s.turns || typeof card !== "string" || !can(s, id).includes(card)) return;
      const c = card[0] === "w" ? colour : card[0];
      if (!named(c)) return;
      s.open = null;
      play(s, id, card, c, ctx);
    }
    if (a.type === "draw" && s.step === "play") {
      s.open = null;
      const took = take(s, id, 1, ctx), card = s.hands[id].at(-1)!;
      say(s, { by: id, what: "draw", took });
      if (!took || !fits(s, s.hands[id], card)) return begin(s, next(s, id), ctx);
      s.step = "drawn";
      s.drawn = card;
      ctx.after(TURN, "turn");
    } else if (a.type === "keep" && s.step === "drawn") {
      say(s, { by: id, what: "keep" });
      begin(s, next(s, id), ctx);
    }
  },

  tv: open,
  phone: (s, id) => ({ ...open(s), hand: sorted(s.hands[id]), can: can(s, id), fresh: s.drew?.id === id ? s.drew.card : null }),
};
export default uno;
