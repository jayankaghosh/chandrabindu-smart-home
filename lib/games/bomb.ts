// Defuse the bomb: one player sees it (on the TV) and has the cutters, the others have the manual. Three things to solve.
import { COLUMNS, LABELS, LAMPS, PAGES, rightDial, rightWire, WIRES, type Lamp, type Page, type Wire } from "./bombManual.ts";
import type { Ctx, Game } from "./engine.ts";

const READY = 25_000, MISTAKES = 3;
/** The next one is shorter each time a bomb is beaten. */
const TIME = [240, 200, 165, 140, 120];

export interface BombState {
  step: "ready" | "live" | "safe" | "boom";
  level: number;
  defuser: string;
  experts: string[];
  serial: string;
  wires: Wire[];
  cut: number[];
  pictures: string[];
  pressed: string[];
  lamp: { lamp: Lamp; blinks: boolean; label: string };
  solved: Page[];
  mistakes: number;
  why: "time" | "mistakes" | "left" | null;
  /** Counts everything that went wrong, so a screen can shake once for each. */
  hurt: number;
  began: number;
  took: number;
  beaten: number;
}

const pick = <T>(ctx: Ctx, list: readonly T[]): T => list[Math.floor(ctx.random() * list.length)];

function build(ctx: Ctx, level: number) {
  const column = pick(ctx, COLUMNS), count = Math.min(5, 3 + Math.floor(ctx.random() * (level ? 3 : 2)));
  return {
    serial: `${Array.from({ length: 3 }, () => pick(ctx, [..."ABCDEFGHJKLMNPRSTUVWXYZ"])).join("")} ${Math.floor(ctx.random() * 10)}`,
    wires: Array.from({ length: count }, () => pick(ctx, WIRES)),
    pictures: ctx.shuffle(column).slice(0, 4),
    lamp: { lamp: pick(ctx, LAMPS), blinks: ctx.random() < 0.5, label: pick(ctx, LABELS) },
  };
}

/** Which pages of the manual this expert holds: shared out, so that everyone is needed. */
export function pagesOf(s: BombState, id: string): Page[] {
  const i = s.experts.indexOf(id), n = s.experts.length;
  return i < 0 ? [] : n < 3 ? PAGES.filter((_, p) => p % n === i) : [PAGES[i % 3]];
}
/** The order to press the pictures in. */
export const order = (pictures: string[]) => COLUMNS.find((c) => pictures.every((p) => c.includes(p)))!.filter((p) => pictures.includes(p));

function over(s: BombState, ctx: Ctx, step: "safe" | "boom", why: BombState["why"] = null): void {
  s.step = step;
  s.why = why;
  s.took = ctx.now() - s.began;
  if (step === "safe") s.beaten++;
  ctx.blink();
  ctx.finish();
}
function solve(s: BombState, page: Page, ctx: Ctx): void {
  s.solved.push(page);
  if (s.solved.length === PAGES.length) over(s, ctx, "safe");
}
function mistake(s: BombState, ctx: Ctx): void {
  s.mistakes++;
  s.hurt++;
  if (s.mistakes >= MISTAKES) over(s, ctx, "boom", "mistakes");
  else ctx.blink();
}
function light(s: BombState, ctx: Ctx): void {
  s.step = "live";
  s.began = ctx.now();
  ctx.after((TIME[s.level] ?? TIME.at(-1)!) * 1000, "boom");
}

const bomb: Game<BombState> = {
  start(ctx, last) {
    const level = last ? Math.min(TIME.length - 1, last.level + (last.step === "safe" ? 1 : 0)) : 0;
    // The cutters go round the table.
    const i = last ? ctx.players.indexOf(last.defuser) : Math.floor(ctx.random() * ctx.players.length) - 1;
    const defuser = ctx.players[(i + 1) % ctx.players.length];
    ctx.after(READY, "light");
    return {
      step: "ready", level, defuser, experts: ctx.players.filter((p) => p !== defuser), ...build(ctx, level),
      cut: [], pressed: [], solved: [], mistakes: 0, why: null, hurt: 0, began: 0, took: 0, beaten: last?.beaten ?? 0,
    };
  },

  act(s, a, ctx) {
    if (s.step === "safe" || s.step === "boom") return;
    if (a.by === "back") { s.began += a.ms; return; }
    if (a.by === "gone") {
      s.experts = s.experts.filter((x) => x !== a.id);
      if (a.id === s.defuser || !s.experts.length) over(s, ctx, "boom", "left");
      return;
    }
    if (a.by === "come") return;
    if (a.by === "clock") return a.type === "light" ? light(s, ctx) : over(s, ctx, "boom", "time");
    if (s.step === "ready") {
      if (a.type === "light" && (a.by === "host" || (a.by === "player" && a.id === s.defuser))) light(s, ctx);
      return;
    }
    if (a.by !== "player" || a.id !== s.defuser) return;
    if (a.type === "cut" && !s.solved.includes("wires")) {
      const i = Number(a.data);
      if (!Number.isInteger(i) || i < 0 || i >= s.wires.length || s.cut.includes(i)) return;
      s.cut.push(i);
      if (i === rightWire(s.wires, s.serial)) solve(s, "wires", ctx);
      else mistake(s, ctx);
    } else if (a.type === "press" && !s.solved.includes("pictures")) {
      const p = String(a.data);
      if (!s.pictures.includes(p) || s.pressed.includes(p)) return;
      if (order(s.pictures)[s.pressed.length] !== p) return mistake(s, ctx);
      s.pressed.push(p);
      if (s.pressed.length === 4) solve(s, "pictures", ctx);
    } else if (a.type === "dial" && !s.solved.includes("lamp")) {
      const n = Number(a.data);
      if (!Number.isInteger(n) || n < 1 || n > 6) return;
      if (n === rightDial(s.lamp)) solve(s, "lamp", ctx);
      else mistake(s, ctx);
    }
  },

  tv: (s) => ({
    ...s, answer: s.step === "boom" ? { wire: rightWire(s.wires, s.serial), dial: rightDial(s.lamp) } : null,
    pages: Object.fromEntries(s.experts.map((id) => [id, pagesOf(s, id)])), seconds: TIME[s.level],
  }),

  phone(s, id) {
    const all = { step: s.step, defuser: s.defuser, mine: s.defuser === id, solved: s.solved, mistakes: s.mistakes, hurt: s.hurt, why: s.why, took: s.took };
    return s.defuser === id ? { ...all, wires: s.wires, cut: s.cut, pictures: s.pictures, pressed: s.pressed } : { ...all, pages: pagesOf(s, id) };
  },
};
export default bomb;
