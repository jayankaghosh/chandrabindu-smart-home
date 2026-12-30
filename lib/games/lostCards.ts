// Bad translator: famous things, explained by someone who missed the point. Films only say how they begin, never how they end.
export type Kind = "film" | "saying" | "show" | "thing";
export interface Lost { kind: Kind; a: string; d: string }
const list = (kind: Kind, t: string): Lost[] => t.trim().split("\n").map((l) => { const i = l.indexOf(": "); return { kind, a: l.slice(0, i), d: l.slice(i + 2) }; });
export const LOST: Lost[] = [
  ...list("film", `
Titanic: Lady with rich fiancé prefers a man who won his boat ticket at cards. The boat has a problem with ice.
Sholay: Retired policeman without arms hires two petty thieves to do some outdoor work. One of them talks to a tank.
3 Idiots: Two men kidnap a shoeless friend to look for a man who used to say everything is fine.
Jurassic Park: Grandfather opens a zoo with only very old animals. The fence depends on electricity.
Finding Nemo: Nervous father swims across the sea because of a school trip. His helper forgets why.
Dilwale Dulhania Le Jayenge: Girl goes on a train holiday before her wedding. A boy misses the point of "bye" and follows her to the fields.
The Lion King: Young prince moves in with a pig and learns to have no worries. The uncle is not a nice man.
Home Alone: Parents count the children wrongly. Two thieves regret choosing this house.
Lagaan: Farmers don't want to pay the bill, so they agree to learn a sport they have never seen.
Spider-Man: Student is bitten at a museum trip and starts to travel by sticky string. Rent is still a problem.
The Matrix: Office worker is offered two sweets by a man in sunglasses indoors.
Harry Potter and the Philosopher's Stone: Boy who lives in a cupboard gets a letter from an owl and leaves for a school with bad safety rules.
Munna Bhai M.B.B.S.: Gangster goes to medical college so his father stops being disappointed. Treatment is mostly hugs.
Forrest Gump: Man on a bench tells strangers his whole life while holding chocolates.
Baahubali: Man climbs a very big waterfall because of a mask. His family is more complicated than he thought.
Jaws: Town has a beach and a fish. Mayor says the fish is not a problem.
Cinderella: Girl must be home by midnight because of a vegetable. Prince remembers only her shoe size.
Shrek: Green man wants quiet in his swamp, so he collects a princess for a short lord. Donkey will not stop talking.
Chak De! India: Sad coach with a good beard shouts at women from every state until they pass the ball.
Inception: Man works in his sleep. Then he sleeps inside the sleep.
Frozen: Sister with cold hands moves out and builds her own house. A snowman wants summer.
Zindagi Na Milegi Dobara: Three friends go to Spain so one can say sorry, one can stop looking at his phone, and one can think about his bag.
King Kong: Film crew visits an island and brings back a very large guest. He likes tall buildings.
Mughal-e-Azam: Father does not approve of his son's dancer. He has many walls.
Jab We Met: Sad businessman gets on a train without luggage. A woman who talks a lot misses it because of him.
The Godfather: Family business makes offers during a wedding. Nobody says no. There is a cat.
Ratatouille: Rat cooks by pulling a man's hair. The food is excellent.
Moneyball: Man buys sports players with a calculator because they are on sale.
Mission Impossible: Man receives messages that catch fire. He takes off his face often.
Dangal: Father decides his daughters will fight people. No more spicy food.
Up: Old man refuses to sell his house, so he takes it with him using balloons.
Toy Story: Cowboy is upset that a new friend with wings gets more attention at bedtime.
Queen: Wedding is cancelled, but the tickets are booked, so she goes on the honeymoon alone.
Cast Away: Delivery man is very late with the parcels. His best friend is a ball.
Hera Pheri: Three men who can't pay rent get a phone call that is not for them.
Beauty and the Beast: Girl who reads moves in with an angry hairy man. The cups have opinions.
Andhadhun: Piano player who is not completely honest about his eyes visits the wrong flat.
Gravity: Woman at work has a very bad day, and it is very far from home.
`),
  ...list("saying", `
A bird in the hand is worth two in the bush: Do not exchange your one pigeon for some plants that maybe contain pigeons.
Don't count your chickens before they hatch: Please wait with the mathematics until the eggs are finished.
Too many cooks spoil the broth: The soup is bad because of the size of the staff.
When in Rome, do as the Romans do: In Italy, copy the strangers.
The early bird catches the worm: Wake up quickly or somebody else will eat your insect.
Curiosity killed the cat: The animal asked one question too many.
Don't put all your eggs in one basket: Breakfast must travel in separate vehicles.
Let sleeping dogs lie: The animal is resting. It may also tell untruths.
You can't judge a book by its cover: The outside of the paper object has given wrong information.
A watched pot never boils: The kitchen water is shy.
People in glass houses shouldn't throw stones: If your home is mostly window, change your hobby.
Barking dogs seldom bite: The noisy one is busy with the noise.
Don't bite the hand that feeds you: Eat what is in the fingers, not the fingers.
Every cloud has a silver lining: The bad weather is wearing expensive cloth inside.
The grass is always greener on the other side: The neighbour's lawn is showing off again.
Kill two birds with one stone: Be economical when you are angry with pigeons.
You can't teach an old dog new tricks: The senior animal has declined the training.
Rome wasn't built in a day: The Italian builders asked for more time.
Actions speak louder than words: Your arms are shouting. Please be quiet with the mouth.
When the cat's away, the mice will play: The manager is on holiday and the small staff is dancing.
A drowning man will clutch at a straw: The swimmer with a problem asks for a drinking pipe.
All that glitters is not gold: The shiny thing you bought is from a toy shop.
It takes two to tango: One person cannot be blamed for this dance.
Out of the frying pan into the fire: He left the hot place for a hotter place.
Don't look a gift horse in the mouth: You got a free animal. Do not check its teeth.
The apple doesn't fall far from the tree: The fruit still lives near its parents.
A rolling stone gathers no moss: The rock that travels is always clean.
An empty vessel makes the most noise: The pot with nothing in it gives long speeches.
`),
  ...list("show", `
Friends: Six people sit on the same sofa in the same café. Nobody seems to be at work.
Game of Thrones: Many families disagree about one uncomfortable chair.
Bigg Boss: Strangers are locked in a house and a voice tells them off.
Sherlock: Rude man looks at your shoes and knows your sister's name.
Breaking Bad: Chemistry teacher finds a second job. The hours are bad.
Kaun Banega Crorepati: Tall man with a deep voice asks if you are sure. You were sure.
The Office: Paper sellers are filmed all day. The boss wants to be loved.
Squid Game: People with loans play children's games. The rules are strict.
Money Heist: People with red overalls and painter's masks refuse to leave a bank that prints.
CID: The door must be broken. Something is wrong here.
Stranger Things: Children on bicycles look for a friend. The Christmas lights are speaking.
Tom and Jerry: Cat has one job. The mouse disagrees.
MasterChef: Adults cry about an egg while three people chew slowly.
The Crown: Woman inherits a hat that she can never take off. Her family is always in the newspaper.
Taarak Mehta Ka Ooltah Chashmah: One housing society has a new problem every day. A man complains to his neighbour about his life.
The Simpsons: Yellow family has not aged since your childhood.
Panchayat: Engineering graduate takes an office job in a village. The office is also his bedroom.
Narcos: Man from Colombia has so much cash that he buys hippos.
Baywatch: People run slowly to an emergency.
Mr. Bean: Grown man is best friends with a bear and has trouble with a turkey.
`),
  ...list("thing", `
An alarm clock: You buy a small enemy and put it beside your bed.
A treadmill: You pay to walk and arrive nowhere.
A mirror: Flat person on the wall copies you and gets older.
Golf: Hit a small ball far away, then be annoyed that it is far away.
A tie: Decorative rope to show the neck is employed.
A pillow fight: Two people hit each other with sleep.
Social media: Look at strangers' lunch until it is dark outside.
A meeting: Many people sit in a room to agree on when to sit in the room again.
Homework: The school was not enough, so it follows you home.
A gym membership: Monthly gift of money to a building you are afraid of.
A birthday: Everyone sings at you while you stand near a fire.
A selfie stick: Longer arm for people with no friends nearby.
An umbrella: Small roof with a handle that you leave in taxis.
Cricket commentary: Two men describe what you are already looking at.
Coffee: Burnt bean water that makes you a person again.
A wedding: Three hundred people come to eat because two people like each other.
A diet: You think about food all day, but sadly.
Fishing: Man sits near water all day and says it is a sport.
A traffic light: Three lamps on a stick that people discuss with their horn.
Camping: You pay money to live without your house.
A passport photo: Official picture that proves you are not well.
Yoga: You fold yourself until you are calm.
An elevator: Tiny room where everyone looks at the numbers.
A New Year's resolution: A promise with twelve days of battery.
`),
];
/** 18+: only used once the host has asked for it and everyone playing has said they are an adult. */
export const ADULT: Lost[] = [
  ...list("thing", `
A condom: Raincoat for a very short party.
A one-night stand: Two people swap everything except surnames.
A bra: Two hammocks and a puzzle at the back.
A strip club: You pay people to become less dressed while you become poorer.
Foreplay: The trailers. Some people skip straight to the film.
Viagra: Blue sweet that makes an old flag stand up again.
A honeymoon: Expensive trip where nobody looks at the view.
A vasectomy: Taking the seeds out of the fruit, by appointment.
Handcuffs: Bracelets that need trust and a spare key.
A vibrator: The most loyal thing in the drawer, until the battery goes.
A hickey: A bruise with a romantic story and a scarf.
A striptease: Undressing at a quarter of the speed, with music.
A threesome: Group project where somebody always feels left out.
Sexting: Typing with one hand and hoping you chose the right name.
A nude beach: Everyone forgot the same thing at home and nobody goes back for it.
A lap dance: Somebody uses you as a chair, but you're not allowed to help.
Skinny dipping: Swimming with nothing to dry afterwards.
The walk of shame: Fashion show at 7 in the morning, in last night's clothes.
Friends with benefits: A job with all the perks and no contract.
A thong: Two shoelaces that met by accident.
Phone sex: Customer care with much better service.
A sugar daddy: A cash machine with grey hair and opinions.
The morning after: Two strangers discuss breakfast very politely.
A mirror on the ceiling: For people who like to watch themselves go to sleep, supposedly.
An orgasm: A sneeze, but with better reviews.
Make-up sex: The quarrel was real, the ending was worth it.
A dating app: Shopping for people while sitting on the toilet.
A bikini wax: Paying a stranger to hurt you somewhere private.
`),
  ...list("saying", `
Size doesn't matter: Something kind people say after a short silence.
Not tonight, I have a headache: A medical reason that arrives at bedtime.
It's not you, it's me: It is definitely you.
Is it in?: The three worst words ever whispered.
I'll just stay for one drink: How four people ended up in a fountain.
Netflix and chill: An invitation to miss a whole film.
We're just friends: Said by two people who share a toothbrush.
Your place or mine?: Choosing whose messy bedroom to apologise for.
Once you go there, you can't go back: A travel warning about a person.
I've never done this before: The opening line of somebody who has a routine.
That's what she said: Turns any sentence about furniture into a dirty one.
Sorry, wrong hole: Golf, or a very quick apology.
What happens in Goa stays in Goa: A promise made by people who are already uploading the photos.
`),
  ...list("film", `
Fifty Shades of Grey: Rich man with a tidy playroom asks a student to sign paperwork.
Basic Instinct: A police interview goes badly because of how someone sits.
Dirty Dancing: Holiday camp guest carries a watermelon, then takes lessons.
American Pie: Four friends make a pact. A dessert gets hurt.
Magic Mike: Roof repairs don't pay enough, so he takes his shirt off at night.
Pretty Woman: Businessman asks for directions and ends up paying for a week of shopping.
Vicky Donor: A fertility doctor notices a young man with an unusual talent.
The Hangover: Four go to Las Vegas, three wake up with a tiger.
The Full Monty: Jobless steelworkers decide the town would pay to see less of their clothes.
Lust Stories: Several directors look at what respectable people do when the door is shut.
Showgirls: She hitchhikes to Las Vegas with big plans and very few clothes.
Sex and the City: Four women have lunch and discuss everybody.
Bridget Jones's Diary: She counts her cigarettes, her weight and her mistakes with the boss.
`),
];
