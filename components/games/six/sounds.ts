import { claps, differs, later, rattle, thud, tune, whoosh, type Cue, type Sounds } from "../notes.ts";

/** A stadium: bat on ball at the very moment the picture shows it. */
const cheer: Sounds["join"] = [["n", 700, 1500, 1.7, 0.2], ...claps(30, 1.7, 0.13)];
const bat = (loud: number): Sounds["join"] => [["t", 900, 260, 0.07, loud], ["n", 1800, 600, 0.05, loud]];
const sounds: Sounds = {
  join: bat(0.18),
  start: [["s", 2300, 2600, 0.35, 0.1], ...later(cheer, 0.3)],
  win: [...tune("t", 65, "0 0 0 5 . 0 5 9", 0.11, 0.2), ...later(cheer, 0.7)],
  kit: {
    run: Array.from({ length: 5 }, (_, i) => later(thud(90, 0.1), i * 0.13)).flat(), gold: tune("s", 84, "0 4 7", 0.06, 0.1),
    six: [...bat(0.45), ...later(cheer, 0.25)], four: [...bat(0.36), ...later(claps(22, 1.1), 0.3)], hit: bat(0.24), edge: [["t", 1600, 1200, 0.04, 0.14]], missed: whoosh(600, 1500, 0.16, 0.12),
    bowled: [...rattle(5, 0.16, 700, 0.3), ...later([["n", 700, 300, 1, 0.13]], 0.25)], caught: [...bat(0.24), ...later(thud(200, 0.2), 0.9), ...later([["n", 700, 300, 1, 0.13]], 1)], wide: [["s", 2300, 2500, 0.3, 0.1]], next: tune("t", 60, "0 5", 0.12),
  },
  on(v, was, now) {
    const cues: Cue[] = [], in_ = (at: number) => Math.max(0, (at - now) / 1000);
    if (v.step === "next" && was.step !== "next") cues.push("next");
    if (v.ball && v.ball.t0 !== was.ball?.t0) { cues.push(["run", Math.max(0, in_(v.ball.t0) - 0.65)]); if (v.ball.gold) cues.push("gold"); }
    const h = v.hit;
    if (h && differs(h, was.hit)) {
      const name = h.out ?? (h.how === "two" || h.how === "one" || h.how === "stopped" ? "hit" : h.how);
      if (name !== "left") cues.push([name, in_(h.at)]);
    }
    return cues;
  },
};
export default sounds;
