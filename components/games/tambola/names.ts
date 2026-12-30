export const PRIZE = { five: "Early five", top: "Top line", middle: "Middle line", bottom: "Bottom line", full: "Full house" } as const;
export type Prize = keyof typeof PRIZE;
export const PRIZES = Object.keys(PRIZE) as Prize[];
