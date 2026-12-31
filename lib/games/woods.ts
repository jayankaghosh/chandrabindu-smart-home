// Something in the woods: one of the campers is a ghost, and only they know. Every night the fire goes out, everyone taps a place, and the
// ghost looks behind a few. Whoever is caught hunts along from then on. The camp wins if more than half of it is left after five nights.
import { levelOf, type Ctx, type Game, type Level } from "./engine.ts";
import { give, party, settle, standing, type Party } from "./party.ts";
import { AREAS, PLACES, type Area } from "./woodsPlaces.ts";

/** Places each ghost looks behind, night by night. A full house needs one more on the third. */
export const LOOKS = [1, 2, 2, 3, 3], MANY = [1, 2, 3, 3, 3];
export const NIGHTS = LOOKS.length;
/** By how many play: hiding places on the first night, and how many the fog has left by the last. Played 20,000 times each until camp and ghosts
 * won about as often (tests/woods.test.mjs). */
export const SIZES: Record<number, [first: number, last: number]> = { 4: [12, 6], 5: [12, 8], 6: [12, 8], 7: [16, 8], 8: [16, 6], 9: [20, 7], 10: [20, 5], 11: [24, 6], 12: [24, 6] };
/** However many ghosts there are, this many places stay safe. */
const SAFE = 2;
const TIME: Record<Level, number> = { easy: 30_000, hard: 15_000 };
const READY = 12_000, FIRST = 10_000, DAWN = 10_000, OVER = 10_000;
/** The hunt on the TV: the fire goes out, then place after place, then a breath. */
const DARK = 2_600, AFTER = 1_400, PACE = 2_400, LONGEST = 20_000;

export interface Look { at: string; who: { id: string; how: "ran" | "caught" }[] }
export interface WoodsState extends Party {
  step: "ready" | "hide" | "hunt" | "dawn" | "over" | "end";
  level: Level;
  night: number;
  /** All of this game's places, and those the fog hasn't taken. */
  places: string[];
  open: string[];
  /** What the fog took this morning. */
  fog: string[];
  last: number;
  many: boolean;
  camp: string[];
  ghosts: string[];
  /** Who was the ghost, game after game: everyone gets a go. */
  been: string[];
  caught: string[];
  escapes: Record<string, number>;
  /** Tonight's places: one for a camper, a few for a ghost. */
  picks: Record<string, string[]>;
  before: Record<string, string>;
  hunt: Look[];
  /** When the first place is looked behind, and how long each takes. */
  t0: number;
  pace: number;
  clue: Area | null;
  won: "camp" | "ghosts" | null;
}
const areaOf = (id: string) => PLACES.find((p) => p.id === id)!.area;
/** How many must be caught. */
export const target = (s: Pick<WoodsState, "camp" | "caught">) => Math.ceil((s.camp.length + s.caught.length) / 2);
const looks = (s: WoodsState) => (s.many ? MANY : LOOKS)[s.night - 1];
const watched = (s: WoodsState) => [...new Set(s.ghosts.flatMap((id) => s.picks[id] ?? []))];
/** No room for one more place tonight. */
const full = (s: WoodsState) => watched(s).length >= Math.min(s.open.length - SAFE, s.ghosts.length * looks(s));

function hide(s: WoodsState, ctx: Ctx): void {
  const first = s.places.length, left = Math.round(first * (s.last / first) ** (s.night / (NIGHTS - 1)));
  s.night++;
  const open = s.night === 1 ? s.places : ctx.shuffle(s.open).slice(0, left);
  s.fog = s.open.filter((x) => !open.includes(x));
  s.open = s.places.filter((x) => open.includes(x));
  s.picks = {};
  s.step = "hide";
  ctx.after(TIME[s.level] + (s.night === 1 ? FIRST : 0), "hunt");
}

function hunt(s: WoodsState, ctx: Ctx): void {
  // Whoever didn't tap hides or looks somewhere, so nobody gives themselves away by it.
  for (const id of s.camp) s.picks[id] ??= [ctx.shuffle(s.open.filter((x) => x !== s.before[id]))[0]];
  for (const id of s.ghosts) for (const at of ctx.shuffle(s.open)) if ((s.picks[id] ?? []).length < looks(s) && !full(s) && !watched(s).includes(at)) s.picks[id] = [...(s.picks[id] ?? []), at];
  s.hunt = ctx.shuffle(watched(s)).map((at) => ({ at, who: s.camp.filter((id) => s.picks[id][0] === at).map((id) => ({ id, how: s.escapes[id] > 0 ? ("ran" as const) : ("caught" as const) })) }));
  for (const { at, who } of s.hunt) for (const { id, how } of who) {
    if (how === "ran") s.escapes[id]--;
    else for (const g of s.ghosts) if (s.picks[g]?.includes(at)) give(s, g, 2);
  }
  s.pace = Math.min(PACE, Math.floor(LONGEST / s.hunt.length));
  s.t0 = ctx.now() + DARK;
  s.step = "hunt";
  ctx.blink();
  ctx.after(DARK + s.hunt.length * s.pace + AFTER, "dawn");
}

function dawn(s: WoodsState, ctx: Ctx): void {
  const got = s.hunt.flatMap((h) => h.who).filter((w) => w.how === "caught" && s.camp.includes(w.id)).map((w) => w.id);
  s.camp = s.camp.filter((id) => !got.includes(id));
  s.ghosts.push(...got);
  s.caught.push(...got);
  for (const id of s.camp) { give(s, id, 2); s.before[id] = s.picks[id]?.[0]; }
  // It is true, and doesn't say who: somebody who is still in the camp hid there.
  s.clue = s.camp.length ? areaOf(s.before[ctx.shuffle(s.camp)[0]]) : null;
  if (got.length) ctx.blink();
  s.step = "dawn";
  ctx.after(DAWN, "on");
}
const lost = (s: WoodsState) => !s.camp.length || s.caught.length >= target(s);
function over(s: WoodsState, ctx: Ctx): void {
  s.won = lost(s) ? "ghosts" : "camp";
  for (const id of s.won === "camp" ? s.camp : s.ghosts) give(s, id, 4);
  s.step = "over";
  ctx.blink();
  ctx.after(OVER, "on");
}
function step(s: WoodsState, ctx: Ctx): void {
  if (s.step === "ready") hide(s, ctx);
  else if (s.step === "hide") hunt(s, ctx);
  else if (s.step === "hunt") dawn(s, ctx);
  else if (s.step === "over") { s.step = "end"; settle(s, ctx); }
  else if (lost(s) || s.night >= NIGHTS) over(s, ctx);
  else hide(s, ctx);
}
const done = (s: WoodsState, id: string) => (s.ghosts.includes(id) ? (s.picks[id] ?? []).length >= looks(s) || full(s) : !!s.picks[id]);

const woods: Game<WoodsState> = {
  start(ctx, last, how) {
    const level = levelOf(how, last), n = Math.max(4, Math.min(12, ctx.players.length)), [first, end] = SIZES[n];
    const places = (Object.keys(AREAS) as Area[]).flatMap((a) => ctx.shuffle(PLACES.filter((p) => p.area === a)).slice(0, first / 4).map((p) => p.id));
    const been = (last?.been ?? []).filter((id) => ctx.players.includes(id)), fresh = ctx.players.filter((id) => !been.includes(id));
    const ghost = ctx.shuffle(fresh.length ? fresh : ctx.players.filter((id) => id !== been.at(-1)))[0];
    ctx.after(READY, "hide");
    return {
      ...party(how, last), scores: {}, adult: false, step: "ready", level, night: 0, places, open: places, fog: [], last: end, many: n === 12, camp: ctx.players.filter((id) => id !== ghost), ghosts: [ghost],
      been: fresh.length ? [...been, ghost] : [ghost], caught: [], escapes: Object.fromEntries(ctx.players.map((id) => [id, 1])), picks: {}, before: {}, hunt: [], t0: 0, pace: PACE, clue: null, won: null,
    };
  },
  act(s, a, ctx) {
    if (s.step === "end") return;
    if (a.by === "back") s.t0 += a.ms;
    if (a.by === "gone") {
      s.camp = s.camp.filter((id) => id !== a.id);
      s.ghosts = s.ghosts.filter((id) => id !== a.id);
      s.caught = s.caught.filter((id) => id !== a.id);
      delete s.picks[a.id];
      s.hunt = s.hunt.map((h) => ({ ...h, who: h.who.filter((w) => w.id !== a.id) }));
      // Without a ghost there is nothing in the woods: another one turns.
      if (!s.ghosts.length && s.camp.length > 1) { const id = ctx.shuffle(s.camp)[0]; s.camp = s.camp.filter((x) => x !== id); s.ghosts = [id]; delete s.picks[id]; }
      if (s.step !== "over" && !s.camp.length) return over(s, ctx);
    }
    if (a.by === "clock" || (a.by === "host" && a.type === "next")) return step(s, ctx);
    if (s.step !== "hide") return;
    if (a.by === "player" && a.type === "tap" && typeof a.data === "string" && s.open.includes(a.data)) {
      const at = a.data, mine = s.picks[a.id] ?? [];
      if (s.camp.includes(a.id)) { if (at !== s.before[a.id]) s.picks[a.id] = [at]; }
      else if (s.ghosts.includes(a.id)) {
        if (mine.includes(at)) s.picks[a.id] = mine.filter((x) => x !== at);
        // Two ghosts at one door is a door wasted.
        else if (mine.length < looks(s) && !full(s) && !watched(s).includes(at)) s.picks[a.id] = [...mine, at];
      }
    }
    if (ctx.players.length && ctx.players.every((id) => done(s, id))) hunt(s, ctx);
  },
  tv(s, ctx) {
    const hunting = s.step === "hunt", shown = s.step === "over";
    return {
      step: s.step, night: s.night, nights: NIGHTS, places: s.places, open: s.open, fog: s.step === "hide" ? s.fog : [], done: s.step === "hide" ? ctx.players.filter((id) => done(s, id)) : [],
      hunt: hunting || s.step === "dawn" ? s.hunt : [], t0: s.t0, pace: s.pace, clue: s.step === "dawn" ? s.clue : null, caught: s.caught, need: target(s), camp: s.camp.length,
      // Who began it stays a secret to the end.
      first: shown ? s.been.at(-1) : null, won: shown ? s.won : null, left: shown ? s.camp : [], players: [...ctx.players], table: standing(s, ctx), pay: s.pay,
    };
  },
  phone(s, id) {
    const ghost = s.ghosts.includes(id), hiding = s.step === "hide", met = s.hunt.flatMap((h) => h.who.map((w) => ({ ...w, at: h.at }))).find((w) => w.id === id);
    return {
      step: s.step, night: s.night, ghost, open: hiding ? s.open : [], picks: hiding ? s.picks[id] ?? [] : [], before: hiding && !ghost ? s.before[id] ?? null : null, escapes: s.escapes[id] ?? 0,
      // Ghosts hunt together, so they see each other and where the others look.
      ghosts: ghost ? s.ghosts : [], taken: hiding && ghost ? s.ghosts.filter((g) => g !== id).flatMap((g) => s.picks[g] ?? []) : [], looks: ghost && hiding ? Math.min(looks(s), full(s) ? (s.picks[id] ?? []).length : looks(s)) : 1,
      met: s.step === "dawn" ? met ?? null : null, won: s.step === "over" ? s.won : null, score: s.scores[id] ?? 0, pay: s.pay,
    };
  },
};
export default woods;
