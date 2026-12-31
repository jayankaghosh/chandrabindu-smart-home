import { claps, click, differs, later, more, tune, type Sounds } from "../notes.ts";

/** The clock is heard the whole time, and it can end with a bang. */
const sounds: Sounds = {
  join: [["q", 880, 880, 0.06, 0.05], ["q", 880, 880, 0.06, 0.05, 0.1]],
  start: [["w", 110, 440, 0.7, 0.08], ["q", 990, 990, 0.09, 0.06, 0.75]],
  win: null,
  kit: {
    arm: [["q", 740, 740, 0.08, 0.06], ["q", 990, 990, 0.08, 0.06, 0.12], ["q", 1320, 1320, 0.16, 0.06, 0.24]],
    zap: [["w", 90, 60, 0.4, 0.14], ["n", 3000, 700, 0.35, 0.2]], solved: tune("q", 72, "0 7", 0.09, 0.06), press: click(700, 0.09),
    safe: [["w", 440, 90, 0.5, 0.07], ...later(tune("t", 64, "0 4 7 12 16", 0.1, 0.16), 0.5), ...later(claps(), 0.9)],
    boom: [["s", 120, 28, 1.6, 0.6], ["n", 900, 60, 1.5, 0.55], ["n", 3000, 200, 0.5, 0.3], ["w", 70, 30, 1.1, 0.2]],
  },
  tick: (v) => (v.step === "live" ? 999 : 0),
  music: () => 0.5,
  on(v, was) {
    if (v.step !== was.step) return v.step === "live" ? ["arm"] : v.step === "safe" ? ["safe"] : v.step === "boom" ? ["boom"] : [];
    return v.hurt > was.hurt ? ["zap"] : more(v.solved, was.solved) ? ["solved"] : differs([v.cut, v.pressed, v.lit, v.at], [was.cut, was.pressed, was.lit, was.at]) ? ["press"] : [];
  },
};
export default sounds;
