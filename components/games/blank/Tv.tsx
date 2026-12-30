"use client";

import { deckStage } from "../Deck";
import { partyGame } from "../party";
import "./blank.css";

export default partyGame({
  id: "blank", cls: "bk", lobby: "Who's playing?",
  Stage: deckStage({ heat: true, ask: "Fill it in from your phone. Make the judge laugh.", vote: (j) => `Read them out loud, ${j}, then pick your favourite.` }),
  about: "The TV shows half a sentence. You finish it with the funniest card in your hand, and the judge decides whose was best.",
  pick: { key: "heat", first: "mild", of: { mild: ["Mild", "For everyone, children too."], spicy: ["Spicy", "Cheeky. Fine with your parents, not with children."] } },
  adult: "The wild cards. Filthy, and nobody's parents.",
  steps: [
    { t: "Half a sentence", d: "It goes up on the TV, with a hole in it.", pic: "blank/front" },
    { t: "Play a card", d: "Seven are on your phone. Pick the one that will make the judge laugh.", pic: "party/phone" },
    { t: "Read them out", d: "Nobody knows whose is whose. The judge reads them aloud and picks one.", pic: "party/bubbles" },
    { t: "Next judge", d: "One point for the winner. Then someone else judges.", pic: "party/stars" },
  ],
  foot: "Terrible hand? You can swap all of it, once in a game.",
});
