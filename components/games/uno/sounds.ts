import { buzzer, claps, differs, later, tune, whoosh, type Cue, type Sounds } from "../notes.ts";

/** Cards on a table, and a little trouble for whoever is next. */
const card = (loud = 0.24): Sounds["join"] => [["n", 2600, 900, 0.06, loud], ["s", 240, 120, 0.07, loud * 0.6, 0.02]];
const sounds: Sounds = {
  join: card(),
  start: Array.from({ length: 7 }, (_, i) => later(card(0.18), i * 0.09)).flat(),
  win: [...tune("q", 65, "0 4 7 12 . 7 12", 0.1, 0.07), ...later(claps(), 0.5)],
  kit: { card: card(), draw: [...whoosh(700, 2400, 0.22, 0.17), ...later(card(0.3), 0.3)], skip: tune("q", 60, "7 0", 0.09, 0.06), turn: [["q", 300, 900, 0.16, 0.06], ["q", 900, 300, 0.16, 0.06, 0.17]], plus: tune("q", 52, "0 1 0 1", 0.08, 0.08), wild: tune("q", 65, "0 4 7 11", 0.06, 0.06), uno: tune("q", 77, "0 0 12", 0.09, 0.08), caught: buzzer(170, 0.4), time: tune("t", 55, "3 0", 0.16) },
  tick: (v) => (v.step === "end" || v.step === "take" ? 0 : 5),
  on(v, was) {
    const l = v.last, said = (x: any) => x.players.filter((p: any) => p.uno).length, cues: Cue[] = [];
    if (l && differs([l, v.laid], [was.last, was.laid])) {
      if (l.what === "play") {
        cues.push("card");
        const k = l.card as string, extra = k === "wf" || k?.[1] === "d" ? "plus" : k === "w" ? "wild" : k?.[1] === "s" ? "skip" : k?.[1] === "r" ? "turn" : null;
        if (extra) cues.push([extra, 0.12]);
      } else if (l.what === "catch") cues.push("caught");
      else if (l.what === "slept") cues.push("time");
    }
    // One for every card that comes off the pile.
    if ((v.drew?.n ?? 0) > (was.drew?.n ?? 0)) cues.push("draw");
    if (said(v) > said(was)) cues.push(["uno", 0.1]);
    return cues;
  },
};
export default sounds;
