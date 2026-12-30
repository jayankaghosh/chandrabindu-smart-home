// Worst advice: somebody has a problem. Everyone gives the worst advice they hold, or can think of, and the room votes.
import { ADULT, ADVICE } from "./adviceCards.ts";
import { deckGame } from "./deck.ts";

export default deckGame({ sets: { mild: ADVICE, wild: ADULT }, times: () => 6, own: true });
