"use client";

import { cardStage } from "../Cards";
import { partyGame } from "../party";
import "./say.css";

export default partyGame({
  id: "say", cls: "sy", Stage: cardStage("has the card", "say"), lobby: "Mind your words",
  about: "Get the others to say the word on your card. The five words you'd want most are forbidden, and somebody is listening for them.",
  level: { easy: "Everyday words.", hard: "Trickier words, and a twist in the second half." },
  adult: "Filthy words, and flirting without naming it.",
  steps: [
    { t: "Get a card", d: "Only you see the word, and five you can't say. You have a minute.", pic: "party/phone" },
    { t: "Talk around it", d: "No rhymes, no spelling, no other languages. Hands are fine.", pic: "party/bubbles" },
    { t: "Tap who got it", d: "A point for you and a point for them. Then the next card.", pic: "party/stars" },
    { t: "Watch your tongue", d: "Someone else sees your card. If you slip, they buzz and take the point.", pic: "party/buzzer" },
  ],
  foot: "Everyone gets a turn with the cards. You may skip three each time. With two of you, own up when you slip.",
});
