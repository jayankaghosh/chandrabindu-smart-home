import { claps, differs, later, thud, tune, type Sounds } from "../notes.ts";

/** Each floor sounds a little higher than the one under it. */
const sounds: Sounds = {
  join: thud(220, 0.22),
  start: [...thud(120), ...later(thud(150), 0.18), ...later(thud(190), 0.36), ...later(tune("s", 72, "0 7", 0.1), 0.55)],
  win: [...tune("t", 60, "0 4 7 12 16 19 24", 0.09, 0.16), ...later(claps(), 0.5)],
  kit: { drop: [...thud(170, 0.32), ["t", 262, 262, 0.18, 0.1]], perfect: [...thud(170, 0.3), ...tune("s", 72, "0 7 12", 0.06, 0.15)], miss: [["s", 900, 90, 0.9, 0.16], ...later(thud(70, 0.45), 0.85)], turn: tune("t", 67, "0 5", 0.12), go: tune("t", 72, "0 0 7", 0.12) },
  on(v, was) {
    if (v.step !== was.step) return v.step === "build" ? ["go"] : v.ended && differs(v.ended, was.ended) ? [v.ended.slept ? "turn" : "miss"] : [];
    return v.now && was.now && v.now.id === was.now.id && v.now.floors > was.now.floors ? [[v.cut?.exact ? "perfect" : "drop", 0, Math.min(24, v.now.floors)]] : [];
  },
};
export default sounds;
