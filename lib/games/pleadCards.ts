// Defend the impossible: claims nobody would make sober, and the "facts" that have to be worked in.
const lines = (t: string) => t.trim().split("\n");
export const CLAIMS = lines(`
Mondays should last 48 hours
Socks should be worn over shoes
Every wedding should have a loser
Pigeons deserve the right to vote
Snoring is a form of music
Soup should be eaten with a fork
Cats are secretly running the country
Everyone should have to swap houses once a year
Being late is the highest form of respect
Children should pay rent
The moon is overrated
Pineapple belongs in biryani
All meetings should be held in a swimming pool
Umbrellas are for cowards
People should introduce themselves by their worst habit
Sleeping at work should earn a bonus
Doors have done more harm than good
Everybody should have a theme song that plays when they walk in
Grandmothers should run the army
Weekends make people weak
Ghosts should pay electricity bills
Handshakes should be replaced by a short dance
Spoons are better than friends
Nobody should be allowed to be good at more than one thing
Traffic jams are the best part of a city
Every film would be better with a goat in it
Birthdays should be celebrated by someone else
Mosquitoes are misunderstood
We should bring back duels, but with ladles
Lying makes you more trustworthy
Stairs are a scam invented by people with good knees
The correct number of pillows is eleven
Sand is just rude water
Alarm clocks should apologise
Chai should be served in helmets
Gravity should be optional on Fridays
Everyone should be banned from the internet at full moon
Losing your keys is a sign of genius
Parties should start at 6 in the morning
Football would be better with two referees who hate each other
Mirrors should be a little bit dishonest
Queues bring out the best in humanity
Every office needs a donkey
The only honest vegetable is the potato
Dessert should come first, and also last
Silence should be taxed
Exes should give references
Bald is the final stage of evolution
Aliens have visited, and they were bored
Nobody needs more than three facts about anything
`);
export const FACTS = lines(`
A penguin did it first.
Your own mother disagrees with you.
It has already been tried in Belgium.
Scientists found it causes dancing.
It once cost a king his moustache.
Nine out of ten dentists are afraid of it.
You were seen doing the opposite this morning.
It is illegal on boats.
There is a statue about this, and it is crying.
A cow has written a book on the subject.
It only works if everybody hums.
It smells strongly of coconut.
The last person who said this now lives in a tree.
It was invented by accident in a bathroom.
Horses cannot stop laughing about it.
There is a secret second one.
It would cost exactly 14 rupees.
Your neighbour has photographs.
The Romans did it with cheese.
It makes everyone 4 centimetres taller.
Your lawyer has just left the room.
A famous singer owes their career to it.
It must be done facing north.
Nobody has ever survived to complain.
The instructions were printed upside down.
It is the leading cause of applause.
Your childhood teacher predicted this.
It does not work on Tuesdays.
An owl is watching this speech.
It was once an Olympic sport.
The whole thing depends on one tired donkey.
It has a very bad smell, and that is the point.
Everyone in the room has already paid for it.
There are only six left in the world.
Your notes are in another language.
It was your idea to ban it last year.
`);
/** 18+: only used once the host has asked for it and everyone playing has said they are an adult. */
export const ADULT = {
  claims: lines(`
Sex should have a referee
One-night stands should come with a feedback form
Everyone should faint a little after an orgasm, out of politeness
Condoms should be sold by weight
Marriage should be renewed every year, like a gym membership
Underwear is a conspiracy by laundry companies
Nudity should be compulsory in meetings
The best lover is a lazy lover
Your ex should be allowed to write you a reference
Handcuffs are the perfect anniversary present
Missionary is the most adventurous position there is
Flirting should be taught by the government
Every couple should have a separate bedroom and a shared sofa
Faking it is an art and deserves a prize
Size matters, but only in shoes
Dirty talk should always be in a regional language
Strip clubs should offer a children-free breakfast buffet
Phone sex is better than the real thing
Sleeping with your boss is just networking
A quickie is worth more than a candlelit dinner
Dating apps should show what people look like at 6 am
Couples should have sex by appointment only
Jealousy is the sexiest emotion
Every bachelor party should be led by the bride
Thongs should be formal wear
Socks should stay on
Moaning should be marked out of ten
A threesome is the best way to settle an argument
Love bites should be tax deductible
Nobody should marry before trying the other person's snoring
Lap dances belong on the health insurance
Morning breath is an aphrodisiac
The Kamasutra needs a chapter on back pain
Everyone should have to read their old love letters aloud
Kissing on a first date is far too late
Celibacy is the new sexy
`),
  facts: lines(`
You were caught doing the exact opposite last night.
Your partner has just walked in.
There is a video.
You sell the lubricant.
Three of your exes are in the audience.
You have never actually done it.
Your doctor has told you to stop.
You said this in your wedding vows.
Your mother agrees with you, loudly.
You are not wearing anything under that.
The hotel still has your deposit.
It lasted four minutes.
Your safe word is "democracy".
Your landlord gave you the idea.
You learnt it from a romance novel.
The neighbours have signed a petition.
You were asked to leave Goa because of it.
You have a certificate in it.
It once put you in a neck brace.
You charge by the hour.
Your last lover wrote a one-star review.
It only works with olive oil.
The handcuffs key is still missing.
You are blushing, and everybody can see it.
Someone here was there.
`),
};
