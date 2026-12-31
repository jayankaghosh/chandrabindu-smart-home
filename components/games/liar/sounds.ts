import { click, drums, later, more, tune, type Sounds } from "../notes.ts";

/** A spy film: low plucked notes and a rising question. */
const sounds: Sounds = {
  join: tune("t", 52, "0 7", 0.08),
  start: tune("t", 45, "0 3 6 7 . 12", 0.13, 0.16),
  win: tune("t", 57, "0 3 7 12 10 12", 0.13, 0.16),
  kit: { tap: click(900), turn: tune("t", 57, "0 7", 0.1), argue: tune("w", 45, "0+3 6+9", 0.18, 0.09), vote: tune("t", 50, "0 1 0 1", 0.12, 0.14), caught: [...drums(), ...later(tune("w", 45, "0+6", 0.6, 0.12), 0.9)] },
  tick: (v) => (v.step === "clue" || v.step === "vote" || v.step === "guess" ? 5 : 0),
  on(v, was) {
    if (v.step !== was.step) return v.step === "clue" ? ["turn"] : v.step === "argue" ? ["argue"] : v.step === "vote" ? ["vote"] : v.step === "guess" ? ["caught"] : [];
    return v.speaker !== was.speaker ? ["turn"] : more(v.voted, was.voted) || more(v.seen, was.seen) ? ["tap"] : [];
  },
};
export default sounds;
