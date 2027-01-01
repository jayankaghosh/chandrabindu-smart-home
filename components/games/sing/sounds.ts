import { claps, differs, later, tune, type Note, type Sounds } from "../notes.ts";

// While someone sings only knocks and breaths are heard: a phone would take a note from the TV for the singer's.
const knock = (f: number, loud: number): Note[] => [["n", f, f * 0.4, 0.09, loud]];
const sounds: Sounds = {
  join: tune("s", 77, "0", 0.2, 0.14),
  start: tune("s", 65, "0 2 4 5 7 9 11 12", 0.14, 0.14),
  win: [...tune("s", 65, "0 4 7 12 7 12 16", 0.13, 0.15), ...later(claps(), 0.7)],
  kit: {
    turn: tune("s", 77, "0 7", 0.16, 0.14),
    // The note of the first hole, to take over.
    go: [["t", 349.23, 349.23, 1.7, 0.2], ["s", 174.61, 174.61, 1.7, 0.2]],
    knock: [...knock(420, 0.5), ...later(knock(260, 0.3), 0.05)],
    pass: [["n", 2600, 5200, 0.12, 0.16]],
    done: [...tune("s", 65, "0+4+7 5+9+12 12+16+19", 0.16, 0.2), ...later(claps(18, 0.9), 0.4)],
    out: tune("t", 60, "4 2 0 -5", 0.18, 0.12),
  },
  music: (v) => (v.step === "sing" ? 0 : 1),
  on(v, was) {
    if (v.ended && differs(v.ended, was.ended)) return [v.ended.ms === null ? "out" : "done"];
    if (v.step !== was.step || v.run?.t0 !== was.run?.t0) { if (v.step === "sing") return ["go"]; }
    if (v.run && was.run) return v.run.hits > was.run.hits ? ["knock"] : v.run.n > was.run.n ? ["pass"] : [];
    return v.step === "next" && v.queue[0] && v.queue[0] !== was.queue[0] ? ["turn"] : [];
  },
};
export default sounds;
