import { claps, differs, later, rattle, thud, tune, type Cue, type Sounds } from "../notes.ts";

/** Dice on a board, and a hop for every square. */
const HOP = 0.14, ROLL = 0.65;
const sounds: Sounds = {
  join: thud(300, 0.18),
  start: [...rattle(9, 0.55, 1200), ...later(tune("t", 67, "0 4 7", 0.1), 0.6)],
  win: [...tune("t", 67, "0 0 0 4 7 . 4 7", 0.12, 0.18), ...later(claps(34, 1.8), 0.7)],
  kit: { roll: [...rattle(8, 0.5, 1100), ...later(thud(220, 0.22), 0.55)], hop: [["t", 520, 700, 0.06, 0.1]], hit: [["w", 700, 120, 0.45, 0.1], ...later(thud(110), 0.3)], home: tune("t", 72, "0 4 7 12", 0.09, 0.18), stuck: tune("t", 55, "3 0", 0.18, 0.14), six: tune("t", 79, "0 7", 0.07) },
  tick: (v) => (v.step === "roll" || (v.step === "move" && !v.only) ? 5 : 0),
  on(v, was) {
    const cues: Cue[] = [];
    if (v.rolls !== was.rolls) cues.push("roll");
    if (v.note && (v.note !== was.note || v.rolls !== was.rolls)) cues.push(["stuck", ROLL]);
    else if (v.rolls !== was.rolls && v.dice === 6) cues.push(["six", ROLL]);
    const m = v.moved;
    if (m && differs(m, was.moved)) {
      const steps = m.from === null ? 1 : m.to - m.from, after = steps * HOP;
      for (let i = 0; i < steps; i++) cues.push(["hop", i * HOP, i]);
      if (m.hit.length) cues.push(["hit", after]);
      if (m.home) cues.push(["home", after]);
    }
    return cues;
  },
};
export default sounds;
