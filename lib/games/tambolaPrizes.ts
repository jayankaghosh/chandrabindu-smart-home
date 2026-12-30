// The prizes of Tambola, and what each needs on a ticket: the phone and the hub read the same list.
export const PRIZE = {
  five: "Early five", centre: "Middle number", corners: "Four corners", breakfast: "Breakfast, 1 to 30", lunch: "Lunch, 31 to 60", dinner: "Dinner, 61 to 90",
  top: "Top line", middle: "Middle line", bottom: "Bottom line", full: "Full house",
} as const;
export type Prize = keyof typeof PRIZE;
export const PRIZES = Object.keys(PRIZE) as Prize[];
export const CLASSIC: Prize[] = ["five", "top", "middle", "bottom", "full"];
export const POINTS: Record<Prize, number> = { five: 2, centre: 1, corners: 3, breakfast: 3, lunch: 3, dinner: 3, top: 3, middle: 3, bottom: 3, full: 6 };

/** The numbers still missing for a prize; for the early five, how many. */
export function missing(ticket: number[][], marks: { has(n: number): boolean; size: number }, what: Prize): number[] | number {
  if (what === "five") return Math.max(0, 5 - marks.size);
  const [top, middle, bottom] = ticket.map((r) => r.filter(Boolean)), all = [...top, ...middle, ...bottom];
  const from = { breakfast: 1, lunch: 31, dinner: 61 }[what as string];
  const need = from ? all.filter((n) => n >= from && n < from + 30)
    : what === "corners" ? [top[0], top[4], bottom[0], bottom[4]] : what === "centre" ? [middle[2]] : what === "top" ? top : what === "middle" ? middle : what === "bottom" ? bottom : all;
  return need.filter((n) => !marks.has(n));
}
