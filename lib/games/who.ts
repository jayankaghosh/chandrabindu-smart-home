// Who am I?: everyone sees who you are except you. Ask a question that can be answered with yes or no, out loud; the others answer in character
// and one of them taps it. A yes lets you ask again, a no passes the turn. Whoever works themselves out first gets the most.
import { fresh, levelOf, type Ctx, type Game, type Level } from "./engine.ts";
import { give, party, settle, standing, type Party } from "./party.ts";
import { ADULT, WHO, type Who } from "./whoCards.ts";

const TURN = 60_000, SHOW = 7_000, ASKS = 3, LAPS = 10;
/** After this many turns the TV starts to help. */
const HELP = { easy: 2, hard: 4 };
export interface WhoState extends Party { step: "ask" | "found" | "end"; level: Level; order: string[]; turn: number; who: Record<string, Who>; turns: Record<string, number>; asked: number; q: number; said: { id: string; a: "yes" | "no" | "sort" } | null; found: string[] }

const left = (s: WhoState) => s.order.filter((id) => !s.found.includes(id));
function go(s: WhoState, ctx: Ctx, from: number): void {
  const open = left(s);
  // The last one never finds out in time: that is what coming last is.
  if (open.length < 2 && s.found.length + open.length > 1 || !open.length || open.every((id) => (s.turns[id] ?? 0) >= LAPS)) { s.step = "end"; return settle(s, ctx); }
  let i = from % s.order.length;
  while (s.found.includes(s.order[i])) i = (i + 1) % s.order.length;
  s.turn = i;
  s.step = "ask";
  s.asked = 0;
  s.turns[s.order[i]] = (s.turns[s.order[i]] ?? 0) + 1;
  ctx.after(TURN, "turn");
}
const who: Game<WhoState> = {
  start(ctx, last, how) {
    const base = party(how, last), level = levelOf(how, last), order = ctx.shuffle(ctx.players), cards = fresh(ctx, base.adult ? ADULT : WHO.filter((w) => level === "hard" || !w.hard), order.length, (w) => w.name);
    const s: WhoState = { ...base, step: "ask", level, order, turn: 0, who: Object.fromEntries(order.map((id, i) => [id, cards[i]])), turns: {}, asked: 0, q: 0, said: null, found: [] };
    go(s, ctx, 0);
    return s;
  },
  act(s, a, ctx) {
    if (s.step === "end") return;
    const asker = s.order[s.turn];
    if (a.by === "gone") {
      const at = s.order.indexOf(a.id);
      s.order = s.order.filter((x) => x !== a.id);
      s.found = s.found.filter((x) => x !== a.id);
      if (s.said?.id === a.id) s.said = null;
      if (a.id === asker || left(s).length < 2) return go(s, ctx, at);
      if (at < s.turn) s.turn--;
      return;
    }
    const on = a.by === "clock" || (a.by === "host" && a.type === "next");
    if (s.step === "found") { if (on) go(s, ctx, s.turn + 1); return; }
    if (on || (a.by === "player" && a.id === asker && a.type === "pass")) { s.said = null; s.q++; return go(s, ctx, s.turn + 1); }
    if (a.by !== "player" || a.id === asker) return;
    const { q, a: said } = (a.data ?? {}) as { q?: unknown; a?: unknown };
    if (q !== s.q) return;
    if (a.type === "found") {
      give(s, asker, Math.max(1, Math.min(5, ctx.players.length) - s.found.length));
      s.found.push(asker);
      s.q++;
      s.said = null;
      s.step = "found";
      ctx.after(SHOW, "found");
    } else if (a.type === "answer" && (said === "yes" || said === "no" || said === "sort")) {
      s.said = { id: asker, a: said };
      s.q++;
      if (said === "no" || ++s.asked >= ASKS) go(s, ctx, s.turn + 1);
      else ctx.after(TURN, "turn");
    }
  },
  // Everyone sees the TV, so it never shows a name before it is found.
  tv(s, ctx) {
    const asker = s.order[s.turn], over = s.step === "end", late = (s.turns[asker] ?? 0) - HELP[s.level];
    const w = s.who[asker];
    return { step: s.step, asker, said: s.said, left: ASKS - s.asked, hint: s.step !== "ask" || late <= 0 ? null : late === 1 ? w.hint : `${w.hint}. Starts with ${w.name[0]}`, names: Object.fromEntries(s.order.filter((id) => over || s.found.includes(id)).map((id) => [id, s.who[id].name])), found: s.found, table: standing(s, ctx), pay: s.pay };
  },
  phone(s, id) {
    const known = s.step === "end" || s.found.includes(id);
    return { step: s.step, asker: s.order[s.turn], mine: s.order[s.turn] === id, q: s.q, said: s.said, left: ASKS - s.asked, me: known ? s.who[id].name : null, others: s.order.filter((x) => x !== id).map((x) => ({ id: x, name: s.who[x].name, found: s.found.includes(x) })), score: s.scores[id] ?? 0, pay: s.pay };
  },
};
export default who;
