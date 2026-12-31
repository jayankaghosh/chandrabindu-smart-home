import { claps, click, drums, later, more, rattle, reached, tune, type Sounds } from "../notes.ts";

/** A sly little tune, and a drum roll before the truth. */
const sounds: Sounds = {
  join: tune("t", 70, "0 1", 0.09),
  start: tune("t", 58, "0 3 0 6 0 7", 0.11, 0.17),
  win: [...tune("t", 58, "0 3 7 12 15 19", 0.1, 0.17), ...later(claps(), 0.5)],
  kit: { ask: tune("t", 58, "0 3 6", 0.12, 0.16), wrote: rattle(4, 0.22, 2400, 0.06), flip: tune("t", 70, "0 1 3 6", 0.07), tap: click(1100), truth: [...drums(12, 0.7), ...later(tune("t", 70, "0+4+7 5+9+12", 0.16, 0.2), 0.7)] },
  tick: (v) => (v.step === "write" ? 10 : v.step === "vote" ? 5 : 0),
  on(v, was) {
    const step = reached(v, was);
    if (step) return step === "write" ? ["ask"] : step === "vote" ? ["flip"] : step === "show" ? ["truth"] : [];
    return more(v.wrote, was.wrote) ? ["wrote"] : more(v.voted, was.voted) ? ["tap"] : [];
  },
};
export default sounds;
