// The sums of Make the number: the phone works them out as you tap, and the hub works them out again before it believes them.
export type Op = "+" | "-" | "×" | "÷";
export const OPS: Op[] = ["+", "-", "×", "÷"];
/** Two places in the list and what to do with them. The answer goes on the end of the list. */
export type Step = [number, Op, number];
export type Rule = "plain" | "gold" | "all" | "notimes" | "noplus" | "few";
export interface Puzzle { numbers: number[]; target: number; rule: Rule; /** The place of the one that must be used, for "gold". */ gold: number }

/** null: not allowed. Everything stays a whole number above nought. */
export function sum(a: number, op: Op, b: number): number | null {
  if (op === "÷") { const [x, y] = [Math.max(a, b), Math.min(a, b)]; return y && x % y === 0 ? x / y : null; }
  const v = op === "+" ? a + b : op === "-" ? Math.abs(a - b) : a * b;
  return v > 0 && v < 100_000 ? v : null;
}
export const banned = (rule: Rule, op: Op) => (rule === "notimes" && op === "×") || (rule === "noplus" && op === "+");

export interface Worked { value: number; /** Which of the first numbers went into it. */ used: number[]; list: (number | null)[] }
/** Goes through the steps. null if any of them can't be done. The last answer is the one that counts. */
export function work(p: Puzzle, steps: readonly Step[]): Worked | null {
  const list: (number | null)[] = [...p.numbers], from = p.numbers.map((_, i) => [i]);
  for (const [i, op, j] of steps) {
    const a = list[i], b = list[j];
    if (i === j || typeof a !== "number" || typeof b !== "number" || !OPS.includes(op) || banned(p.rule, op)) return null;
    const v = sum(a, op, b);
    if (v === null) return null;
    list[i] = list[j] = null;
    list.push(v);
    from.push([...from[i], ...from[j]]);
  }
  return steps.length ? { value: list[list.length - 1]!, used: from[from.length - 1], list } : null;
}
export const allowed = (p: Puzzle, w: Worked) => (p.rule !== "gold" || w.used.includes(p.gold)) && (p.rule !== "all" || w.used.length === p.numbers.length);

/** The steps that lead to the last answer, as lines to read. */
export function lines(p: Puzzle, steps: readonly Step[]): string[] {
  const list: number[] = [...p.numbers], need = new Set([p.numbers.length + steps.length - 1]), out: string[] = [];
  for (const [i, op, j] of steps) list.push(sum(list[i], op, list[j])!);
  for (let k = steps.length - 1; k >= 0; k--) {
    if (!need.has(p.numbers.length + k)) continue;
    const [i, op, j] = steps[k], a = list[i], b = list[j], turn = (op === "-" || op === "÷") && b > a;
    need.add(i); need.add(j);
    out.unshift(`${turn ? b : a} ${op === "-" ? "−" : op} ${turn ? a : b} = ${list[p.numbers.length + k]}`);
  }
  return out;
}
