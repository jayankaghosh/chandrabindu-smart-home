import { claps, click, later, more, reached, tune, type Sounds } from "../notes.ts";

/** A parrot that has understood nothing. */
const squawk: Sounds["join"] = [["w", 900, 1500, 0.09, 0.07], ["w", 1500, 700, 0.14, 0.07, 0.1]];
const sounds: Sounds = {
  join: squawk,
  start: [...squawk, ...later(squawk, 0.32), ...later(tune("q", 67, "0 4 7", 0.09, 0.05), 0.65)],
  win: [...tune("q", 67, "0 5 4 7 12", 0.1, 0.06), ...later(squawk, 0.6), ...later(claps(), 0.5)],
  kit: { read: squawk, flip: tune("q", 67, "0 2 4 5", 0.06, 0.05), tap: click(1400), right: tune("q", 72, "0 4 7 12", 0.07, 0.06), wrong: [["w", 1200, 300, 0.6, 0.08]] },
  tick: (v) => (v.step === "pick" ? 5 : 0),
  music: () => 0.5,
  on(v, was) {
    const step = reached(v, was);
    if (step) return step === "read" ? ["read"] : step === "pick" ? ["flip"] : step === "show" ? [Object.values(v.got).some((n: any) => n > 0) ? "right" : "wrong"] : [];
    return more(v.picked, was.picked) ? ["tap"] : [];
  },
};
export default sounds;
