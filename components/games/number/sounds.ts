import { claps, differs, later, reached, tune, type Sounds } from "../notes.ts";

/** An old calculator that plays along. */
const sounds: Sounds = {
  join: tune("q", 76, "0", 0.08, 0.05),
  start: tune("q", 64, "0 2 4 5 7 12", 0.07, 0.06),
  win: [...tune("q", 72, "0 4 7 12 7 12", 0.08, 0.07), ...later(claps(), 0.4)],
  kit: { go: tune("q", 64, "0 7 12", 0.08, 0.06), near: tune("q", 71, "0 2", 0.05, 0.04), done: tune("q", 76, "0 4 7", 0.06, 0.06), show: tune("q", 60, "0+7 4+12", 0.16, 0.08) },
  tick: (v) => (v.step === "play" ? 10 : 0),
  on(v, was) {
    const step = reached(v, was);
    if (step) return step === "play" ? ["go"] : step === "show" ? ["show"] : [];
    const n = (x: any) => Object.values(x.near).filter((p: any) => p.done).length;
    return n(v) > n(was) ? ["done"] : differs(v.near, was.near) ? ["near"] : [];
  },
};
export default sounds;
