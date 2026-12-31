import { claps, click, deckCues, later, pop, tune, type Sounds } from "../notes.ts";

/** A radio show with a very bad doctor. */
const sounds: Sounds = {
  join: tune("s", 76, "0 4", 0.09),
  start: tune("s", 64, "7 12 11 7 4 0+12", 0.12, 0.16),
  win: [...tune("s", 64, "0 4 7 9 12 . 12", 0.11, 0.17), ...later(claps(), 0.6)],
  kit: { deal: [["s", 440, 440, 0.18, 0.09], ["s", 480, 480, 0.18, 0.09], ["s", 440, 440, 0.18, 0.09, 0.26], ["s", 480, 480, 0.18, 0.09, 0.26]], card: pop(380), flip: tune("s", 64, "0 4 7", 0.08), tap: click(1300), show: [...tune("s", 64, "0 4+7 12+16", 0.12, 0.17), ...later(claps(14, 0.8), 0.35)] },
  tick: (v) => (v.step === "play" ? 10 : v.step === "vote" ? 5 : 0),
  on: deckCues,
};
export default sounds;
