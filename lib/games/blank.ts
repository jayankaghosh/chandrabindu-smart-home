// Fill in the blank: the TV shows a sentence with a hole in it. Everyone fills it from their hand, and a different judge each round
// picks the one that made them laugh. Three decks: for children, for parents, and for adults only.
import { BLANKS } from "./blankCards.ts";
import { deckGame } from "./deck.ts";

export default deckGame({ sets: BLANKS, judged: true, times: (n) => n * Math.max(1, Math.round(7 / n)) });
