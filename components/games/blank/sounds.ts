import { claps, deckCues, later, thud, tune, whoosh, type Sounds } from "../notes.ts";

/** Cards slapped on a bar table, and a rim shot for the winner. */
const slap: Sounds["join"] = [["n", 1900, 600, 0.07, 0.26]];
const sounds: Sounds = {
  join: slap,
  start: [...slap, ...later(slap, 0.1), ...later(slap, 0.2), ...later(tune("w", 46, "0 3 5 7", 0.12, 0.1), 0.35)],
  win: [...tune("w", 46, "0 3 5 6 7 . 12", 0.12, 0.11), ...later(claps(34, 1.8), 0.7)],
  kit: { deal: [...slap, ...later(slap, 0.1), ...later(slap, 0.2)], card: slap, flip: [...whoosh(500, 1800, 0.25), ...later(slap, 0.22)], show: [...thud(180, 0.35), ...later(thud(180, 0.35), 0.16), ["n", 6000, 5000, 0.5, 0.14, 0.34], ...later(claps(14, 0.8), 0.5)] },
  tick: (v) => (v.step === "play" ? 10 : v.step === "vote" ? 5 : 0),
  on: deckCues,
};
export default sounds;
