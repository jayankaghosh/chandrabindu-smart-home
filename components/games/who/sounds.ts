import { claps, differs, later, tune, type Sounds } from "../notes.ts";

/** Yes goes up, no goes down, and nobody has to read it. */
const sounds: Sounds = {
  join: tune("s", 67, "0 4 7", 0.05),
  start: tune("s", 60, "0 7 3 10 6", 0.13, 0.16),
  win: [...tune("s", 67, "0 4 7 12 7 12", 0.11, 0.18), ...later(claps(), 0.5)],
  kit: { turn: tune("s", 60, "0 6", 0.14), yes: tune("s", 76, "0 7", 0.08, 0.17), no: tune("s", 57, "5 0", 0.11, 0.18), sort: tune("s", 66, "0 1 0", 0.09, 0.15), found: [...tune("s", 72, "0 4 7 12 16", 0.08, 0.17), ...claps(20, 1.1)] },
  tick: (v) => (v.step === "ask" ? 5 : 0),
  on(v, was) {
    if (v.step !== was.step) return v.step === "found" ? ["found"] : v.step === "ask" ? ["turn"] : [];
    // A no also passes the turn on, and is the news.
    return v.said && differs([v.said, v.left], [was.said, was.left]) ? [v.said.a] : v.asker !== was.asker ? ["turn"] : [];
  },
};
export default sounds;
