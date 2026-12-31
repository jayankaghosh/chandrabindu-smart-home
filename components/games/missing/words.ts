import { TOYS } from "@/lib/games/missingToys";
import type { Trick } from "@/lib/games/missing";

export const toy = (id: string) => TOYS.find((t) => t.id === id)?.name ?? "";
export const ASKS: Record<Trick, string> = { gone: "What's missing?", new: "What wasn't there before?", swap: "Something was swapped. What was there before?", colour: "What changed its colour?", move: "Which two changed places?", two: "Two are missing. Which two?" };
export const TOLD: Record<Trick, string> = { gone: "It's gone", new: "It just turned up", swap: "It was swapped", colour: "It has a new colour", move: "They changed places", two: "They're both gone" };
