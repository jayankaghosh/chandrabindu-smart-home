import type { Rule } from "@/lib/games/numberMath";

/** What each round asks for: its name and the rule itself. */
export const RULES: Record<Rule, [string, string]> = {
  plain: ["Anything goes", "Use each number once, or not at all."], gold: ["Gold rush", "The gold number has to be part of your answer."], all: ["Full house", "Every single number has to be used."],
  notimes: ["No multiplying", "Plus, minus and divide only."], noplus: ["No adding", "Minus, times and divide only."], few: ["Less is more", "Hit it, and every number left over is 2 extra points."],
};
export const away = (off: number) => (off === 0 ? "Got it!" : `${off} away`);
export const Tile = ({ n, gold, z = 96 }: { n: number; gold?: boolean; z?: number }) => <span className={`nm-tile ${gold ? "gold" : ""}`} style={{ minWidth: z, height: z, fontSize: z * (n > 99 ? 0.4 : 0.48) }}>{n}</span>;
