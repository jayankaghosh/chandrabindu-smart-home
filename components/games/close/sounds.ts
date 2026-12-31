import { claps, click, differs, later, more, reached, tune, type Sounds } from "../notes.ts";

/** A magnifying glass going in and out. */
const sounds: Sounds = {
  join: tune("s", 79, "0 7", 0.06),
  start: [["s", 300, 1200, 0.5, 0.12], ...later(tune("s", 79, "0 7 12", 0.1), 0.45)],
  win: [...tune("s", 74, "0 4 7 11 12", 0.12, 0.16), ...later(claps(), 0.5)],
  kit: { cat: tune("s", 67, "0 4", 0.12), look: [["s", 1100, 420, 0.4, 0.1]], zoom: [["s", 420, 760, 0.3, 0.12], ["n", 700, 1800, 0.3, 0.06]], right: tune("s", 81, "0 4 7", 0.07, 0.15), wrong: [["s", 260, 190, 0.18, 0.13]], tap: click(1300), show: tune("s", 74, "0+4+7 5+9+12", 0.18, 0.18) },
  tick: (v) => (v.step === "look" ? 5 : 0),
  on(v, was) {
    const step = reached(v, was);
    if (step) return step === "cat" ? ["cat"] : step === "look" ? ["look"] : step === "shown" ? ["show"] : [];
    if (v.level > was.level) return ["zoom"];
    return more(v.got, was.got) ? ["right"] : more(v.skipped, was.skipped) ? ["tap"] : v.step === "look" && differs(v.said, was.said) ? ["wrong"] : [];
  },
};
export default sounds;
