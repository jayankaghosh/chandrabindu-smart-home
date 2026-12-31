// Whether what someone typed on a phone is the answer. Forgiving: a, an, the, plurals, spaces and a slip of the thumb don't matter.
const bare = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, "").replace(/\b(a|an|the|its|it is|is it)\b/g, " ").replace(/\s+/g, "");
const one = (s: string) => s.replace(/(?<=[a-z]{3})(es|s)$/, "");

/** How many letters have to change to get from one to the other, counted no further than 3. */
export function apart(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i), before: number[] = [];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (same ? 0 : 1));
      // Two letters the wrong way round is one slip.
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    before = row;
    row = next;
  }
  return Math.min(3, row[b.length]);
}

/** The very word, give or take capitals, spaces and an s. */
export const exactly = (guess: string, answers: readonly string[]): boolean => answers.some((a) => one(bare(a)) === one(bare(guess)));
/** `answers`: everything that counts. "close" is worth telling the player, and nobody else. */
export function judge(guess: string, answers: readonly string[]): "yes" | "close" | "no" {
  const g = bare(guess);
  if (!g) return "no";
  let best: "close" | "no" = "no";
  for (const a of answers.map(bare)) {
    const d = Math.min(apart(g, a), apart(one(g), one(a)));
    if (d === 0 || (d === 1 && one(a).length >= 4 && a.length >= 5) || (d === 2 && one(a).length >= 9)) return "yes";
    if ((d <= 2 && one(a).length >= 6) || (one(a).length >= 4 && g.includes(one(a))) || (one(g).length >= 4 && a.includes(one(g)))) best = "close";
  }
  return best;
}

/** What a phone sent, as something that can be put on the TV. */
export const cleanText = (v: unknown, most: number): string => (typeof v === "string" ? v.replace(/[\p{C}\s]+/gu, " ").trim().slice(0, most) : "");
