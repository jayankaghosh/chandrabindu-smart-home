import { buzzer, cardCues, claps, later, tune, whoosh, type Sounds } from "../notes.ts";

/** Bright and quick: a bell for every word, a hooter for a slip. */
const sounds: Sounds = {
  join: tune("t", 74, "0 7", 0.07),
  start: tune("t", 67, "0 0 7 7 12", 0.09, 0.16),
  win: [...tune("t", 67, "0 4 7 12 16 12", 0.1, 0.18), ...later(claps(), 0.5)],
  kit: { turn: tune("t", 67, "0 4", 0.12), go: tune("t", 74, "0 0 12", 0.12, 0.16), got: tune("t", 79, "0 7", 0.06, 0.17), skip: whoosh(1400, 500, 0.2), slip: buzzer(160), time: [["w", 330, 300, 0.7, 0.12], ["w", 415, 380, 0.7, 0.08]] },
  tick: (v) => (v.step === "play" ? 10 : 0),
  music: () => 0.5,
  on: cardCues,
};
export default sounds;
