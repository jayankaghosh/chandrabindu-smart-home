import type { Kind, Vote } from "@/lib/games/antakshari";

export const TEAM = ["Peacocks", "Ranis"];
export const ROUND: Record<Kind, { name: string; rule: string }> = {
  chain: { name: "The chain", rule: "Sing a song that starts with the letter. The letter it ends on goes to the other team." },
  word: { name: "Find the word", rule: "Sing a song with that word in it, in any language." },
  theme: { name: "On the theme", rule: "Sing a song that fits what the card says." },
  hum: { name: "Hum it", rule: "One of you thinks of a song everyone knows and hums it. No words. Your team has to name it." },
  race: { name: "The race", rule: "Both teams at once. The first to buzz sings right away. If the song doesn't count, the other team gets the points." },
};
export const SAYS: Record<Vote | "none", string> = { yes: "That counts!", no: "That doesn't count", again: "Already sung!", none: "No song this time" };
export const pts = (n: number) => `${n} ${n === 1 ? "point" : "points"}`;
