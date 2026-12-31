import { TOYS } from "@/lib/games/missingToys";
import type { Trick } from "@/lib/games/missing";

export const toy = (id: string) => TOYS.find((t) => t.id === id)?.name ?? "";
export const ASKS: Record<Trick, string> = { gone: "Which toy is gone?", new: "Which toy is new?", swap: "One toy was replaced. Which one is gone?", colour: "Which toy has a new colour?", move: "Which two toys swapped places?", two: "Which two toys are gone?" };
/** The same question once more, for whoever isn't sure what is asked. */
export const HELPS: Record<Trick, string> = {
  gone: "It was on the tray before the cloth. Now it isn't.",
  new: "It is on the tray now. Before the cloth, it wasn't.",
  swap: "A new toy came instead. Pick the old one, the one you can't see any more.",
  colour: "It is the same toy, but it had another colour before the cloth.",
  move: "Each one now lies where the other one was before the cloth.",
  two: "Both were on the tray before the cloth. Now they aren't.",
};
export const TOLD: Record<Trick, string> = { gone: "It's gone", new: "It just turned up", swap: "It was swapped", colour: "It has a new colour", move: "They changed places", two: "They're both gone" };
