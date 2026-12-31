import { claps, click, later, more, reached, tune, whoosh, type Sounds } from "../notes.ts";

/** Out in the garden: a whistle to run, and a shutter for every photo. */
const sounds: Sounds = {
  join: tune("s", 76, "0 5", 0.07),
  start: tune("s", 72, "0 4 7 4 12", 0.1, 0.14),
  win: [...tune("s", 72, "0 4 7 12 16", 0.12, 0.16), ...later(claps(), 0.5)],
  kit: { go: [["s", 2100, 2500, 0.14, 0.12], ["s", 2100, 2700, 0.32, 0.14, 0.18]], shutter: [["n", 3500, 1800, 0.03, 0.25], ["n", 2200, 900, 0.05, 0.22, 0.09]], flip: whoosh(500, 2400, 0.3), tap: click(1500), show: tune("s", 72, "0 4 7+12", 0.12, 0.16) },
  tick: (v) => (v.step === "hunt" ? 10 : v.step === "vote" ? 5 : 0),
  on(v, was) {
    const step = reached(v, was, "round");
    if (step) return step === "hunt" ? ["go"] : step === "vote" ? ["flip"] : step === "result" ? ["show"] : [];
    return more(v.sent, was.sent) ? ["shutter"] : more(v.voted, was.voted) ? ["tap"] : [];
  },
};
export default sounds;
