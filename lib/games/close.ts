// Too close: what kind of thing it is, then a tiny piece of its picture. When everyone gives up it zooms out a little and says a bit more, three times at most.
import { CLOSE_PHOTOS } from "./closePhotos.ts";
import type { Ctx, Game } from "./engine.ts";
import { cleanText, judge } from "./words.ts";

const PICTURES = 10, LEVELS = 4, CAT = 4_000, LOOK = 30_000, SHOWN = 15_000;

export interface CloseState {
  queue: number[];
  n: number;
  of: number;
  step: "cat" | "look" | "shown" | "end";
  photo: number;
  /** How many hints are out, which is also how far the picture has zoomed out. */
  level: number;
  got: { id: string; level: number }[];
  skipped: string[];
  said: Record<string, { text: string; close: boolean }>;
  scores: Record<string, number>;
  used: number[];
}
const points = (level: number) => LEVELS - level;
const it = (s: CloseState) => CLOSE_PHOTOS[s.photo];

function picture(s: CloseState, ctx: Ctx): void {
  const photo = s.queue.shift();
  if (photo === undefined) { s.step = "end"; return ctx.finish(); }
  s.used.push(photo);
  Object.assign(s, { n: s.n + 1, step: "cat", photo, level: 0, got: [], skipped: [], said: {} });
  ctx.after(CAT, "look");
}
function look(s: CloseState, ctx: Ctx): void {
  s.step = "look";
  ctx.after(LOOK, "zoom");
}
function show(s: CloseState, ctx: Ctx): void {
  s.step = "shown";
  ctx.after(SHOWN, "on");
}
function zoom(s: CloseState, ctx: Ctx): void {
  if (s.level === LEVELS - 1) return show(s, ctx);
  s.level++;
  s.skipped = [];
  s.said = {};
  ctx.after(LOOK, "zoom");
}
/** Nobody is still looking: on to a hint, or the answer when nobody is left to need one. */
function check(s: CloseState, ctx: Ctx): void {
  const left = ctx.players.filter((id) => !s.got.some((g) => g.id === id));
  if (!left.length) show(s, ctx);
  else if (left.every((id) => s.skipped.includes(id))) zoom(s, ctx);
}

const close: Game<CloseState> = {
  start(ctx, last) {
    const all = CLOSE_PHOTOS.map((_, i) => i);
    let used = last?.used ?? [];
    if (all.length - used.length < PICTURES) used = [];
    const queue = ctx.shuffle(all.filter((i) => !used.includes(i))).slice(0, PICTURES);
    const s = { queue, of: queue.length, n: 0, used: [...used], scores: Object.fromEntries(ctx.players.map((id) => [id, 0])) } as unknown as CloseState;
    picture(s, ctx);
    return s;
  },

  act(s, a, ctx) {
    if (s.step === "end") return;
    if (a.by === "gone") {
      delete s.scores[a.id];
      s.got = s.got.filter((g) => g.id !== a.id);
      if (s.step === "look") check(s, ctx);
      return;
    }
    if (a.by === "clock" || (a.by === "host" && a.type === "next")) return s.step === "cat" ? look(s, ctx) : s.step === "look" ? zoom(s, ctx) : picture(s, ctx);
    if (a.by !== "player" || s.step !== "look" || s.got.some((g) => g.id === a.id)) return;
    if (a.type === "skip") {
      if (!s.skipped.includes(a.id)) s.skipped.push(a.id);
      return check(s, ctx);
    }
    const text = a.type === "guess" ? cleanText(a.data, 40) : "";
    if (!text) return;
    const how = judge(text, it(s).answers);
    if (how !== "yes") {
      // Someone with a new idea is still looking.
      s.skipped = s.skipped.filter((id) => id !== a.id);
      s.said[a.id] = { text, close: how === "close" };
      return;
    }
    if (!s.got.length) ctx.blink();
    s.got.push({ id: a.id, level: s.level });
    s.scores[a.id] = (s.scores[a.id] ?? 0) + points(s.level);
    check(s, ctx);
  },

  tv(s, ctx) {
    const p = it(s), shown = s.step === "shown";
    return {
      step: s.step, n: s.n, of: s.of, cat: p.cat, photo: s.photo, level: s.level, hints: p.hints.slice(0, s.level), points: points(s.level), players: ctx.players, got: s.got, skipped: s.skipped,
      // A near miss would give it away.
      said: Object.fromEntries(Object.entries(s.said).map(([id, x]) => [id, x.close ? "So close!" : x.text])), scores: s.scores,
      name: shown ? p.name : null, at: shown ? p.at : null, unused: shown && s.level < p.hints.length ? { n: s.level + 1, text: p.hints[s.level] } : null,
    };
  },

  phone(s, id) {
    const mine = s.got.find((g) => g.id === id), p = it(s);
    return {
      step: s.step, n: s.n, cat: p.cat, photo: s.photo, level: s.level, hint: s.level ? p.hints[s.level - 1] : null, points: points(s.level), got: mine ? points(mine.level) : 0, first: s.got[0]?.id === id,
      skipped: s.skipped.includes(id), last: s.said[id] ?? null, name: s.step === "shown" ? p.name : null, score: s.scores[id] ?? 0,
      place: 1 + Object.values(s.scores).filter((n) => n > (s.scores[id] ?? 0)).length,
    };
  },
};
export default close;
