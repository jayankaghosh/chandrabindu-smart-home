// Don't say it: get the others to say the word, without the five words everyone would use.
import { cardGame } from "./cards.ts";
import { ADULT, DECK, TWISTS } from "./sayCards.ts";
export default cardGame({ deck: { ...DECK, adult: ADULT }, twists: TWISTS, watched: true });
