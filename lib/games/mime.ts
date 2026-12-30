// Act it out: no words, no sounds, a minute, and something ridiculous to be.
import { cardGame } from "./cards.ts";
import { ADULT, DECK, TWISTS } from "./mimeCards.ts";
export default cardGame({ deck: { ...DECK, adult: ADULT }, twists: TWISTS, watched: false });
