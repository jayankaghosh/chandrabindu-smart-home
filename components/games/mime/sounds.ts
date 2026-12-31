import { cardCues, claps, later, thud, tune, whoosh, type Sounds } from "../notes.ts";

/** A theatre: knocks before the curtain, and a gong at the end. */
const sounds: Sounds = {
  join: thud(240, 0.2),
  start: [...thud(150), ...later(thud(150), 0.28), ...later(thud(150), 0.56), ...later(whoosh(300, 1200, 0.8), 0.8)],
  win: [...tune("w", 58, "0 5 9 12", 0.13, 0.09), ...later(claps(40, 2.2, 0.15), 0.4)],
  kit: { turn: [...thud(150, 0.25), ...later(thud(150, 0.25), 0.2)], go: whoosh(300, 1500, 0.6, 0.16), got: [...tune("s", 74, "0 4", 0.07, 0.16), ...claps(8, 0.4)], skip: whoosh(1600, 500, 0.2), time: [["s", 196, 190, 1.8, 0.28], ["s", 293, 288, 1.4, 0.12], ["s", 523, 515, 0.8, 0.06]] },
  tick: (v) => (v.step === "play" ? 10 : 0),
  on: cardCues,
};
export default sounds;
