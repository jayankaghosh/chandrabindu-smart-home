// Ludo, with all of its rules. A token's place is counted from its own start: null in the yard, 0 to 50 round the board,
// 51 to 55 up its own colour, 56 home. The hub rolls the dice.
import type { Ctx, Game } from "./engine.ts";

export const COLOURS = ["red", "green", "yellow", "blue"] as const;
export type Colour = (typeof COLOURS)[number];
export const HOME = 56;
/** Where each colour comes out, on the 52 squares of the track; and the squares where nobody can be captured. */
const START: Record<Colour, number> = { red: 0, green: 13, yellow: 26, blue: 39 };
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const ROLL = 45_000, MOVE = 45_000, SHOW = 1_800, NUM = ["zero", "one", "two", "three", "four", "five", "six"];

export type Place = number | null;
export interface Seat { id: string; colour: Colour; at: Place[] }
/** What the last move did, for the TV to show. */
export interface Moved { id: string; token: number; from: Place; to: number; hit: string[]; home: boolean }
export interface LudoState {
  seats: Seat[];
  turn: number;
  dice: number;
  /** Counts rolls, so a screen can tell two equal ones apart. */
  rolls: number;
  sixes: number;
  step: "roll" | "move" | "show" | "end";
  can: number[];
  /** After "show": the same player again, or the next. */
  again: boolean;
  note: "stuck" | "sixes" | null;
  moved: Moved | null;
  rank: string[];
  wins: Record<string, number>;
}

const square = (s: Seat, at: Place) => (at !== null && at <= 50 ? (START[s.colour] + at) % 52 : null);
const safe = (s: Seat, at: number) => at > 50 || SAFE.has((START[s.colour] + at) % 52);
const after = (at: Place, dice: number): number | null => (at === null ? (dice === 6 ? 0 : null) : at + dice <= HOME ? at + dice : null);
/** The tokens of others that would go back if `s` came to `at`. */
function hits(all: Seat[], s: Seat, at: number): { seat: Seat; token: number }[] {
  if (safe(s, at)) return [];
  const sq = square(s, at);
  return all.filter((o) => o !== s).flatMap((o) => o.at.flatMap((x, token) => (x !== null && square(o, x) === sq ? [{ seat: o, token }] : [])));
}

function toRoll(s: LudoState, ctx: Ctx): void {
  s.step = "roll";
  s.can = [];
  ctx.after(ROLL, "roll");
}

function next(s: LudoState, ctx: Ctx): void {
  s.sixes = 0;
  do s.turn = (s.turn + 1) % s.seats.length; while (s.rank.includes(s.seats[s.turn].id));
  s.note = null;
  toRoll(s, ctx);
}

function roll(s: LudoState, ctx: Ctx): void {
  const me = s.seats[s.turn];
  s.dice = 1 + Math.floor(ctx.random() * 6);
  s.rolls++;
  s.note = null;
  s.moved = null;
  s.sixes = s.dice === 6 ? s.sixes + 1 : 0;
  s.can = me.at.flatMap((at, i) => (at !== HOME && after(at, s.dice) !== null ? [i] : []));
  if (s.sixes === 3) s.note = "sixes";
  else if (!s.can.length) s.note = "stuck";
  if (!s.note) { s.step = "move"; ctx.after(MOVE, "move"); return; }
  // A six that nothing can use is still a six: roll again.
  s.again = s.note === "stuck" && s.dice === 6;
  s.can = [];
  s.step = "show";
  ctx.after(SHOW + 700, "on");
}

function move(s: LudoState, token: number, ctx: Ctx): void {
  const me = s.seats[s.turn], from = me.at[token], to = after(from, s.dice)!;
  const hit = hits(s.seats, me, to);
  for (const h of hit) h.seat.at[h.token] = null;
  me.at[token] = to;
  const home = to === HOME;
  s.moved = { id: me.id, token, from, to, hit: [...new Set(hit.map((h) => h.seat.id))], home };
  s.can = [];
  s.again = s.dice === 6 || hit.length > 0 || home;
  if (hit.length || home) ctx.blink();
  if (me.at.every((x) => x === HOME)) {
    s.rank.push(me.id);
    s.again = false;
    if (s.rank.length >= s.seats.length - 1) return end(s, ctx);
  }
  s.step = "show";
  ctx.after(SHOW + (hit.length || home ? 1_500 : 0), "on");
}

function end(s: LudoState, ctx: Ctx): void {
  const gone = (seat: Seat) => seat.at.reduce<number>((n, x) => n + (x ?? -1), 0);
  s.rank.push(...s.seats.filter((x) => !s.rank.includes(x.id)).sort((a, b) => gone(b) - gone(a)).map((x) => x.id));
  s.step = "end";
  if (s.rank[0]) s.wins[s.rank[0]] = (s.wins[s.rank[0]] ?? 0) + 1;
  ctx.finish();
}

const ludo: Game<LudoState> = {
  start(ctx, last) {
    // Two players sit across from each other, as they would at a table.
    const colours: Colour[] = ctx.players.length === 2 ? ["red", "yellow"] : [...COLOURS];
    const s: LudoState = {
      seats: ctx.players.map((id, i) => ({ id, colour: colours[i], at: [null, null, null, null] })),
      turn: Math.floor(ctx.random() * ctx.players.length), dice: 6, rolls: 0, sixes: 0, step: "roll", can: [], again: false, note: null, moved: null,
      rank: [], wins: { ...last?.wins },
    };
    toRoll(s, ctx);
    return s;
  },

  act(s, a, ctx) {
    if (s.step === "end") return;
    if (a.by === "gone") {
      const i = s.seats.findIndex((x) => x.id === a.id);
      if (i < 0) return;
      const mine = i === s.turn;
      s.seats.splice(i, 1);
      s.rank = s.rank.filter((x) => x !== a.id);
      if (s.moved?.id === a.id) s.moved = null;
      if (i < s.turn || (mine && i > 0)) s.turn--;
      else if (mine) s.turn = s.seats.length - 1;
      if (s.seats.length - s.rank.length < 2) return end(s, ctx);
      if (mine) next(s, ctx);
      return;
    }
    const me = s.seats[s.turn];
    if (a.by === "player") {
      if (a.id !== me.id) return;
      if (a.type === "roll" && s.step === "roll") roll(s, ctx);
      if (a.type === "move" && s.step === "move" && s.can.includes(Number(a.data))) move(s, Number(a.data), ctx);
      return;
    }
    // Someone who wandered off doesn't hold up the table: the hub rolls, and moves the token furthest along.
    if (a.by !== "clock" && !(a.by === "host" && a.type === "next")) return;
    if (s.step === "roll") roll(s, ctx);
    else if (s.step === "move") move(s, s.can.reduce((b, i) => ((me.at[i] ?? -1) > (me.at[b] ?? -1) ? i : b)), ctx);
    else if (s.again) toRoll(s, ctx);
    else next(s, ctx);
  },

  tv: (s) => s,

  phone(s, id, ctx) {
    const seat = s.seats.find((x) => x.id === id)!, on = s.seats[s.turn];
    const out = { colour: seat.colour, at: seat.at, step: s.step, turn: on?.id, mine: on?.id === id, dice: s.dice, rolls: s.rolls, note: s.note, moved: s.moved, sixes: s.sixes, rank: s.rank };
    if (!out.mine || s.step !== "move") return out;
    const choices = seat.at.map((at, token) => {
      const to = after(at, s.dice), can = s.can.includes(token);
      if (at === HOME) return { token, can: false, title: "Home already", why: "Nothing left to do for this one" };
      if (!can || to === null) return { token, can: false, title: "Can't move", why: at === null ? "It needs a six to come out" : HOME - at > 6 ? "" : `It needs a ${NUM[HOME - at]} to get home` };
      const hit = [...new Set(hits(s.seats, seat, to).map((h) => h.seat.id))].map(ctx.name);
      if (hit.length) return { token, can, title: `Capture ${hit.join(" and ")}`, why: "Back to the yard they go" };
      if (to === HOME) return { token, can, title: "Get home", why: "And you roll again" };
      if (at === null) return { token, can, title: "Leave the yard", why: `Starts on your ${seat.colour} square` };
      if (to > 50) return { token, can, title: at > 50 ? "Closer to home" : "Onto the home stretch", why: "Nobody can reach you there" };
      if (safe(seat, to)) return { token, can, title: "Move to a star", why: "Nobody can capture you there" };
      const behind = s.seats.some((o) => o !== seat && o.at.some((x) => { const q = square(o, x); if (q === null || x! > 50) return false; const d = (square(seat, to)! - q + 52) % 52; return d > 0 && d <= 6 && x! + d <= 50; }));
      return { token, can, title: `Move ${NUM[s.dice]} ${s.dice === 1 ? "step" : "steps"}`, why: behind ? "Careful, someone is right behind" : safe(seat, at) ? "Leaves its safe spot" : "Nobody close behind" };
    });
    return { ...out, choices };
  },
};
export default ludo;
