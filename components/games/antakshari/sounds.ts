import { claps, click, drums, later, more, tune, type Sounds } from "../notes.ts";

/** A harmonium that says when to sing, then keeps quiet. */
const sounds: Sounds = {
  join: tune("w", 62, "0+7", 0.18, 0.06),
  start: tune("w", 62, "0 2 4 7 . 9 12", 0.12, 0.07),
  win: [...tune("w", 62, "0+4+7 5+9+12 7+11+14 12+16+19", 0.2, 0.1), ...later(claps(34, 1.8), 0.6)],
  kit: { round: tune("w", 62, "0 4 7", 0.13, 0.07), go: tune("w", 69, "0+7", 0.35, 0.07), buzz: [["q", 660, 660, 0.3, 0.09]], judge: drums(10, 0.6), tap: click(1200), yes: [...tune("w", 62, "0 4 7 12", 0.09, 0.07), ...claps(18, 1)], no: tune("w", 50, "4 3 2 1", 0.17, 0.08) },
  tick: (v) => (v.step === "sing" || v.step === "letter" ? 5 : 0),
  music: (v) => (["letter", "sing", "judge"].includes(v.step) ? 0 : 1),
  on(v, was) {
    if (v.step !== was.step) return v.step === "intro" ? ["round"] : v.step === "sing" ? ["go"] : v.step === "judge" ? [was.up === -1 ? "buzz" : "judge"] : v.step === "result" ? [v.result?.points ? "yes" : "no"] : [];
    return more(v.voted, was.voted) ? ["tap"] : [];
  },
};
export default sounds;
