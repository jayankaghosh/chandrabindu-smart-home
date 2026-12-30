// The manual the experts read, and what the hub checks against: one list, so the two can't disagree.
export const WIRES = ["red", "blue", "yellow", "white", "black"] as const;
export type Wire = (typeof WIRES)[number];
export const LAMPS = ["red", "green", "blue", "white"] as const;
export type Lamp = (typeof LAMPS)[number];
export const PAGES = ["wires", "pictures", "lamp"] as const;
export type Page = (typeof PAGES)[number];

/** Which wire to cut, counted from the top, from 0. */
export function rightWire(wires: readonly Wire[], serial: string): number {
  const n = wires.length, count = (c: Wire) => wires.filter((w) => w === c).length;
  if (n === 3) return count("red") ? 2 : 1;
  if (n === 4) return count("red") && Number(serial.at(-1)) % 2 ? wires.lastIndexOf("red") : 0;
  if (count("blue") === 2) return wires.lastIndexOf("blue");
  return count("blue") ? 3 : 0;
}
export const WIRE_TEXT: [string, string][] = [
  ["Three wires", "No red? Cut the second. Otherwise cut the last."],
  ["Four wires", "Serial number ends in an odd number and there's a red? Cut the last red. Otherwise cut the first."],
  ["Five wires", "Exactly two blue? Cut the last blue. No blue at all? Cut the first. Otherwise cut the fourth."],
];

/** Only one of these has all four pictures of a bomb: press them in the order they have here, top to bottom. */
export const COLUMNS: string[][] = [
  ["duck", "vase", "camera", "bulb", "watch", "fruit"],
  ["duck", "watch", "fruit", "hat", "boots", "elephant"],
  ["bulb", "fruit", "vase", "hat", "elephant", "ball"],
  ["vase", "hat", "boots", "ball", "watch", "camera"],
  ["camera", "elephant", "duck", "ball", "boots", "bulb"],
];

/** The number the dial goes to: steady, then blinking. */
export const DIAL: Record<Lamp, [number, number]> = { red: [2, 5], green: [4, 1], blue: [3, 2], white: [1, 4] };
export const LABELS = ["HOLD", "PRESS", "HOT", "COLD"] as const;
export const rightDial = (l: { lamp: Lamp; blinks: boolean; label: string }) => DIAL[l.lamp][l.blinks ? 1 : 0] + (l.label === "HOLD" ? 1 : 0);
