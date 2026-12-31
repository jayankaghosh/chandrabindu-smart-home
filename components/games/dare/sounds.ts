import { claps, click, later, more, reached, thud, tune, type Sounds } from "../notes.ts";

/** The bottle is heard going round, slower and slower, until it points at someone. */
const spin: Sounds["join"] = Array.from({ length: 22 }, (_, i) => ["t", 700, 420, 0.05, 0.12, 4 * (1 - (1 - i / 22) ** 0.5)] as Sounds["join"][number]);
const sounds: Sounds = {
  join: [["s", 1300, 1250, 0.3, 0.1], ["s", 2650, 2600, 0.2, 0.04]],
  start: [["s", 1300, 1250, 0.3, 0.1], ["s", 1560, 1500, 0.3, 0.1, 0.12], ...later(spin, 0.4)],
  win: [...tune("w", 53, "0 3 5 6 7 12", 0.12, 0.09), ...later(claps(), 0.6)],
  kit: { spin, point: tune("w", 53, "0+3+6", 0.5, 0.11), truth: tune("s", 65, "0 4 7 11", 0.11, 0.15), dare: [...tune("w", 41, "0 0 1", 0.14, 0.12), ...later(thud(80, 0.4), 0.42)], tap: click(1000), cheer: claps(34, 1.8, 0.15), boo: tune("w", 50, "4 3 2 0", 0.2, 0.09) },
  tick: (v) => (v.step === "choose" || v.step === "do" ? 5 : 0),
  on(v, was) {
    const step = reached(v, was);
    if (step) return step === "spin" ? ["spin"] : step === "choose" ? ["point"] : step === "do" ? [v.kind ?? "point"] : step === "show" ? [v.did ? "cheer" : "boo"] : [];
    return more(v.voted, was.voted) ? ["tap"] : [];
  },
};
export default sounds;
