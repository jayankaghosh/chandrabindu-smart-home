// Fake it: a strange but true question. Everyone puts in a believable lie, their own or one from the house, then looks for the truth
// among them. Two for finding it, one for everyone your lie fools.
import { fresh, type Ctx, type Game } from "./engine.ts";
import { give, party, settle, standing, type Party } from "./party.ts";
import { judge } from "./words.ts";
import { ADULT, FIBS, type Fib } from "./fibCards.ts";

const ROUNDS = 5, WRITE = 75_000, VOTE = 45_000, SHOW = 14_000, LONG = 40, LEAST = 4;
interface Option { text: string; by: string[]; true?: boolean }
export interface FibState extends Party { step: "write" | "vote" | "show" | "end"; list: Fib[]; n: number; ready: Record<string, string[]>; lies: Record<string, string>; hit: string[]; options: Option[]; votes: Record<string, number>; got: Record<string, number> }

const tidy = (t: unknown) => (typeof t === "string" ? [...t.normalize("NFKC").replace(/[\s\p{C}]+/gu, " ").trim()].slice(0, LONG).join("").trim() : "");
const same = (a: string, b: string) => a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") === b.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
function ask(s: FibState, ctx: Ctx, n: number): void {
  s.n = n;
  if (n >= s.list.length) { s.step = "end"; return settle(s, ctx); }
  s.step = "write";
  s.lies = {};
  s.hit = [];
  s.votes = {};
  s.got = {};
  s.options = [];
  // Everyone gets two of the house's lies to choose from, not all the same two.
  s.ready = Object.fromEntries(ctx.players.map((id) => [id, ctx.shuffle(s.list[n].lies).slice(0, 2)]));
  ctx.after(WRITE, "write");
}
function vote(s: FibState, ctx: Ctx): void {
  const it = s.list[s.n], all: Option[] = [{ text: it.a, by: [], true: true }];
  const add = (text: string, by?: string) => {
    const o = all.find((x) => same(x.text, text));
    if (o) { if (by) o.by.push(by); } else all.push({ text, by: by ? [by] : [] });
  };
  for (const [id, t] of Object.entries(s.lies)) add(t, id);
  for (const t of ctx.shuffle(it.lies)) if (all.length < LEAST) add(t);
  // All dressed the same, or the house's own spelling would give the truth away.
  s.options = ctx.shuffle(all).map((o) => ({ ...o, text: o.text[0].toUpperCase() + o.text.slice(1) }));
  s.step = "vote";
  ctx.after(VOTE, "vote");
}
function show(s: FibState, ctx: Ctx): void {
  s.step = "show";
  for (const [id, i] of Object.entries(s.votes)) {
    const o = s.options[i];
    if (o.true) s.got[id] = (s.got[id] ?? 0) + 2;
    for (const by of o.by) if (by !== id) s.got[by] = (s.got[by] ?? 0) + 1;
  }
  for (const [id, n] of Object.entries(s.got)) give(s, id, n);
  ctx.after(SHOW, "show");
}
const fib: Game<FibState> = {
  start(ctx, last, how) {
    const base = party(how, last);
    const s: FibState = { ...base, step: "write", list: fresh(ctx, base.adult ? ADULT : FIBS, ROUNDS, (f) => f.q), n: 0, ready: {}, lies: {}, hit: [], options: [], votes: {}, got: {} };
    ask(s, ctx, 0);
    return s;
  },
  act(s, a, ctx) {
    if (s.step === "end") return;
    const on = a.by === "clock" || (a.by === "host" && a.type === "next");
    if (a.by === "gone") {
      delete s.lies[a.id];
      delete s.votes[a.id];
      for (const o of s.options) o.by = o.by.filter((x) => x !== a.id);
    }
    if (s.step === "write") {
      if (a.by === "player" && a.type === "lie") {
        const t = tidy(a.data), it = s.list[s.n];
        if (!t || !/[\p{L}\p{N}]/u.test(t)) return;
        // They know it. They can't give it away, so they are asked for something else.
        if (same(t, it.a) || judge(t, [it.a]) === "yes") { if (!s.hit.includes(a.id)) s.hit.push(a.id); return; }
        s.hit = s.hit.filter((x) => x !== a.id);
        s.lies[a.id] = t;
      }
      if (on || Object.keys(s.lies).length >= ctx.players.length) vote(s, ctx);
    } else if (s.step === "vote") {
      if (a.by === "player" && a.type === "vote" && Number.isInteger(a.data) && s.options[a.data as number] && !s.options[a.data as number].by.includes(a.id)) s.votes[a.id] = a.data as number;
      if (on || Object.keys(s.votes).length >= ctx.players.length) show(s, ctx);
    } else if (on) ask(s, ctx, s.n + 1);
  },
  tv(s, ctx) {
    const open = s.step === "show";
    return { step: s.step, n: s.n + 1, of: s.list.length, q: s.list[s.n]?.q, wrote: Object.keys(s.lies), voted: Object.keys(s.votes), options: s.options.map((o, i) => (open ? { text: o.text, by: o.by, true: !!o.true, votes: Object.keys(s.votes).filter((id) => s.votes[id] === i) } : { text: o.text })), got: open ? s.got : {}, table: standing(s, ctx), pay: s.pay };
  },
  phone(s, id) {
    const open = s.step === "show";
    return { step: s.step, q: s.list[s.n]?.q, ready: s.ready[id] ?? [], lie: s.lies[id] ?? null, hit: s.hit.includes(id), options: s.options.map((o) => ({ text: o.text, mine: o.by.includes(id) })), vote: s.votes[id] ?? null, truth: open ? s.options.find((o) => o.true)!.text : null, got: open ? s.got[id] ?? 0 : 0, score: s.scores[id] ?? 0, pay: s.pay };
  },
};
export default fib;
