import { claps, click, drums, later, more, reached, tune, type Sounds } from "../notes.ts";

/** A courtroom: the gavel, and a public that has an opinion. */
const gavel: Sounds["join"] = [["t", 420, 160, 0.09, 0.35], ["n", 1200, 400, 0.06, 0.25]];
const sounds: Sounds = {
  join: gavel,
  start: [...gavel, ...later(gavel, 0.22), ...later(gavel, 0.44)],
  win: [...tune("t", 55, "0+4+7 . 5+9+12 7+11+14 12+16", 0.16, 0.2), ...later(claps(40, 2.2), 0.6)],
  kit: { call: tune("t", 60, "0 7", 0.14), gavel, fact: tune("t", 72, "0 3 6", 0.08, 0.16), vote: drums(), tap: click(1000), cheer: claps(40, 2.2, 0.16), clap: claps(12, 1), boo: [["w", 150, 105, 1.1, 0.1], ["w", 157, 98, 1.1, 0.08]] },
  tick: (v) => (v.step === "vote" || (v.step === "speak" && v.part === 3) ? 5 : 0),
  music: () => 0.5,
  on(v, was) {
    const step = reached(v, was, "turn");
    if (step) return step === "choose" ? ["call"] : step === "speak" ? ["gavel"] : step === "vote" ? ["vote"] : step === "show" ? [v.got >= 7 ? "cheer" : v.got < 4 ? "boo" : "clap"] : [];
    return more(v.facts, was.facts) ? ["fact"] : more(v.voted, was.voted) ? ["tap"] : [];
  },
};
export default sounds;
