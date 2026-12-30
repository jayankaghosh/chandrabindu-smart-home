// The cards of Worst advice. A problem is said by whoever has it; an advice answers any of them, badly. For any company: nothing here would hurt
// somebody who took it seriously, so no medicine, no weapons, no harming oneself.
import { lines, type Cards } from "./deck.ts";

export const ADVICE: Cards = {
  prompts: lines(`
My boss saw my resignation letter. I haven't resigned.
I sent a message complaining about my mother-in-law to my mother-in-law.
I've forgotten my wedding anniversary, and it ends in two hours.
My neighbour practises the trumpet at 5 in the morning.
I told everyone at work that I speak French. The French client arrives tomorrow.
My parents are visiting. My flat looks like a crime scene.
I waved back at someone who wasn't waving at me. Now we work together.
I've been calling my colleague by the wrong name for three years.
My ex is a guest at the same wedding, and looks amazing.
I liked my crush's photo from six years ago, at 2 in the morning.
My flight leaves in 40 minutes. I'm still in the shower.
I can't remember which twin I'm dating.
Someone at the office keeps stealing my lunch.
I broke my friend's favourite mug, and they haven't noticed yet.
My uncle wants me to invest in his ostrich farm.
I'm stuck in a lift with my landlord. I owe two months' rent.
My husband has taken up singing.
My wife has asked if I notice anything different.
I said "I love you" to the bank's customer care.
I laughed during a very serious meeting and can't explain why.
My gym trainer thinks I've been coming every day.
I've been invited to a party where I know nobody.
Nobody in the family knows I was fired last month.
My haircut looks nothing like the photo.
My mother has found me a match. The meeting is tonight.
I accidentally joined the video call without a shirt.
My phone fell into the toilet. At my in-laws' house.
I told my date that I love hiking. We're going hiking.
My best friend's new partner is unbearable.
I gave a gift that was given to me by the same person.
The whole building thinks I'm a doctor. Someone has just fainted.
I've eaten the cake. It was for tomorrow's birthday.
My cat clearly likes the neighbour more than me.
I'm the only one who didn't dress up for the costume party.
I promised to give a speech and have written one word.
My roommate hasn't washed a dish since March.
I've been in the wrong meeting for 25 minutes, and they like my ideas.
The kids have learned a terrible word. From me.
I don't remember agreeing to run a marathon. It's on Sunday.
My cousin wants to stay for "a few days". They've brought a fridge.
The waiter asked how the food was. I panicked and proposed.
I can't pronounce my new boss's name.
Everyone at the table has read the book except me.
I bought trousers two sizes too small, as motivation.
My father wants to be my friend on every app.
I walked into a glass door in front of the entire office.
My partner says we need to talk. That was four hours ago.
I got a tattoo. There's a spelling mistake.
I told the family I'd cook dinner. I can't cook.
The barber wants to talk and I don't.
I've started a rumour by accident, and it's a good one.
My smart speaker has told everyone what I ordered.
I've been wearing my shirt inside out all day. It's 6 pm.
The neighbour's parrot is repeating our arguments.
I need to leave a party without saying goodbye to 60 relatives.
I agreed to hold a stranger's baby. The stranger has gone.
I sent the client the wrong file. It was a poem.
The driver has been going the wrong way for an hour and I'm too shy to say so.
I pretended to know the song, and now I'm on stage.
My colleague and I are wearing exactly the same outfit.
I have a crush on my dentist.
My parents have discovered memes.
I said I'd be there in five minutes. I haven't left the city I'm in.
I can't tell if this is a date.
I won the argument, but I was wrong.
My plants are dying, and I called them my children.
The wedding photographer caught me stealing a chair.
I have to share a room with a man who snores like a lorry.
I've told so many small lies that I need a spreadsheet.
My partner's ex is actually really nice.
Someone is sitting in my reserved seat, and they're asleep.
I clapped at the wrong moment, and everyone joined in.
My boss wants to carpool.
I've been ghosted by my plumber.
I'm on a silent retreat and I've just heard some amazing gossip.
I can't stop buying things at 1 in the morning.
My friend is asking for honest feedback on their terrible film.
I don't understand my own handwriting, and it's the only copy.
I've become the admin of the family group.
My hairdresser and I have broken up, and I've been seen with another one.
`),
  cards: lines(`
Move to another city. Tell nobody. Grow a moustache.
Fake an accent until everyone is too embarrassed to ask.
Say it was your twin. Then hire a twin.
Cry first. The first to cry always wins.
Send a 14-minute voice note. No context.
Marry into the problem.
Double it. Confidence is everything.
Blame the youngest person in the room.
Reply "new phone, who's this?" for the rest of your life.
Start slow clapping and walk out.
Bring a goat. Nobody argues with a goat.
Pretend you don't speak the language. Any language.
Announce it at the next wedding, on the microphone.
Write a song about it and perform it at their door.
Set up a committee. Problems die in committees.
Challenge everyone involved to a dance battle.
Ask your mother to call them.
Pretend it's a prank show, and point at a lamp.
Lie down on the floor until it's over.
Hire a brass band. It won't help, but it will be loud.
Change your name by deed poll and wear a hat.
Become so good at yoga that you no longer care.
Print it on a T-shirt and wear it every day.
Invite them to dinner and serve only one potato.
Ask for a refund. For everything. Since birth.
Pretend to faint. Commit to it. Three days at least.
Give everybody a laddoo and leave by the window.
Just whisper "it has begun" and leave.
Sell your story to a film producer. Demand to play yourself.
Send flowers. To yourself. From them.
Tell them it's a religious matter, then found the religion.
Do nothing for 40 years. It'll sort itself out.
Wear a cape. People don't question a cape.
Answer every question with "that's what they want you to think".
Get a bigger dog than theirs.
Start a podcast about it. Ninety episodes.
Put up a statue of yourself, and let the statue explain.
Say "as per my last email" and hang up.
Learn the flute. Not for them. For revenge.
Buy a boat. You can't have problems on a boat.
Hold a press conference in your pyjamas.
Tell the truth, but in rhyme.
Blame Mercury. The planet, not the metal.
Make it everybody's problem by Friday.
Become a monk for the weekend.
Get matching tattoos to rebuild trust.
Ask the internet, and do the third thing it says.
Hide behind a curtain and breathe loudly.
Deny it, even on video. Especially on video.
Buy a drone. You'll work out the rest.
Put them on hold and play the flute.
Write "sorry" on a cake and then eat the cake.
Threaten to sing.
Say "it's a surprise" and look hurt.
Offer them your cousin in exchange.
Get a lawyer. Get two. Let them fight each other.
Tell them your astrologer won't allow it.
Smile, nod, and never go outside again.
Wear sunglasses indoors until they respect you.
Wake up at 4 am, like a CEO, and still not deal with it.
Explain it with a PowerPoint. At least 80 slides.
Start laughing and don't stop until they join in.
Buy the building and evict everyone.
Move into their house. Assert dominance.
Get a parrot and train it to apologise for you.
Ask for a raise.
Claim diplomatic immunity.
Speak only in proverbs you made up.
Throw a party so big that nobody remembers anything.
Tell everyone the opposite, twice as loudly.
Send your CV to the circus.
Forge a letter from the prime minister.
Buy a wig. You'll know when to use it.
Pay a child ten rupees to take the blame.
Go live on Instagram and let the viewers vote.
Start a rival family.
Keep eye contact and slowly eat an onion.
Declare it a national holiday.
Reply only with a thumbs up. It's the rudest thing there is.
Invest everything in a lemonade stand.
Pretend your phone is ringing. For a year.
Do it again, so that it looks deliberate.
Ask them to guess what you're thinking, then say "wrong".
Buy everyone involved a very small, very expensive plant.
Stare at the horizon and say "I've seen things".
Learn magic and simply vanish.
Email everyone@company with the subject "RE: RE: RE: truth".
Turn up in a sherwani on a horse. It changes the subject.
Rent a crowd to agree with you.
Hand them a coconut. Say nothing.
Put it on the family group and switch off your phone.
Say you're allergic to it. Sneeze.
Write a one-star review of the whole situation.
Open a restaurant and name it after the problem.
Apologise to the wrong person, very sincerely.
Ask them to prove they're not a robot.
Get on the next train, wherever it's going.
Hire an actor to be you. Someone taller.
Tell them you're working undercover.
Make a very detailed voodoo samosa.
Leave a mysterious footprint and let them wonder.
Agree with everybody, including the furniture.
Get a megaphone. Be the bigger person, but louder.
Blame climate change.
Propose. It distracts people.
Act like a lamp.
Bribe them with mangoes. Not the good ones.
Hum the national anthem so that nobody can interrupt.
Ask your neighbour's aunty. She already knows.
Say "in this economy?" and leave.
Have it framed and hang it in the hall.
Make a vision board, then set off on foot.
Buy a horse. It won't fit in the lift. That's the point.
Tell them you're the ghost of the previous tenant.
Resign. Even if it isn't about work.
Run for election. Politicians get away with everything.
Get so tanned that nobody recognises you.
Speak very quietly until everyone leans in, then shout.
Turn it into a family tradition.
Ask for it in writing, on a stone tablet.
Wear a neck brace and let people assume.
Reply with a quote and say it was Gandhi.
Pretend to be your own assistant.
Put a curse on the furniture.
Offer to fight their strongest uncle.
Make a documentary. Narrate it yourself.
Climb a tree. Discuss it from there.
Tell them it's performance art, and charge for tickets.
Switch it off and on again. Yes, the person.
Read them the terms and conditions, all of them.
Take up smoking a pipe with no tobacco, and nod a lot.
Say you'll only talk to the manager. You are the manager.
Give it a nickname and learn to love it.
Get an identical friend and swap every Tuesday.
Make a chart. Colour it in. Burn the chart.
Walk in backwards, so that it looks like you're leaving.
Buy a trophy that says "Not My Fault".
Move the goalposts. Then steal the goalposts.
Send a pigeon. They can't reply to a pigeon.
Tell them your dog did it. Then get a dog.
Smother the whole thing in cheese.
Claim it's in your contract. Produce a napkin.
Start every sentence with "legally speaking".
Learn to moonwalk out of rooms.
Hold a funeral for it and give a moving speech.
Tell them a story so long that they forget why they came.
Trust a man called Pappu. There's always one.
Go to the airport and look at the board dramatically.
Wear a fake moustache over your real one.
Reply in Morse code, using the car horn.
Let the smallest pet decide.
Put your chappals on their desk and wait.
Buy silence. If silence is sold out, buy chips.
Swap clothes with the nearest waiter.
Say "I'd rather not say" before anyone has asked.
Take the blame for something much worse.
Ask everyone to close their eyes, then run.
Paint yourself the same colour as the wall.
Sign them up for 40 newsletters.
Cook karela for everyone involved until they give up.
Tell them the matter is with the United Nations.
Have a dramatic flashback and refuse to come back.
Put up posters of your own face saying "MISSING".
Reincarnate early.
Charge admission.
Follow a random tourist group and start a new life.
Say it was a test, and that they passed.
Learn one card trick and do it every time it comes up.
Install a trapdoor.
Look at your bare wrist and say "is that the time?"
Demand a rematch.
Tell them you've been hacked. In person.
Offer everyone soup. Refuse to say what's in it.
Go home, get into bed, and be a legend there.
`),
};
/** 18+: only dealt once the host has asked for it and the player has said they are an adult. */
export const ADULT: Cards = {
  prompts: lines(`
My ex wants to come to my wedding. With flowers.
I moaned the wrong name last night.
My mother found the drawer. That drawer.
I sent a naughty photo to the family group. Eleven people have seen it.
We broke the hotel bed on the first night of a week.
My date took their shirt off and there is a tattoo of my boss.
My partner wants to try role play. I froze and said "accountant".
I fell asleep in the middle of it. They noticed.
The handcuffs key is missing and the taxi comes in an hour.
My neighbours have started applauding.
I have a hickey and a job interview.
My massage therapist is my cousin's husband. I'm already lying down.
I faked it so well that now we do it that way every time.
My one-night stand is my new manager.
My boyfriend calls it "Little Bunty".
My girlfriend rates every performance out of ten. I'm on a four.
I matched with my dentist on a dating app.
The condom machine ate my money, and there's a queue.
My husband has bought a leather outfit. Two sizes too small.
My wife has invited her very handsome yoga teacher to stay.
We were caught in the car. By a policeman I went to school with.
My phone read out a dirty message in the library.
I said I was good at massage. I'm not.
The dog always watches.
I've been invited to a swingers' party, and I thought it was golf.
My bachelor party got me a new spouse. The wrong one.
I told them I'd done this before.
We can't do it when his mother is in the next room. She lives there.
My lingerie arrived in the post. At the office. Opened.
I like two brothers, and they share a flat.
The bed squeaks, and the walls are made of cardboard.
My ex is a much better kisser, and my partner has asked.
I've got a crush on the registrar who's marrying me tomorrow.
My date wants to skip dinner. I came for the dinner.
I put on whipped cream. I'm allergic.
My partner wants to spice things up and has printed an agenda.
He says size doesn't matter, and then goes quiet.
I left my underwear in an Uber.
The love of my life snores through everything. Everything.
My sexy playlist has an advert for loan recovery in the middle.
We tried a new position. Neither of us can get up.
I wore the edible underwear for too long. It has melted.
My flirty text was corrected to "I want to lick your biscuit factory".
Somebody has stolen my towel at the nudist beach.
My wife's book club has a lot of men in it.
I winked at a stranger, and now they've ordered for both of us.
I've been asked to be somebody's sugar daddy. I earn 14,000 a month.
The strip club has my umbrella, and my name is on it.
I told my date I'm rich, and they've ordered lobster. Twice.
My safe word is too long, and I keep forgetting the middle.
`),
  cards: lines(`
Take your clothes off. Problems hate that.
Say it was yoga.
Moan until they leave.
Invite the neighbours. At least they'll stop complaining.
Suggest a threesome with the person who caused it.
Fake an orgasm and leave in the confusion.
Blame the handcuffs.
Keep your socks on. It shows character.
Charge them by the hour.
Tell everybody it was foreplay.
Sleep with their lawyer.
Cover yourself in chocolate and hope for the best.
Say "it's never happened before", with great sadness.
Send a nude. Of somebody else.
Buy a waterbed. It drowns out everything.
Marry the first person who laughs.
Get back with your ex, just to compare.
Pretend you're a stripper who has the wrong address.
Do it louder.
Seduce their mother. It ends every argument.
Flirt with the policeman.
Put a mirror on the ceiling and reflect on it.
Get a tattoo of their face somewhere only they'll see.
Whisper "good girl" to the receptionist and run.
Ask for a feedback form.
Start an OnlyFans about it. Feet only.
Swap partners until the problem belongs to someone else.
Light 60 candles and burn the evidence.
Use more lube. It's the answer to most things.
Tell them you're saving yourself for the second marriage.
Turn up in a trench coat, a tie and nothing else.
Leave your underwear as a deposit.
Kiss everyone in the room, so that it doesn't look suspicious.
Dress as a sexy nurse and discharge yourself.
Give it a nickname and introduce it to the family.
Answer the door naked. They won't come back.
Fall in love with the plumber. At least the pipes will be fine.
Say your safe word in the meeting.
Do a lap dance until they forgive you.
Tell them you were thinking of somebody else. It's a compliment.
Offer them a massage and leave town.
Get the Kamasutra. Hit them with it.
Tie them up and explain it slowly.
Insist it's bigger in person.
Rename yourself "Daddy" in their phone.
Post it, tag everyone, and call it body positivity.
Join a monastery. A mixed one.
Do the walk of shame, but add a brass band.
Have make-up sex before the fight. It saves time.
Tell them your doctor has prescribed it twice a day.
Put on something slinky and cry.
Keep going. Never break eye contact.
Say you're polyamorous and that this is Kevin.
Offer to be tied up while they decide.
Open the window and let the whole colony enjoy it.
Wear the leather trousers to court.
Order oysters for everyone and see what happens.
Bite their ear and say "GST included".
Turn the lights off. Nobody can prove anything in the dark.
Have an affair with somebody who owns a boat.
Announce that you're a virgin again.
Show them your appendix scar and say "bullet".
Hide in the cupboard with the other one.
Blindfold them and swap yourself for a taller person.
Become a nudist. You can't lose clothes you don't wear.
Write them an erotic poem about parking.
Practise on a mango first.
Tell them it's how the French do it.
Sleep on it. Then sleep on them.
Propose a duel in lingerie.
Admit everything while wearing nothing.
Spank the problem and send it to bed.
Demand a rematch, best of three.
Bathe in the massage oil and start again tomorrow.
Say "you should see my brother" and leave a number.
Bring your own mattress next time.
Send flowers to all of your exes. One of them did it.
Hire a stripper to deliver the bad news.
Tell them you only do missionary, on doctor's orders.
Pretend to be your own twin. A much better lover.
Go commando, and tell nobody except everybody.
Ask to be paid in kisses, then unionise.
Wear their underwear on your head. Take control of the room.
Put it on a dating app: "Comes with baggage and a goat".
Use the good towels.
Call an ex at 2 am. They always have ideas.
Read them the terms and conditions, naked.
Do it on the washing machine. At least something gets clean.
Say "I'm not like this with everyone" to everyone.
Hold the pose until help arrives.
Get a second honeymoon with a different person.
Smoulder. Just stand there and smoulder.
Pay the band to play louder.
Ask their father for permission, in detail.
Try the thing with the ladle.
Take a cold shower. Take them with you.
Cancel the wedding, keep the honeymoon.
Put rose petals on everything, the policeman included.
Swear on your vibrator that it wasn't you.
Fake a heart attack at the exact right moment.
`),
};
