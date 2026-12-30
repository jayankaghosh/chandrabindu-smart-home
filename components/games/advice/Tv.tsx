"use client";

import { deckStage } from "../Deck";
import { partyGame } from "../party";
import "./advice.css";

export default partyGame({
  id: "advice", cls: "av", lobby: "The experts are in", flip: true,
  Stage: deckStage({ ask: "What is the worst thing they could do? Tell them from your phone.", vote: () => "Vote on your phone for the worst advice of all." }),
  about: "Somebody has a problem. Everybody gives the worst advice they can, and the room votes for the most terrible.",
  adult: "Trouble in the bedroom, and worse ideas.",
  steps: [
    { t: "A problem", d: "It goes up on the TV. Someone reads it out, with feeling.", pic: "party/bubbles" },
    { t: "Terrible advice", d: "Pick one of your seven cards, or write something worse.", pic: "party/phone" },
    { t: "Everyone votes", d: "Nobody knows who said what. You can't vote for your own.", pic: "party/eyes" },
    { t: "Worst wins", d: "One point for every vote you get.", pic: "party/stars" },
  ],
  foot: "Six problems. Please do not follow any of this advice.",
});
