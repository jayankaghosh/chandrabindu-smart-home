// Bad translator: something famous, told by someone who understood none of it. Everyone picks what it really is; the faster, the more.
import { fresh, levelOf, type Ctx, type Game, type Level } from "./engine.ts";
import { give, party, settle, standing, type Party } from "./party.ts";
import { ADULT, LOST, type Lost } from "./lostCards.ts";

const ROUNDS = 8, READ = 6_000, PICK = 30_000, SHOW = 9_000;
export interface LostState extends Party { step: "read" | "pick" | "show" | "end"; level: Level; list: Lost[]; n: number; choices: string[]; picks: { id: string; a: string }[]; got: Record<string, number> }

function ask(s: LostState, ctx: Ctx, n: number): void {
  s.n = n;
  if (n >= s.list.length) { s.step = "end"; return settle(s, ctx); }
  const it = s.list[n];
  s.step = "read";
  s.picks = [];
  s.got = {};
  s.choices = ctx.shuffle([it.a, ...ctx.shuffle([...new Set((s.adult ? ADULT : LOST).filter((x) => x.kind === it.kind && x.a !== it.a).map((x) => x.a))]).slice(0, s.level === "hard" ? 5 : 3)]);
  ctx.after(READ, "read");
}
function show(s: LostState, ctx: Ctx): void {
  s.step = "show";
  s.picks.filter((p) => p.a === s.list[s.n].a).forEach((p, i) => { s.got[p.id] = Math.max(1, 3 - i); give(s, p.id, s.got[p.id]); });
  ctx.after(SHOW, "show");
}
const lost: Game<LostState> = {
  start(ctx, last, how) {
    const base = party(how, last);
    const s: LostState = { ...base, step: "read", level: levelOf(how, last), list: fresh(ctx, base.adult ? ADULT : LOST, ROUNDS, (x) => x.a), n: 0, choices: [], picks: [], got: {} };
    ask(s, ctx, 0);
    return s;
  },
  act(s, a, ctx) {
    if (s.step === "end") return;
    const on = a.by === "clock" || (a.by === "host" && a.type === "next");
    if (a.by === "gone") s.picks = s.picks.filter((p) => p.id !== a.id);
    if (s.step === "read") { if (on) { s.step = "pick"; ctx.after(PICK, "pick"); } }
    else if (s.step === "show") { if (on) ask(s, ctx, s.n + 1); }
    else {
      if (a.by === "player" && a.type === "pick" && s.choices.includes(String(a.data)) && !s.picks.some((p) => p.id === a.id)) s.picks.push({ id: a.id, a: String(a.data) });
      if (on || s.picks.length >= ctx.players.length) show(s, ctx);
    }
  },
  tv(s, ctx) {
    const it = s.list[s.n], open = s.step === "show";
    return { step: s.step, n: s.n + 1, of: s.list.length, kind: it?.kind, text: it?.d, choices: s.step === "read" ? [] : s.choices, picked: s.picks.map((p) => p.id), answer: open ? it.a : null, picks: open ? s.picks : [], got: open ? s.got : {}, table: standing(s, ctx), pay: s.pay };
  },
  phone(s, id) {
    const it = s.list[s.n], open = s.step === "show";
    return { step: s.step, kind: it?.kind, text: it?.d, choices: s.step === "read" ? [] : s.choices, mine: s.picks.find((p) => p.id === id)?.a ?? null, answer: open ? it.a : null, got: open ? s.got[id] ?? 0 : 0, score: s.scores[id] ?? 0, pay: s.pay };
  },
};
export default lost;
