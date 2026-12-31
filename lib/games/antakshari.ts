// Antakshari in two teams. The TV gives a letter, a word or a theme and the time; one team sings and the other says whether it counts.
// Nothing listens and no song is stored: the people in the room are the judges.
import { ENDS, LETTERS, THEMES, WORDS } from "./antaCards.ts";
import { fresh, levelOf, type Ctx, type Game, type Level } from "./engine.ts";
import { party, settle, type Party } from "./party.ts";

const INTRO = 9_000, JUDGE = 45_000, WAIT = 10_000, LETTER = 20_000, RESULT = 6_000, TEAMS = 90_000;
const SING = { easy: 40_000, hard: 25_000 }, HUM = 60_000, BUZZ = 45_000;
/** chain: the song starts with the letter the last one ended on. word: it has the word in it. theme: it fits. hum: a mate hums, the team names it. race: the first team to buzz sings. */
export type Kind = "chain" | "word" | "theme" | "hum" | "race";
/** Songs in each round: even, so both teams have the same number. In the race either team takes any of them. */
const SONGS: Record<Kind, number> = { chain: 6, word: 4, theme: 4, hum: 2, race: 5 };
const WORTH: Record<Kind, number> = { chain: 1, word: 1, theme: 1, hum: 2, race: 2 };
export type Vote = "yes" | "no" | "again";
export interface Card { type: "letter" | "word" | "theme" | "hum"; text: string; means?: string }

export interface AntaState extends Party {
  step: "teams" | "intro" | "sing" | "judge" | "letter" | "result" | "end";
  level: Level;
  /** Everyone's team, 0 or 1. */
  team: Record<string, number>;
  points: [number, number];
  order: Kind[];
  round: number;
  song: number;
  /** Whose song it is; -1 while a race waits for the first buzz. */
  up: number;
  card: Card;
  letter: string;
  votes: Record<string, Vote>;
  result: { team: number; points: number; why: Vote | "none" } | null;
  /** Who hums, by team, so it goes round. */
  hums: string[];
}
const other = (t: number) => 1 - t;
const kind = (s: AntaState) => s.order[s.round];
const members = (s: AntaState, ctx: Ctx, t: number) => ctx.players.filter((id) => s.team[id] === t);

function join(s: AntaState, ctx: Ctx, id: string): void {
  s.team[id] = members(s, ctx, 0).length > members(s, ctx, 1).length ? 1 : 0;
}
function card(s: AntaState, ctx: Ctx): Card {
  const k = kind(s), type = k === "race" ? (["letter", "word", "theme"] as const)[s.song % 3] : k === "chain" ? "letter" : k;
  if (type === "letter") return { type, text: k === "chain" ? s.letter : ctx.shuffle(LETTERS[s.level])[0] };
  if (type === "hum") return { type, text: "Hum it" };
  // Tricky has the everyday ones too, or they would soon run out.
  const own = s.level === "hard" ? ctx.random() < 0.7 : false;
  if (type === "word") { const w = fresh(ctx, WORDS[own ? "hard" : "easy"], 1, (x) => x.word)[0]; return { type, text: w.word, means: w.means }; }
  return { type, text: fresh(ctx, THEMES[own ? "hard" : "easy"], 1, (x) => x)[0] };
}
function intro(s: AntaState, ctx: Ctx, round: number): void {
  s.round = round;
  s.song = 0;
  if (round >= s.order.length) {
    s.step = "end";
    for (const id of ctx.players) s.scores[id] = s.points[s.team[id]];
    return settle(s, ctx);
  }
  s.step = "intro";
  ctx.after(INTRO, "on");
}
function sing(s: AntaState, ctx: Ctx): void {
  const k = kind(s);
  s.card = card(s, ctx);
  s.votes = {};
  s.result = null;
  s.step = "sing";
  // The other team begins each round.
  s.up = k === "race" ? -1 : (s.round + s.song) % 2;
  if (k === "hum") {
    const team = members(s, ctx, s.up), who = team.find((id) => !s.hums.includes(id)) ?? team[0];
    if (who) s.hums = [...s.hums.filter((x) => x !== who), who];
  }
  ctx.after(k === "hum" ? HUM : k === "race" ? BUZZ : SING[s.level], "late");
}
function result(s: AntaState, ctx: Ctx, team: number, points: number, why: Vote | "none"): void {
  s.result = { team, points, why };
  if (points) { s.points[team] += points; ctx.blink(); }
  s.step = "result";
  ctx.after(RESULT, "on");
}
function judged(s: AntaState, ctx: Ctx, why: Vote): void {
  const k = kind(s);
  // A race can't be won by buzzing with nothing to sing.
  if (why !== "yes") return k === "race" ? result(s, ctx, other(s.up), WORTH[k], why) : result(s, ctx, s.up, 0, why);
  if (k !== "chain") return result(s, ctx, s.up, WORTH[k], why);
  s.step = "letter";
  ctx.after(LETTER, "letter");
}
/** What most of the judges say. When they can't agree it counts. */
function verdict(s: AntaState): Vote {
  const v = Object.values(s.votes), no = v.filter((x) => x !== "yes");
  return no.length * 2 > v.length ? (no.filter((x) => x === "again").length * 2 > no.length ? "again" : "no") : "yes";
}
function count(s: AntaState, ctx: Ctx): void {
  const judges = members(s, ctx, other(s.up)), v = judges.filter((id) => s.votes[id]), yes = v.filter((id) => s.votes[id] === "yes").length;
  if (!v.length) return;
  if (yes * 2 > judges.length || (v.length - yes) * 2 > judges.length || v.length === judges.length) judged(s, ctx, verdict(s));
}
function ended(s: AntaState, ctx: Ctx, letter: string): void {
  s.letter = letter;
  result(s, ctx, s.up, WORTH.chain, "yes");
}
function next(s: AntaState, ctx: Ctx): void {
  if (++s.song < SONGS[kind(s)]) sing(s, ctx);
  else intro(s, ctx, s.round + 1);
}
/** The clock ran out, or the TV's button was pressed. */
function on(s: AntaState, ctx: Ctx): void {
  if (s.step === "teams") return intro(s, ctx, 0);
  if (s.step === "intro") return sing(s, ctx);
  if (s.step === "sing") return result(s, ctx, s.up, 0, "none");
  if (s.step === "judge") return judged(s, ctx, verdict(s));
  if (s.step === "letter") return ended(s, ctx, ctx.shuffle(LETTERS.easy)[0]);
  next(s, ctx);
}

const antakshari: Game<AntaState> = {
  start(ctx, last, how) {
    const level = levelOf(how, last);
    const s: AntaState = {
      ...party(how, last), scores: {}, adult: false, step: "teams", level, team: {}, points: [0, 0], order: ["chain", ...ctx.shuffle<Kind>(["word", "theme", "hum"]), "race"], round: 0, song: 0, up: 0,
      card: { type: "letter", text: "" }, letter: ctx.shuffle(LETTERS.easy)[0], votes: {}, result: null, hums: [],
    };
    // Playing again keeps the teams; anyone new evens them out.
    const all = last ? ctx.players : ctx.shuffle(ctx.players);
    for (const id of all) if (last && last.team[id] !== undefined) s.team[id] = last.team[id];
    for (const id of all) if (s.team[id] === undefined) join(s, ctx, id);
    even(s, ctx);
    ctx.after(TEAMS, "on");
    return s;
  },
  act(s, a, ctx) {
    if (s.step === "end") return;
    if (a.by === "come") return join(s, ctx, a.id);
    if (a.by === "gone") {
      delete s.team[a.id];
      delete s.votes[a.id];
      s.hums = s.hums.filter((x) => x !== a.id);
      even(s, ctx);
      if (s.step === "judge") count(s, ctx);
      return;
    }
    if (a.by === "clock" || (a.by === "host" && a.type === "next")) return on(s, ctx);
    if (a.by !== "player") return;
    const mine = s.team[a.id];
    if (s.step === "teams") {
      if (a.type === "switch" && members(s, ctx, mine).length > 1) s.team[a.id] = other(mine);
    } else if (s.step === "sing") {
      if (a.type !== "sing" || (s.up !== -1 && s.up !== mine)) return;
      s.up = mine;
      s.step = "judge";
      ctx.after(JUDGE, "judge");
    } else if (s.step === "judge") {
      if (a.type !== "vote" || mine === s.up || !["yes", "no", "again"].includes(a.data as string)) return;
      if (!Object.keys(s.votes).length) ctx.after(WAIT, "judge");
      s.votes[a.id] = a.data as Vote;
      count(s, ctx);
    } else if (s.step === "letter" && a.type === "letter" && mine !== s.up && ENDS.includes(a.data as string)) ended(s, ctx, a.data as string);
  },
  tv: (s, ctx) => ({ ...open(s), teams: [members(s, ctx, 0), members(s, ctx, 1)], voted: Object.keys(s.votes), table: [], pay: s.pay }),
  phone: (s, id, ctx) => ({ ...open(s), mine: s.team[id] ?? 0, alone: members(s, ctx, s.team[id] ?? 0).length < 2, vote: s.votes[id] ?? null, score: s.points[s.team[id] ?? 0], pay: s.pay }),
};
/** Nobody sings alone against nobody. */
function even(s: AntaState, ctx: Ctx): void {
  for (const t of [0, 1]) if (!members(s, ctx, t).length && ctx.players.length > 1) s.team[ctx.shuffle(members(s, ctx, other(t)))[0]] = t;
}
/** Nothing in this game is a secret. */
const open = (s: AntaState) => {
  const k = kind(s) ?? "race";
  return { step: s.step, kind: k, round: s.round + 1, rounds: s.order.length, song: s.song + 1, songs: SONGS[k], worth: WORTH[k], up: s.up, card: s.step === "teams" || s.step === "intro" ? null : s.card, hum: k === "hum" ? s.hums.at(-1) ?? null : null, points: s.points, result: s.result, letter: s.letter };
};
export default antakshari;
