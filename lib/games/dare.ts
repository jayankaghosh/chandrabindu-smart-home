// Truth or dare: the bottle picks, you choose, and the others say whether you did it. One swap a turn. Nothing here asks
// anyone to touch, undress, drink or call somebody who isn't playing.
import { fresh, type Ctx, type Game } from "./engine.ts";
import { give, party, settle, standing, type Party } from "./party.ts";
import { DARES, TRUTHS, type Heat } from "./dareCards.ts";

const SPIN = 5_500, CHOOSE = 30_000, DO = 120_000, SHOW = 6_000;
export interface DareState extends Party { step: "spin" | "choose" | "do" | "show" | "end"; heat: Heat; n: number; of: number; who: string; had: Record<string, number>; kind: "truth" | "dare" | null; text: string; swap: boolean; votes: Record<string, boolean>; did: boolean }
const HEATS: Heat[] = ["mild", "spicy", "wild"];

function spin(s: DareState, ctx: Ctx, n: number): void {
  s.n = n;
  if (n >= s.of) { s.step = "end"; return settle(s, ctx); }
  // It looks like luck, but nobody is left out: one of those it picked least, and not the same one again.
  const others = ctx.players.filter((id) => id !== s.who || ctx.players.length === 1), low = Math.min(...others.map((id) => s.had[id] ?? 0));
  s.who = ctx.shuffle(others.filter((id) => (s.had[id] ?? 0) === low))[0];
  s.had[s.who] = (s.had[s.who] ?? 0) + 1;
  Object.assign(s, { step: "spin", kind: null, text: "", swap: true, votes: {} });
  ctx.after(SPIN, "spin");
}
function deal(s: DareState, ctx: Ctx, kind: "truth" | "dare"): void {
  const list = (kind === "truth" ? TRUTHS : DARES)[s.heat];
  s.kind = kind;
  s.text = fresh(ctx, list, 1, (x) => x)[0].replaceAll("{x}", ctx.name(ctx.shuffle(ctx.players.filter((id) => id !== s.who))[0]));
  s.step = "do";
  s.votes = {};
  ctx.after(DO, "do");
}
function judge(s: DareState, ctx: Ctx): void {
  const v = Object.values(s.votes);
  s.did = v.filter(Boolean).length * 2 >= v.length;
  s.step = "show";
  if (s.did) give(s, s.who, s.kind === "dare" ? 2 : 1);
  ctx.after(SHOW, "show");
}
const dare: Game<DareState> = {
  start(ctx, last, how) {
    const heat = (how as { heat?: Heat } | undefined)?.heat;
    const base = party(how, last), kept = last && last.heat !== "adult" ? last.heat : "spicy";
    const s: DareState = { ...base, step: "spin", heat: base.adult ? "adult" : heat && HEATS.includes(heat) ? heat : kept, n: 0, of: Math.max(8, ctx.players.length * 2), who: "", had: {}, kind: null, text: "", swap: true, votes: {}, did: false };
    spin(s, ctx, 0);
    return s;
  },
  act(s, a, ctx) {
    if (s.step === "end") return;
    const on = a.by === "clock" || (a.by === "host" && a.type === "next"), mine = a.by === "player" && a.id === s.who;
    if (a.by === "gone") {
      delete s.votes[a.id];
      if (a.id === s.who) return spin(s, ctx, s.n);
    }
    if (s.step === "spin") { if (a.by === "clock") { s.step = "choose"; ctx.after(CHOOSE, "choose"); } }
    else if (s.step === "choose") {
      if (mine && (a.type === "truth" || a.type === "dare")) deal(s, ctx, a.type);
      else if (on) deal(s, ctx, "truth");
    } else if (s.step === "do") {
      if (mine && a.type === "swap" && s.swap && s.kind) { deal(s, ctx, s.kind); s.swap = false; return; }
      if (a.by === "player" && !mine && a.type === "vote" && typeof a.data === "boolean") s.votes[a.id] = a.data;
      if (on || Object.keys(s.votes).length >= ctx.players.length - 1) judge(s, ctx);
    } else if (on) spin(s, ctx, s.n + 1);
  },
  tv: (s, ctx) => ({ step: s.step, players: ctx.players, who: s.who, kind: s.kind, text: s.text, did: s.step === "show" ? s.did : null, voted: Object.keys(s.votes), heat: s.heat, n: s.n + 1, of: s.of, table: standing(s, ctx), pay: s.pay }),
  phone: (s, id) => ({ step: s.step, who: s.step === "spin" ? null : s.who, mine: s.step !== "spin" && id === s.who, kind: s.kind, text: s.text, swap: s.swap, vote: s.votes[id] ?? null, did: s.step === "show" ? s.did : null, score: s.scores[id] ?? 0, pay: s.pay }),
};
export default dare;
