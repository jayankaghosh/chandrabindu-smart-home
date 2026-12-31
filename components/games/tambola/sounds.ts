import { buzzer, claps, differs, later, more, rattle, tune, type Sounds } from "../notes.ts";

/** A fairground: the drum rolls, and a prize is a brass band. */
const sounds: Sounds = {
  join: tune("q", 67, "0 4", 0.08, 0.05),
  start: tune("q", 60, "0 4 7 12 7 12", 0.11, 0.06),
  win: [...tune("q", 60, "0+4+7 . 0+4+7 5+9+12 4+7+12", 0.16, 0.12), ...later(claps(34, 1.8), 0.6)],
  kit: { ball: rattle(6, 0.3, 700, 0.09), prize: [...tune("q", 64, "0 4 7 12", 0.09, 0.07), ...claps(16, 0.9)], wrong: buzzer(140) },
  music: () => 0.5,
  on: (v, was) => [...(more(v.called, was.called) ? ["ball"] : []), ...(v.claim && differs(v.claim, was.claim) ? [v.claim.ok ? "prize" : "wrong"] : [])],
};
export default sounds;
