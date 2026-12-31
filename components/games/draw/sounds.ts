import { claps, differs, later, more, pop, reached, tune, whoosh, type Sounds } from "../notes.ts";

/** Wooden blocks and bubbles. */
const sounds: Sounds = {
  join: pop(500),
  start: tune("t", 72, "0 4 2 5 4 7", 0.09, 0.16),
  win: [...tune("t", 72, "0 4 7 4 7 12", 0.11, 0.18), ...later(claps(), 0.5)],
  kit: { turn: tune("t", 67, "0 5", 0.1), go: [...whoosh(800, 3000, 0.25), ...later(pop(600), 0.2)], guess: pop(340, 0.09), right: tune("t", 76, "0 4 7", 0.07, 0.17), show: tune("t", 72, "7 4 0+12", 0.12, 0.16) },
  tick: (v) => (v.step === "draw" ? 10 : v.step === "pick" ? 5 : 0),
  on(v, was) {
    const step = reached(v, was, "turn");
    if (step) return step === "pick" ? ["turn"] : step === "draw" ? ["go"] : step === "shown" && !v.left ? ["show"] : [];
    return more(v.got, was.got) ? ["right"] : v.guesses.length && differs(v.guesses.at(-1), was.guesses.at(-1)) ? ["guess"] : [];
  },
};
export default sounds;
