import { claps, later, rattle, reached, thud, tune, whoosh, type Cue, type Sounds } from "../notes.ts";
import { SEEN } from "../../../lib/games/woodsPlaces.ts";

/** A quiet night: an owl, footsteps that come closer, a door, and then nothing. Or not. */
const owl: Sounds["join"] = [["s", 420, 380, 0.28, 0.16], ["s", 400, 330, 0.6, 0.18, 0.4]];
const step = (loud: number): Sounds["join"] => [...thud(75, loud), ["n", 1500, 500, 0.09, loud * 0.5, 0.02]];
const sounds: Sounds = {
  join: rattle(4, 0.2, 700, 0.12),
  start: [...owl, ...later(tune("s", 45, "0 1 0", 0.45, 0.24), 1.1)],
  win: null,
  kit: {
    night: [...rattle(9, 0.8, 1300, 0.07), ...later(owl, 0.7)], tap: thud(190, 0.14),
    out: [["n", 5200, 300, 1.4, 0.34], ...later([["s", 98, 92, 1.8, 0.2]], 0.7)],
    steps: [...step(0.2), ...later(step(0.3), 0.3), ...later(step(0.42), 0.6)],
    creak: [["w", 190, 330, 0.32, 0.07], ["w", 200, 160, 0.16, 0.05, 0.3]],
    ran: [...tune("t", 74, "0 5 10", 0.06, 0.2), ...Array.from({ length: 7 }, (_, i) => later(thud(170, 0.24), 0.1 + i * 0.09)).flat()],
    scream: [["w", 700, 1900, 0.16, 0.12], ["w", 1900, 620, 0.85, 0.13, 0.15], ["q", 1420, 500, 0.8, 0.07, 0.18], ["s", 85, 38, 1, 0.45, 0.1]],
    dawn: [...tune("s", 84, "0 4 . 7 4", 0.11, 0.1), ...later(tune("t", 60, "0+4+7", 0.7, 0.18), 0.5)], bell: tune("s", 41, "0+12+19", 1.4, 0.34, 1.4),
    camp: [...tune("t", 60, "0 4 7 12 . 7 12 16", 0.13, 0.2), ...later(claps(34, 1.8), 0.6)], woods: [...tune("w", 41, "0+3 1+4 0+6", 0.45, 0.14), ...later(whoosh(300, 1400, 1.2, 0.2), 0.9)],
  },
  tick: (v) => (v.step === "hide" ? 5 : 0),
  music: (v) => (v.step === "hunt" ? 0 : 1),
  on(v, was, now) {
    const step = reached(v, was, "night");
    if (step === "hunt") {
      const cues: Cue[] = ["out"], at = Math.max(0, (v.t0 - now) / 1000), pace = v.pace / 1000;
      v.hunt.forEach((h: any, i: number) => {
        cues.push(["steps", at + i * pace], ["creak", at + (i + SEEN) * pace - 0.35]);
        if (h.who.length) cues.push([h.who.some((w: any) => w.how === "caught") ? "scream" : "ran", at + (i + SEEN) * pace]);
      });
      return cues;
    }
    if (step) return step === "hide" ? ["night"] : step === "dawn" ? [v.hunt.some((h: any) => h.who.some((w: any) => w.how === "caught")) ? "bell" : "dawn"] : step === "over" ? [v.won === "camp" ? "camp" : "woods"] : [];
    return v.done.length > was.done.length ? ["tap"] : [];
  },
};
export default sounds;
