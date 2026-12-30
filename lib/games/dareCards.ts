// Truth or dare. {x} is someone else in the room. Nothing here is about touching, undressing, drinking or ringing up someone who isn't playing.
export type Heat = "mild" | "spicy" | "wild";
const lines = (t: string) => t.trim().split("\n");
export const TRUTHS: Record<Heat, string[]> = {
  mild: lines(`
What's the most useless thing you've ever paid good money for?
What film have you pretended to have seen?
What's a food you say you like and don't?
What did you want to be at ten, and what happened?
What's the longest you've worn the same clothes?
What song do you skip when other people are in the car?
Which of your habits would {x} find hardest to live with?
What's the silliest thing you've cried about as an adult?
What's the worst gift you've ever given?
What do you do when nobody is home?
What is the most childish thing you still do?
What's something everybody here can do and you can't?
What's the worst haircut you've ever had, and whose idea was it?
Which household job do you secretly do badly on purpose?
What's the last thing you searched for on your phone?
What lie did you tell your parents that they still believe?
What did {x} do that you still laugh about?
What would {x} be famous for?
When did you last pretend to be on the phone?
What's your most irrational fear?
Which word do you always spell wrong?
What's the oldest thing in your fridge right now?
What are you far too proud of?
What's the strangest dream you still remember?
What would you save first from a fire, people and pets aside?
What's the worst advice you've ever followed?
`),
  spicy: lines(`
What did you think of {x} the first time you met?
What's the pettiest reason you ever stopped liking someone?
Who in this room would you not lend money to?
What's the worst date you've ever been on?
Which message do you wish you could unsend?
What's the biggest lie on your CV?
What's the worst thing you've done and let someone else take the blame for?
Who was your most embarrassing crush?
What's a compliment you got that you still think about?
Which of your friends' partners did you never like? No names needed, but we'll know.
What's something you've never told {x}?
When were you last properly jealous, and of what?
What's the most desperate thing you've done to get someone's attention?
What do you judge people for that you do yourself?
What's the longest you've kept a grudge, and over what?
What's the most awkward thing that has ever happened to you at a wedding?
What's the worst excuse you've ever used to cancel?
Who here would you trust to choose your next partner?
What's the most trouble you've ever been in at work?
What's your most unpopular opinion about marriage?
Which of your exes would {x} have liked best?
What's a rumour about you that was actually true?
What have you looked up about someone before meeting them?
What do people always get wrong about you?
What did you do that you hope {x} has forgotten?
What's the most expensive thing you've broken and not mentioned?
`),
  wild: lines(`
Describe your worst kiss, without saying who.
What's the most reckless thing you've done for love?
What's the most embarrassing thing on your phone right now?
Who in this room could talk you into a very bad idea?
What's the biggest secret you've ever let slip?
What would you do if nobody could ever find out?
Which rule have you broken more than once?
What's your most reliable trick for flirting?
What's a turn-off that ends it for you on the spot?
Have you ever read someone else's messages? What did you find?
What's the worst thing you've said about someone who then walked in?
What did you once do on a night out that you've only told one person?
What's the biggest lie you've ever told someone you loved?
Who here has the best secrets, and why do you think so?
What's something you did in school that your parents would still be angry about?
What's the closest you've come to being arrested?
When did you last like someone you shouldn't have?
What would you ask {x} if they had to answer honestly?
Which is worse: what you did, or what you nearly did? Tell us one.
What's the most dramatic way you've ever left a party?
What's your biggest red flag, in your own words?
Which decision would you take back tonight if you could?
What's the boldest message you've ever sent first?
What does {x} think you don't know about?
`),
};
export const DARES: Record<Heat, string[]> = {
  mild: lines(`
Speak like a cricket commentator until your next turn.
Do your best impression of {x} until somebody guesses who it is.
Sell the nearest object to the room as if it cost a crore.
Dance for 20 seconds. No music.
Say the alphabet backwards. Nobody may help.
Give a weather forecast for this room.
Walk across the room like a supermodel. Turn. Walk back.
Balance a slipper on your head until it falls off.
Tell the story of your day as a horror film.
Laugh like a film villain for ten seconds.
Name ten animals that begin with P. You have 20 seconds.
Sing whatever {x} says next, as an opera.
Do ten squats while explaining why you love squats.
Read the last message you got in the voice of a news reader.
Act out how {x} wakes up in the morning.
Talk without closing your lips until your next turn.
Make up a national anthem for this house.
Hold a serious interview with a cushion.
Give a one-minute tour of this room as if it were a palace.
Be a waiter: take everybody's order for an imaginary dinner, then repeat it from memory.
Say something nice about everyone in the room, in one breath.
Do a slow-motion replay of the last thing you dropped.
Teach the room a dance step you invent right now.
Keep a straight face for 30 seconds while everyone tries to break it.
`),
  spicy: lines(`
Let {x} make up a status about you. Read it out as if you wrote it.
Give a tearful award speech for something you did badly.
Do a dramatic break-up scene with a chair.
Let the room choose an accent. Keep it until your next turn.
Propose to {x} with whatever is within reach.
Roast yourself for 30 seconds.
Do your best pick-up line on a house plant.
Let {x} ask you three quick questions. You have one second for each.
Show the room the fifth photo in your gallery, or tell the story behind it.
Act out your last argument, playing both sides.
Make a toast to {x} that begins well and gets worse.
Do an advert for yourself as a flatmate.
Speak only in film titles until your next turn.
Perform a love song to {x} using only the names of vegetables.
Do an impression of everyone in the room, one sentence each.
Walk out of the room and come back in as a completely different person.
Tell the room a secret, or a very good lie. They must guess which.
Imitate how you flirt, with a cushion.
Be a reality show contestant and explain why {x} should go home tonight.
Let the room rearrange your hair for one round.
Give {x} a nickname and make a case for it.
Recreate the most embarrassing walk of your life.
Say a tongue twister of the room's choice three times, faster each time.
Give dating advice as your own mother.
`),
  wild: lines(`
Give the room your most honest 30-second dating profile.
Let {x} go through your emoji history and explain it to everyone.
Do your sexiest possible reading of a shampoo bottle.
Confess to something. The room decides if it was serious.
Do a slow, passionate dance with a broom.
Look {x} in the eye for 30 seconds. First to laugh loses.
Tell the room what your ex would say about you, in their voice.
Act out the worst first date in history. {x} is your date.
Let the room ask you one question. No passing.
Whisper the most scandalous thing you've heard this month to {x}, who decides if the room hears it.
Do your walk of shame, with commentary.
Rank everyone here by who would survive longest in a zombie film, and give reasons.
Play the villain in {x}'s wedding for one minute.
Read out your most dramatic old message, or act it out from memory.
Flirt with {x} using only questions about furniture.
Give a TED talk on your worst decision.
Serenade the person on your left as if they were leaving forever.
Let the room choose one word you can't say until the game ends.
Do your best impression of someone pretending to be sober.
Explain to an imaginary police officer why you're here tonight.
Describe {x} as if they were a wine.
Say three things you'd never do. The room picks the least believable.
Do a dramatic reading of the last thing you bought online.
Make a speech about why everyone here is lucky to know you.
`),
};
