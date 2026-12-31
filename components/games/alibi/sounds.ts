import { buzzer, claps, later, rattle, reached, thud, tune, type Sounds } from "../notes.ts";

/** A police station: a typewriter, a siren far away, a door that shuts. */
const sounds: Sounds = {
  join: rattle(4, 0.2, 1600, 0.1),
  start: [["s", 500, 760, 0.45, 0.08], ["s", 760, 500, 0.45, 0.08, 0.45], ["s", 500, 760, 0.45, 0.06, 0.9]],
  win: [...tune("w", 48, "0 0 3 5 . 7 12", 0.13, 0.1), ...later(claps(), 0.7)],
  kit: { turn: rattle(9, 0.6, 1600, 0.1), go: [...thud(90, 0.4), ["n", 500, 200, 0.4, 0.12]], ask: tune("w", 48, "0 1", 0.16, 0.1), buzz: buzzer(210, 0.25), show: [...rattle(9, 0.6, 1600, 0.1), ...later([["s", 1900, 1900, 0.5, 0.12]], 0.65)] },
  tick: (v) => (v.step === "tell" ? 5 : 0),
  music: () => 0.5,
  on(v, was) {
    const step = reached(v, was, "turn"), sum = (x: any) => Object.values(x.buzzes).reduce((a: number, n: any) => a + n, 0);
    if (step) return step === "ready" ? ["turn"] : step === "tell" ? ["go"] : step === "show" ? ["show"] : [];
    return sum(v) > sum(was) ? ["buzz"] : v.question && v.question !== was.question ? ["ask"] : [];
  },
};
export default sounds;
