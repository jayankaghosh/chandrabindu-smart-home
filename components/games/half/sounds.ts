import { claps, later, more, reached, thud, tune, type Sounds } from "../notes.ts";

/** A kitchen: a knife, a board, and a bell when it is ready. */
const chop: Sounds["join"] = [["n", 5000, 2200, 0.05, 0.16], ...later(thud(260, 0.3), 0.05)];
const sounds: Sounds = {
  join: chop,
  start: [...chop, ...later(chop, 0.14), ...later(chop, 0.28), ...later(tune("s", 84, "0", 0.4, 0.14), 0.5)],
  win: [...tune("s", 79, "0 4 7 12", 0.1, 0.16), ...later(claps(), 0.4)],
  kit: { chop, look: tune("s", 72, "0 5", 0.12), go: [["n", 6000, 3000, 0.3, 0.09], ["s", 2600, 3000, 0.3, 0.03]], show: [["s", 1760, 1760, 0.9, 0.16], ["s", 2640, 2640, 0.6, 0.06]] },
  tick: (v) => (v.step === "cut" ? 5 : 0),
  on(v, was) {
    const step = reached(v, was);
    if (step) return step === "look" ? ["look"] : step === "cut" ? ["go"] : step === "show" ? ["show"] : [];
    return more(v.in, was.in) ? ["chop"] : [];
  },
};
export default sounds;
