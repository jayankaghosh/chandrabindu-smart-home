// Truth or dare. {x} is someone else in the room. Nothing here is about touching, undressing, drinking or ringing up someone who isn't playing,
// the flirty ones for adults included: those are words, looks and acting.
export type Heat = "mild" | "spicy" | "wild" | "adult";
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
  adult: lines(`
What's the most adventurous place you've ever had sex?
What's the first thing that attracts you to somebody?
Who in this room would you kiss, if there were no consequences?
What's your biggest turn-on?
What instantly turns you off?
What's a fantasy you've never told anyone?
What's the naughtiest message you've ever sent?
Have you ever sent one of those to the wrong person?
What's the worst thing that has happened to you during sex?
Have you ever faked it? How good is the acting?
What's the shortest it has ever lasted?
Which part of your body do you most like being kissed on?
What's the best kiss of your life, and with whom?
And the worst kiss?
Lights on or lights off, and why?
Have you ever been caught in the act? By whom?
What's something you'd like to try but haven't dared to ask for?
What song would you put on to seduce somebody?
What would {x} be like in bed? Three words, please.
What do you wear when you want to be noticed?
Have you ever had a crush on a friend's partner?
What's the most ridiculous thing you've said in bed?
Have you ever had a dream about someone in this room? What sort?
What's the age gap you'd be happy with?
What's your go-to flirting move?
Have you ever used a toy? Which would you recommend?
What's the strangest thing that turns you on?
How long is the longest you've gone without?
Which film scene do you always rewind?
Have you ever kissed two people on the same day?
Have you ever kissed someone whose name you didn't know?
Describe your last dirty dream, tastefully or not.
What's hidden in your bedside drawer?
Which position is overrated?
Have you ever had a friend with benefits? Who ended it?
What's the best compliment you've had with no clothes on?
Would you ever have a threesome? Who'd be the host?
What do you think about to make it last longer?
Which ex was the best in bed, and does the present one know?
What's the most romantic thing you've done just to get somebody into bed?
If {x} were single and so were you, how would you ask them out?
What's the boldest thing you've done on a first date?
Have you ever skinny dipped? Who else was there?
What outfit on somebody else makes you lose your train of thought?
What would your lovers write in a review of you?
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
  adult: lines(`
Look {x} in the eyes for 30 seconds without laughing, as if you were in love.
Read out the last message you sent, in your sexiest voice.
Do a slow, seductive walk across the room, and look back once.
Give {x} your best pick-up line, and mean it.
Do a sexy dance with a chair for 20 seconds. The chair consents.
Seduce a cushion. You have half a minute.
Whisper the word "moisturiser" to the room as filthily as you can.
Describe {x} as though they were the hero of a romance novel.
Eat something, a biscuit will do, as seductively as possible.
Act out your own face at the best moment. No sound.
Now with sound: moan the first line of a nursery rhyme.
Sell a condom to {x} like a TV shopping host.
Give everyone here a sexy nickname and explain one of them.
Write a two-line love poem for {x} and perform it on your knees.
Read a recipe from your phone as if it were an erotic story.
Pretend to be a stripper whose zip is stuck. All clothes stay on.
Demonstrate how you'd flirt with {x} across a crowded bar, without a word.
Leave an imaginary voice note for a lover, out loud. Make it steamy.
Do your best impression of {x} flirting.
Bite your lip and hold a smouldering stare until somebody laughs.
Give the room a weather forecast that sounds like phone sex.
Show the room your three best dating profile poses.
Explain what makes {x} attractive, in detail, looking at them.
Say "I've been very naughty" in five different accents.
Do a catwalk in imaginary lingerie.
Act out the worst date of your life in one minute.
Play a naughty plumber who has come about {x}'s pipes.
Slowly take off one sock as if a full theatre were watching.
Improvise a trailer for an adult film called "The Tiffin Man".
Dance as if you were trying to get {x} to buy you a drink.
Rank everyone here by how good a kisser they must be. No proof needed.
Order a pizza from {x} in the voice of a sex-line operator.
Break up with a pillow, then have make-up sex with it, words only.
Make up a Kamasutra position, name it, and explain it with your hands.
Tell {x} what you'd wear on a date with them, from the inside out.
Give a safety announcement for a bedroom, like cabin crew.
Fan yourself and faint dramatically because {x} walked in.
Flirt with the TV until it blushes.
Read the washing label on your shirt as if it were a love letter.
Do your best "come here" look at every person in turn.
`),
};
