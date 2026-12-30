"use client";

import { cardStage } from "../Cards";
import { partyGame } from "../party";
import "./mime.css";

export default partyGame({
  id: "mime", cls: "mm", Stage: cardStage("is performing", "mime"), lobby: "Who's on stage?", flip: true,
  about: "One minute, no words, no sounds, and something ridiculous to act out. Dignity is optional.",
  level: { easy: "Things anyone can act.", hard: "Awkward moments, and a twist in the second half." },
  adult: "Things you would not act out in front of your mother.",
  steps: [
    { t: "Get your part", d: "It's on your phone. Nobody else can see it.", pic: "party/phone" },
    { t: "Act it out", d: "Stand up. No words, no sounds, no pointing at things in the room.", pic: "mime/front" },
    { t: "Everyone shouts", d: "Close enough counts. You decide what is close enough.", pic: "party/bubbles" },
    { t: "Tap who got it", d: "A point for you and a point for them. Then straight on to the next.", pic: "party/stars" },
  ],
  foot: "Everyone gets a turn on stage. You may skip three each time.",
});
