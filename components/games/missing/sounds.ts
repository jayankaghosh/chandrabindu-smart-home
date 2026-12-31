import { claps, later, more, pop, reached, tune, whoosh, type Sounds } from "../notes.ts";

/** A music box, and a cloth over it. */
const sounds: Sounds = {
  join: tune("s", 84, "0 4", 0.07),
  start: tune("s", 79, "0 4 7 4 9 7", 0.11, 0.14),
  win: [...tune("s", 79, "0 4 7 12 . 7 12", 0.11, 0.16), ...later(claps(), 0.5)],
  kit: { look: tune("s", 84, "7 4 0", 0.09), cover: whoosh(1600, 300, 0.7, 0.16), lift: [...whoosh(300, 1800, 0.6, 0.14), ...later(tune("s", 72, "0 6", 0.14), 0.45)], tap: pop(520, 0.1), right: tune("s", 79, "0 4 7 12", 0.08, 0.15), wrong: tune("s", 62, "4 3 2", 0.17, 0.15) },
  tick: (v) => (v.step === "look" || v.step === "ask" ? 5 : 0),
  on(v, was) {
    const step = reached(v, was);
    if (step) return step === "look" ? ["look"] : step === "cover" ? ["cover"] : step === "ask" ? ["lift"] : step === "shown" ? [Object.values(v.said).some((x: any) => x.got) ? "right" : "wrong"] : [];
    return more(v.done, was.done) ? ["tap"] : [];
  },
};
export default sounds;
