import { buzzer, claps, drums, later, tune, type Sounds } from "../notes.ts";

/** A quiz stage: the answer goes up or down, like the number. */
const sounds: Sounds = {
  join: tune("w", 60, "0+7", 0.12, 0.07),
  start: [...drums(), ...later(tune("w", 57, "0+3+7", 0.4, 0.12), 0.9)],
  win: [...tune("w", 60, "0 4 7 0+12", 0.12, 0.1), ...later(claps(), 0.4)],
  kit: { ready: tune("s", 69, "0 7", 0.09), higher: [["w", 260, 720, 0.4, 0.09]], lower: [["w", 620, 190, 0.4, 0.09]], time: buzzer(120, 0.35) },
  tick: (v) => (v.step === "guess" ? 10 : v.step === "pick" ? 5 : 0),
  on(v, was) {
    const ready = (x: any) => x.players.filter((p: any) => p.ready).length;
    if (v.count > was.count) return v.said.say === "found" ? [] : [v.said.say];
    return v.slept && v.turn !== was.turn ? ["time"] : ready(v) > ready(was) ? ["ready"] : [];
  },
};
export default sounds;
