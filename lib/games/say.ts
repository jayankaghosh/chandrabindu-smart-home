// Don't say it: get the others to say the word, without the five words everyone would use.
import { cardGame } from "./cards.ts";
import { DECK, TWISTS } from "./sayCards.ts";
export default cardGame({ deck: DECK, twists: TWISTS, watched: true });
