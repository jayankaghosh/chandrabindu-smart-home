// What's missing?: a tray of toys, a cloth over it, and something has changed when the cloth comes off. What kind of change is only said then,
// so everything has to be remembered. Quick right answers are worth more.
import { levelOf, type Ctx, type Game, type Level } from "./engine.ts";
import { TOYS } from "./missingToys.ts";
import { give, party, settle, standing, type Party } from "./party.ts";

const ROUNDS = 8, READY = 5_000, COVER = 2_500, SHOWN = 8_000;
const LOOK = { easy: 10_000, hard: 9_000 }, ASK = { easy: 20_000, hard: 15_000 };
/** How many toys lie on the tray, round by round. */
const SIZE = { easy: [5, 5, 6, 6, 7, 7, 8, 9], hard: [7, 8, 8, 9, 10, 10, 11, 12] };
/** gone: one was taken. new: one was added. swap: one was exchanged for another; which was it? colour: one has another colour. move: two changed places. two: two were taken. */
export type Trick = "gone" | "new" | "swap" | "colour" | "move" | "two";
const TRICKS: Record<Level, Trick[]> = { easy: ["gone", "new", "colour", "swap"], hard: ["gone", "new", "colour", "swap", "move", "two"] };

/** A toy on the tray; `hue` is how far its colour was turned. */
export interface Spot { toy: string; hue?: number }
export interface MissingState extends Party {
  step: "ready" | "look" | "cover" | "ask" | "shown" | "end";
  level: Level;
  n: number;
  tricks: Trick[];
  trick: Trick;
  before: Spot[];
  after: Spot[];
  options: string[];
  answer: string[];
  said: Record<string, { pick: string[]; got: number }>;
  /** When the question closes. */
  until: number;
}
const ids = TOYS.map((t) => t.id), mono = new Set(TOYS.filter((t) => t.mono).map((t) => t.id));

/** Every trick once before any comes back, and never the same one twice in a row. */
export function deal(ctx: Pick<Ctx, "shuffle">, tricks: Trick[], n: number): Trick[] {
  const out: Trick[] = [];
  while (out.length < n) {
    const pack = ctx.shuffle(tricks);
    if (pack[0] === out.at(-1)) pack.push(pack.shift()!);
    out.push(...pack);
  }
  return out.slice(0, n);
}

function look(s: MissingState, ctx: Ctx): void {
  const size = SIZE[s.level][s.n], hard = s.level === "hard", trick = (s.trick = s.tricks[s.n++]);
  // Three more than the tray holds, for what is added and for wrong answers that were never there.
  const drawn = ctx.shuffle(ids).slice(0, size + 3), tray = drawn.slice(0, size), spare = drawn.slice(size), some = ctx.shuffle(tray);
  s.before = tray.map((toy) => ({ toy }));
  let after: Spot[] = [...s.before], wrong = spare;
  if (trick === "gone") { s.answer = [some[0]]; after = after.filter((x) => x.toy !== some[0]); }
  else if (trick === "two") { s.answer = some.slice(0, 2); after = after.filter((x) => !s.answer.includes(x.toy)); }
  else if (trick === "new") { s.answer = [spare[0]]; wrong = some.slice(0, 3); after.splice(Math.floor(ctx.random() * (size + 1)), 0, { toy: spare[0] }); }
  else if (trick === "swap") { s.answer = [some[0]]; wrong = [...spare.slice(1), some[1]]; after = after.map((x) => (x.toy === some[0] ? { toy: spare[0] } : x)); }
  else if (trick === "colour") {
    const toy = some.find((x) => !mono.has(x))!;
    s.answer = [toy];
    wrong = some.filter((x) => x !== toy).slice(0, 3);
    after = after.map((x) => (x.toy === toy ? { toy, hue: [90, 150, 210][Math.floor(ctx.random() * 3)] } : x));
  } else {
    s.answer = some.slice(0, 2);
    wrong = some.slice(2, 5);
    after = after.map((x) => (x.toy === some[0] ? { toy: some[1] } : x.toy === some[1] ? { toy: some[0] } : x));
  }
  // The gap would show what is gone at once. Where they lie matters only when two changed places.
  s.after = trick === "move" ? after : hard ? ctx.shuffle(after) : after;
  s.options = ctx.shuffle([...s.answer, ...wrong]);
  s.said = {};
  s.step = "look";
  ctx.after(LOOK[s.level], "cover");
}
function show(s: MissingState, ctx: Ctx): void {
  s.step = "shown";
  // Only now, or the scores would say who is right while others still think.
  for (const id in s.said) give(s, id, s.said[id].got);
  if (Object.values(s.said).some((x) => x.got)) ctx.blink();
  ctx.after(SHOWN, "on");
}
function step(s: MissingState, ctx: Ctx): void {
  if (s.step === "ready") look(s, ctx);
  else if (s.step === "look") { s.step = "cover"; ctx.after(COVER, "ask"); }
  else if (s.step === "cover") { s.step = "ask"; s.until = ctx.now() + ASK[s.level]; ctx.after(ASK[s.level], "shown"); }
  else if (s.step === "ask") show(s, ctx);
  else if (s.n < ROUNDS) look(s, ctx);
  else { s.step = "end"; settle(s, ctx); }
}
const right = (s: MissingState, pick: string[]) => pick.length === s.answer.length && s.answer.every((x) => pick.includes(x));

const missing: Game<MissingState> = {
  start(ctx, last, how) {
    const level = levelOf(how, last);
    const s: MissingState = { ...party(how, last), scores: {}, adult: false, step: "ready", level, n: 0, tricks: deal(ctx, TRICKS[level], ROUNDS), trick: "gone", before: [], after: [], options: [], answer: [], said: {}, until: 0 };
    ctx.after(READY, "look");
    return s;
  },
  act(s, a, ctx) {
    if (s.step === "end") return;
    if (a.by === "back") s.until += a.ms;
    if (a.by === "gone") delete s.said[a.id];
    if (a.by === "clock" || (a.by === "host" && a.type === "next")) return step(s, ctx);
    if (a.by === "player" && a.type === "pick" && s.step === "ask" && !s.said[a.id] && Array.isArray(a.data)) {
      const pick = [...new Set(a.data)].filter((x): x is string => s.options.includes(x as string));
      if (pick.length !== s.answer.length) return;
      // Five for being right, up to five more for being quick, and the last round counts double.
      const got = right(s, pick) ? (5 + Math.max(0, Math.min(5, Math.ceil((5 * (s.until - ctx.now())) / ASK[s.level])))) * (s.n === ROUNDS ? 2 : 1) : 0;
      s.said[a.id] = { pick, got };
    }
    if (s.step === "ask" && ctx.players.length && ctx.players.every((id) => s.said[id])) show(s, ctx);
  },
  tv(s, ctx) {
    const asked = s.step === "ask" || s.step === "shown", shown = s.step === "shown";
    return {
      step: s.step, n: s.n, of: ROUNDS, double: s.n === ROUNDS, tray: s.step === "look" || s.step === "cover" ? s.before : asked ? s.after : [], trick: asked ? s.trick : null,
      done: Object.keys(s.said), answer: shown ? s.answer : null, said: shown ? s.said : null, table: standing(s, ctx), pay: s.pay,
    };
  },
  phone(s, id) {
    const asked = s.step === "ask" || s.step === "shown", shown = s.step === "shown";
    return {
      step: s.step, n: s.n, double: s.n === ROUNDS, trick: asked ? s.trick : null, options: s.step === "ask" ? s.options : null, need: asked ? s.answer.length : 1, pick: s.said[id]?.pick ?? null,
      answer: shown ? s.answer : null, got: shown ? s.said[id]?.got ?? 0 : null, score: s.scores[id] ?? 0, pay: s.pay,
    };
  },
};
export default missing;
