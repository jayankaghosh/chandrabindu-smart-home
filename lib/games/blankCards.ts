// The cards of Fill in the blank. A card is a thing or a doing, written the way it reads in the middle of a sentence, so that every card
// fits every hole. Mild is for children too. Spicy is for grown-ups, their parents included. Wild is for adults only: nobody in it is
// under age, nobody real is named, and it laughs at no faith, caste, body or people.
import { lines, type Cards, type Heat } from "./deck.ts";

export const BLANKS: Record<Heat, Cards> = {
  mild: {
    prompts: lines(`
Grandma's secret ingredient is ____.
The school trip was cancelled because of ____.
Scientists have finally discovered ____ on the moon.
Never open the fridge at midnight. You will find ____.
My superpower is ____.
The dog ate my homework, and then ____.
For my birthday I want ____.
The new school subject is ____.
The king's crown was stolen and replaced with ____.
What is that smell? It's ____.
Our house has a ghost. It is afraid of ____.
Today's lunch box: rice, dal and ____.
The teacher left the room and came back with ____.
The world's worst ice cream flavour is ____.
Breaking news: the city has been taken over by ____.
The secret to a long life is ____.
Aliens landed, looked around, and took ____ home with them.
The monkey stole my bag and left me ____.
Dad says he can fix anything with ____.
There is only one thing under my bed: ____.
In the year 3000, children will play with ____.
The pirate opened the treasure chest and found ____.
The new Olympic sport is ____.
The lion is the king of the jungle, but he can't handle ____.
Mum has banned ____ from the dinner table.
The bus is late again because of ____.
My robot does everything for me except ____.
The magician pulled ____ out of his hat.
The cricket match was stopped by ____.
Every superhero has a weakness. Mine is ____.
The museum's most popular exhibit is ____.
Do not feed the elephant ____.
I failed the exam because I was thinking about ____.
The tooth fairy ran out of coins and left ____.
Grandpa's stories always begin with ____ and end with a train.
Welcome to the zoo. Please don't disturb ____.
The new flavour of chips is ____.
I built a rocket out of ____.
On rainy days, nothing beats ____.
The doctor said to take two spoons of ____ every night.
My pet dragon only eats ____.
The class photo was ruined by ____.
The town's new statue is of ____.
Santa's naughty list now includes ____.
The wizard's spell went wrong and gave us ____.
Our school bell has been replaced by ____.
If I were prime minister, everyone would get ____.
The dentist took one look and found ____.
The neighbours keep complaining about ____.
Congratulations! You have won a lifetime supply of ____.
The secret password is ____.
Penguins are secretly planning ____.
The mystery of the missing socks has been solved: it was ____.
The longest queue in the world is for ____.
My little cousin thinks clouds are made of ____.
The new cartoon hero fights crime with ____.
At the haunted house, the scariest room had ____.
The wedding band could only play ____.
The library's quietest corner is reserved for ____.
The school play was going well until ____.
The astronaut's first words on Mars were about ____.
The hotel had no beds, only ____.
The cook dropped the cake, so we had ____ instead.
Nobody believes me, but I once saw ____ in our lift.
My mum can hear ____ from three rooms away.
Instead of a school bag, I now carry ____.
The latest dance craze is called ____.
The time machine took me straight to ____.
The weather today: sunny, with a chance of ____.
The cat has only one friend: ____.
The kite got stuck in ____.
Uncle has started a new business selling ____.
All I can draw is ____.
The snowman melted and left behind ____.
There is a new law against ____.
Whoever finishes last has to clean up ____.
The parrot will not stop talking about ____.
The class pet is ____.
The most valuable thing in our kitchen is ____.
In my dream I was being chased by ____.
`),
    cards: lines(`
a very confused goat
one single sock
fifty hungry pigeons
a dancing potato
grandpa's snoring
the world's loudest sneeze
a samosa the size of a car
a cow on roller skates
homework on a Sunday
glue in the shampoo
a crocodile who only wants a hug
three buckets of pickle
an angry auto rickshaw
a fart in a lift
slippers thrown with perfect aim
a monkey in a school uniform
a very small hat
extra homework
a robot that cries
eleven bananas
the last slice of pizza
burnt toast
a pigeon with a plan
invisible trousers
a mosquito at 3 in the morning
an octopus playing the drums
soggy biscuits
a talking pressure cooker
the tickle monster
a banana peel in the wrong place
a chicken who thinks it's a lawyer
too much coconut oil
wet socks
one thousand rubber ducks
a haircut by Dad
a penguin in sunglasses
jumping on the bed until it breaks
a grumpy cactus
mystery vegetables
a broccoli birthday cake
a ghost who needs the toilet
a slow clap
an unexpected maths test
a sleepy tiger
spaghetti for hair
crying over a cartoon
a lizard on the ceiling
hiding in the cupboard
an elephant doing yoga
the neighbour's trumpet practice
a bucket of slime
a flying chappal
putting both legs in one trouser leg
an extremely proud duck
laughing at the wrong time
a sandwich with a bite missing
Mum's angry face
running very fast in the wrong direction
a unicorn with a cold
bitter gourd juice
a secret handshake that lasts an hour
a cat that judges you
stepping on a toy brick
five hundred balloons
a whale in the bathtub
a very polite bear
singing in the shower
too many cousins
the smell of new books
a bicycle with square wheels
a parrot that tells everyone your secrets
a snail with somewhere to be
half a laddoo
a giant bowl of noodles
a camel in the living room
eating with your feet
a sneaky squirrel
a hundred alarm clocks
the last seat on the bus
a pillow fight with a bear
socks with sandals
a jellyfish in a bow tie
pretending to be asleep
an umbrella full of holes
a kangaroo with a handbag
a snake who can't say S
the remote that went missing in 2019
bubble wrap
a sheep who can count people
someone else's lunch
a moustache drawn in marker
walking into a glass door
Grandma's karate
a rainbow that smells of onions
an owl with a loudspeaker
a shoe full of custard
the wrong end of a donkey
a tiny king with a big voice
sleeping through everything
a volcano made of ketchup
picking your nose in a photo
a spoon that is afraid of soup
an entire watermelon
a brave little mushroom
a wobbly tooth
a hippo in a tutu
jelly on the ceiling
Dad's dancing
a snowman in Chennai
a goat eating the evidence
one long burp
a frog in the water bottle
a pineapple wearing a wig
being tickled by a ghost
an army of ants
lost homework from last year
a very long goodbye
falling off a chair
a dinosaur with tiny arms and big dreams
warm milk with the skin on top
a wig on a windy day
a bee with a grudge
a joke only Grandpa understands
four monkeys in a coat
a birthday party for a goldfish
a cloud with a bad temper
eating chalk
a giraffe in a small car
a queue of cows
the wrong school bus
a pizza with only crust
getting your head stuck in a bucket
a bat who is scared of the dark
twelve hours of cartoons
sticky fingers
a trumpet full of peas
an evil twin
a magic carpet with a flat tyre
stinky cheese
a dog driving a tractor
a panda who hates bamboo
the noise a chair makes
a hamster with big muscles
too much glitter
a spider in tiny shoes
a caterpillar who doesn't want to change
an alien's lost luggage
hiccups that won't stop
a ladder to nowhere
a bouncy castle in a storm
a chocolate teapot
grandma on a skateboard
the wrong answer, shouted confidently
a donkey in the fast lane
one squeaky shoe
a zebra with spots
sharing a room with a rooster
a mango stolen from the neighbour's tree
a rock with a face drawn on it
a pirate who gets seasick
a hundred kisses from an aunt
a mountain of laundry
flying too close to a ceiling fan
a noodle that never ends
a crab at a piano
a karaoke contest between frogs
a plate of nothing
an upside-down house
licking a battery
a very old biscuit
a duck in disguise
the monster who just wants to talk
a moon made of paneer
a football match against cows
saying sorry to a chair
a banana used as a phone
hot sauce by mistake
an ostrich with its head in the sand
a surprise somersault
a cricket ball through the window
a hedgehog with a balloon shop
three wishes, all of them for cake
the wind blowing the wrong way
a coconut to the head
an invisible friend who owes me money
a lion with a hairdryer
a turtle in a hurry
making a face and getting stuck like that
rolling down a very big hill
a mermaid who can't swim
a zombie with good manners
a sock puppet with opinions
two left shoes
a cake that looks back at you
a swimming pool full of dal
an elephant hiding behind a curtain
a dream about being late
a fish on a bicycle
a gorilla in a wedding dress
a very suspicious pumpkin
trying to lick your own elbow
a rooster with no sense of time
an onion that makes you laugh
a llama with a new haircut
a hat full of bees
a baby in charge
a marching band in the kitchen
a yeti asking for directions
an egg with stage fright
a hundred paper aeroplanes
a scary clown who sells insurance
a butterfly with big opinions
dropping it and putting it back
a cough at the worst moment
a rhinoceros on tiptoe
eating the whole jar
a monkey with my glasses
a bathroom with no lock
a train made of cheese
a squid in a school bag
an extremely loud whisper
a mouse with a drum kit
a sleeping security guard
`),
  },
  spicy: {
    prompts: lines(`
The wedding was perfect until ____.
Beta, when I was your age, I had only ____.
Our family WhatsApp group was shut down because of ____.
The aunties have stopped talking about marriage and started talking about ____.
The matrimonial ad said "tall, well settled and fond of ____".
My love life can be summed up as ____.
The real reason we broke up: ____.
The secret of a happy marriage is ____.
What did I bring to the relationship? ____.
My mother-in-law's favourite topic is ____.
The groom arrived late because of ____.
My horoscope says to avoid ____ this week.
The interview was going well until I mentioned ____.
HR would like a word with you about ____.
The office party ended with ____.
My boss approved my leave for ____.
I told my parents it was a study group. It was ____.
The neighbours called the police about ____.
The one thing I'd save from a fire: ____.
After two drinks, Uncle always brings up ____.
The priest paused the ceremony because of ____.
The dowry is illegal, so they asked for ____ instead.
The first night after the wedding was all about ____.
The arranged meeting lasted four minutes because of ____.
My search history is mostly ____.
On our first date, he turned up with ____.
On our first date, she couldn't stop talking about ____.
Grandpa's will leaves everything to ____.
The honeymoon was ruined by ____.
My ex has moved on. I've moved on to ____.
This Diwali, gift your boss ____.
The society's new rule bans ____ after 10 pm.
A good husband never forgets ____.
A good wife always knows about ____.
The serial's 2,000th episode ends with ____.
The film was banned for showing ____.
I don't have a drinking problem. I have ____.
What keeps me awake at night? ____.
The yoga teacher asked me to leave because of ____.
The landlord keeps the deposit for ____.
Our maid resigned because of ____.
Dad found ____ in my cupboard. We don't talk about it.
My therapist wants to discuss ____.
The secret behind her glow is ____.
At the reunion, everyone pretended not to notice ____.
The astrologer looked at my palm and saw ____.
The best way to end an argument is ____.
Every family has one cousin known for ____.
Forget gold. This season, brides want ____.
The gym membership was a waste, but at least I got ____.
The buffet ran out, and the guests turned to ____.
My profile says "adventurous". That means ____.
In our building's lift, you will always find ____.
The passport office rejected my photo because of ____.
I came for the food and stayed for ____.
The secret ingredient in the office coffee is ____.
The best man's speech was mostly about ____.
Mum added me on Instagram and immediately saw ____.
The real head of this family is ____.
My New Year's resolution lasted until ____.
The flight was delayed by ____.
Aunty's kitty party is just a cover for ____.
You're never too old for ____.
What did the photographer catch behind the curtain? ____.
Men will do anything except talk about ____.
The first thing I notice in a person is ____.
The election promise that finally won my vote: ____.
Behind every successful man there is ____.
The driver took the wrong turn and we ended up at ____.
My marriage counsellor recommended ____.
What's the most romantic thing you can say? "I brought ____."
The bride's side wants a palace. The groom's side wants ____.
The new startup is an app for ____.
Retirement is just ____ with more free time.
The secret of my cooking is ____ and lots of butter.
The couple next door is loud. Mostly it's ____.
I'm not single. I'm in a relationship with ____.
The boss's farewell card had one word in it and a drawing of ____.
Never mix whisky with ____.
Nothing says "I'm sorry" like ____.
`),
    cards: lines(`
an ex at the wedding buffet
Uncle's third whisky
a love letter sent to the family group
a five-hour power cut
the neighbour's Wi-Fi password
flirting with the caterer
a suspiciously expensive massage
crying in the office toilet
aunties with binoculars
a second honeymoon with the first husband
the wrong bride
sleeping in separate rooms
a toothbrush at someone else's house
a husband who says he can cook
a mother who knows everything
kissing in a parked car
deleting the messages
a very tight kurta
dancing on a table
the boss's spouse
an arranged marriage with benefits
lipstick on the wrong collar
one glass too many
a fake promotion
a bald patch with confidence
a secret second phone
pretending to be on a call
borrowed jewellery
the lawyer's number on speed dial
a therapist who charges by the minute
half the guest list
a moustache with its own personality
an emotional support samosa
a horoscope written by my mother
the good whisky, hidden in the rice tin
paneer in everything
a very public proposal
a very public refusal
wearing sunglasses to hide the evidence
the family doctor's gossip
a cousin nobody talks about
a cousin nobody stops talking about
a video call with the camera on by mistake
unread messages from Mummy
a bad tattoo of a good memory
a massage chair with a queue
the hotel's thin walls
the last single friend
lying about my salary
an overconfident dance performance
three missed calls from the ex
a relative with a business idea
a pyramid scheme run by aunties
falling asleep before anything happens
a romantic dinner for one
a beer belly in a silk sherwani
a love triangle at the bus stop
someone's husband in someone's swimming pool
quiet resentment
a loan from the father-in-law
one bathroom for fourteen guests
breath like a fish market
a love marriage to a refrigerator
the bill
an honest answer
a hangover and a pooja on the same morning
a flirty dentist
snoring in stereo
matching outfits for no reason
wedding night paperwork
a gym selfie with the stomach held in
a deeply unnecessary moustache
a compliment that was really an insult
the neighbour's laundry
stealing towels from the hotel
eating the wedding cake alone
a midnight call to a very old flame
a karaoke duet with the boss
a husband in the doghouse
gossip that turned out to be true
a blind date with a second cousin
an accidental like on a photo from 2014
a secret chicken roll in a vegetarian house
nineteen gold bangles and no plan
an inheritance fight over a pressure cooker
the driver's life advice
a dramatic slow-motion entrance
free alcohol
being caught in a towel
a marriage certificate with a spelling mistake
perfume instead of a bath
a bed that squeaks
a nap that ruined everything
an uncle who reviews other people's children
the wrong name at the wrong moment
a sari held together by hope and safety pins
a sudden interest in yoga
a groom on a very tired horse
Botox and denial
a poem about her eyes, copied from the internet
the maid's version of events
splitting the bill to the last rupee
a girlfriend from "another city"
a boyfriend who is "just a friend, Mummy"
a two-hour argument about the AC temperature
winking with both eyes
a pre-wedding photo shoot in a swamp
the honeymoon suite with two single beds
an apology with a price tag
unlimited gulab jamun
relatives who came for two days in March
bringing a tiffin to a nightclub
a bikini and a sunburn
a midlife crisis on a motorbike
a new hairstyle and the same old problems
hiding from guests
a love of silence
a voice note eleven minutes long
a "small" wedding of 900 people
too much garlic before a kiss
a wife who is always right
staring at the ceiling
a couples' dance with visible anger
the ugliest cushion in Rajasthan
my browser history
Dad's leather jacket
the neighbour's very fit cousin
an unpaid parking fine
sweating through a white shirt
twenty years of silence about the sofa
a sexy accountant
a divorce party with a DJ
one more round
an aunty on a dating app
a wedding video nobody should watch
spying on the new neighbours
a love potion bought online
"we need to talk"
a boss who overshares
a really good cry
somebody else's chappals
the family secret, on loudspeaker
underwear drying on the balcony
a serious talk with a lizard
an affair with carbohydrates
a very long shower
a motivational speaker with no motivation
the in-laws' surprise visit
old love letters in the locker
a fancy dinner and loose motions
buying land in a place nobody can find
a rented tuxedo with someone's gum in it
a slow dance with a stranger
a fight over the last kebab
a husband who measures everything
the cheap seats
a farewell nobody cried at
matching pyjamas
sitting next to the ex's new partner
pretending to like the baby's name
an extremely flexible grandmother
the good china
two hours in front of the mirror
tequila on a Tuesday
a man bun
the security guard's knowing smile
a dance rehearsal gone too far
a proposal by PowerPoint
a nosy parrot
a ring from the wrong shop
unsolicited advice
eloping with the wedding planner
the smell of his gym bag
speaking English when angry
a tan line that needs explaining
a sudden "work trip" to Goa
the last page of the prenup
an extra guest in the family photo
revenge, served with mint chutney
a password that is still the ex's name
a very jealous cat
a handshake where a kiss should be
three hours of small talk
lying about your age, badly
the neighbour's hot tub
eating in bed
an open bar and closed minds
a leftover groom
one perfect evening in 1998
a wig that moves by itself
being "just friends"
the bedroom ceiling fan's strange noise
forty unread emails from HR
an aunty who has seen everything
crying at an advertisement
a marriage saved by two televisions
the last sensible decision I made
a kiss on the wrong cheek
a stolen glance and a stolen spoon
a secret snack drawer
an overqualified driver
a flirtatious autocorrect
free advice about the bedroom from Grandma
the best man's hip flask
shapewear and regret
nothing but a bow tie
sending roses to myself
dinner with both exes
a "digital detox" that lasted nine minutes
bad breath and big promises
a spa day with the enemy
a man who claps when the plane lands
`),
  },
  wild: {
    prompts: lines(`
The honeymoon suite came with champagne, rose petals and ____.
Nothing ruins sex faster than ____.
My safe word is ____.
The bedside drawer contains ____.
Foreplay in this house means ____.
What made the neighbours bang on the wall? ____.
Fifty shades of ____.
The best sex of my life involved ____.
I faked it because of ____.
My OnlyFans is mostly ____.
The strip club closed early because of ____.
What's hiding in the locked folder on my phone? ____.
He said it was seven inches. It was ____.
She screamed my name, and then ____.
The walk of shame is much easier with ____.
Tantra is just ____ with incense.
The Kama Sutra's lost chapter is about ____.
Instead of a condom, he had ____.
The one-night stand left behind ____.
Kinky? A little. Last week I tried ____.
The bachelor party ended with a lawyer, a goat and ____.
The bachelorette party's real budget went on ____.
My dirty talk is just ____.
Things you shouldn't shout during an orgasm: ____.
What gets me out of the mood? ____.
What gets me in the mood? ____.
We don't do it in the kitchen any more because of ____.
The vibrator broke, so I had to use ____.
The massage had a happy ending: ____.
Our threesome fell apart because of ____.
Viagra's lesser-known side effect is ____.
The nudist beach has only one rule: no ____.
My ex was terrible in bed, but great at ____.
The hotel charged us extra for ____.
I woke up naked, next to ____.
The doctor pulled on a glove and found ____.
Our sex tape is mostly ____.
His dating profile promised a beast. I got ____.
I sent a nude to the wrong group. They replied with ____.
Netflix and ____.
Marriage: where passion goes to become ____.
The handcuffs were a great idea until ____.
What does the lingerie shop keep under the counter? ____.
The sex therapist quit after hearing about ____.
The best lubricant is ____.
Friends with benefits is just ____ with extra steps.
In bed I am compared to ____.
My last hook-up ended with an apology and ____.
The morning after pill should come with ____.
The world's oldest profession is actually ____.
The role play got weird when he arrived as ____.
Eleven shots of tequila later: ____.
My tombstone will say: died doing ____.
What really happened in Goa? ____.
The airline has banned the mile-high club and ____.
The perfect breast-shaped object is ____.
Blindfolded, I still recognised ____.
What's long, hard and disappointing? ____.
What's wet, loud and gone in two minutes? ____.
She said size doesn't matter. Then she saw ____.
The brothel's loyalty card gets you ____.
The orgy was cancelled because nobody brought ____.
My biggest turn-on is a man with ____.
My biggest turn-on is a woman with ____.
The swingers' club in our building meets for ____.
I don't kiss and tell. I drink and describe ____.
The nurse asked how it got in there. I blamed ____.
Hell has a special room for people who enjoy ____.
The couple's costume was "a plumber and ____".
Safe sex means ____ and a locked door.
After the divorce, I found comfort in ____.
The pornstar retired to spend more time with ____.
The secret of lasting longer is thinking about ____.
Our anniversary: dinner, wine and thirty seconds of ____.
My tongue is famous for ____.
What happens in Vegas stays in Vegas, except ____.
The spanking stopped when he asked for ____.
My fetish has a name now. It's called ____.
The horniest thing about middle age is ____.
Next on the bucket list: ____ in a public place.
`),
    cards: lines(`
two minutes of enthusiasm and a nap
an orgasm so fake it won an award
handcuffs and no key
a condom that expired in 2011
morning wood
a vibrator with a low battery
sexting the landlord by mistake
doing it with socks on
a penis drawn on a legal document
loud sex and louder apologies
a deeply disappointing threesome
edible underwear, gone stale
the taste of regret and latex
an erection at a funeral
whipped cream in places it can't be washed off
a nipple with a mind of its own
moaning the wrong name
a strap-on in the lost property box
finishing first and falling asleep second
the wet patch
a stripper with a law degree
someone else's thong
spanking with a chappal
an unexpected finger
coming too early and leaving too late
a cucumber with a past
a hickey the size of Kerala
the wrong hole
naked yoga with the window open
a very thorough body search
chafing
a blow job interrupted by the doorbell
lube on a marble floor
a dominatrix who takes GST invoices
the walk of shame in last night's sherwani
a butt plug mistaken for a Christmas decoration
sex on a squeaky charpai
an orgy with bad catering
cold hands and hot wax
dry humping to the news channel jingle
a dick pic with a watermark
crying after sex
crying during sex
a pole dancer with vertigo
three fingers of rum and one of something else
body shots off a stranger with a rash
pubic hair in the soap
an open marriage and a closed bathroom door
a cramp at the worst possible second
being tied up and forgotten
performance anxiety
a sex swing held up by one screw
the queue at the clinic
a rash nobody wants to explain
a nude portrait in the living room
sweaty balls
boobs in slow motion
an ass that deserves its own postcode
a blindfold and the wrong husband
a lap dance from an accountant
rebound sex with a DJ
chocolate sauce and an ant problem
vibrating panties in a board meeting
a very hairy surprise
a gag reflex
moaning in Marathi
doggy style with a bad back
a quickie between two meetings
the pull-out method
a bed full of biscuit crumbs and shame
angry sex about the electricity bill
make-up sex, then another fight
the reverse cowgirl injury
a moustache ride
a hangover, a tattoo and a new spouse
foot stuff
skinny dipping in the society tank
the escort who only wanted to talk
an inflatable girlfriend with a puncture
a massage parlour with a punch card
nipple clamps from the hardware shop
a sex dream about the plumber
actual sex with the plumber
a leather harness under a business suit
testicles on cold steel
a full Brazilian and half a plan
sucking on the wrong end of a hookah
eating out, and not at a restaurant
a tongue with no sense of direction
a deflated ego and everything else
twelve inches of pure lies
a porn star's tax return
getting caught by the drone
having to use the safe word during small talk
a mirror on the ceiling
an adult film with excellent acting
sixty-nine unread messages
grinding on the wrong person
an all-male revue called "Dosa Boys"
the strange rash from the beach holiday
a condom on a banana, at work
erectile dysfunction with jazz hands
a horny pigeon
doing the walk of shame in the lift with the chairman
naked Twister with colleagues
a sponge bath from a man called Bunty
sex so quiet the dog slept through it
sex so loud the building clapped
massage oil that was actually mustard oil
a nude beach full of retired bankers
an erotic poem about parking
a used toy sold as "gently loved"
a pair of handcuffs at airport security
the clitoris, still undiscovered
a map to the clitoris
kegel exercises on the metro
a one-night stand who stayed until Thursday
begging
a whip, a chair and a very confused accountant
a naked man with a business idea
morning breath and round two
a spit-roasted chicken and other misunderstandings
free drinks and loose morals
sending "come over" to all contacts
a suspicious stain on the sofa
going commando at the temple of fitness
a boob job on EMI
a penis pump in the hand luggage
a bra that needs two engineers
hate sex with someone from marketing
the smell of sex and room freshener
falling off the bed mid-thrust
a full moon and a bare bottom
a stag party in a dental clinic
nothing but an apron
a nipple tassel in the dal
a stripper who knows my cousin
faking a headache
faking an orgasm to catch a train
the neighbours, live and uncensored
swallowing pride, among other things
a private dancer with public opinions
a peephole
tequila and terrible decisions
throwing up on someone you love
an STD test as a love language
vodka for breakfast
a wedding night with a commentator
a very small towel
the G-spot, allegedly
taking it out for some fresh air
a hot tub full of strangers' secrets
getting stuck in the leather trousers
a love handle used as a handle
long-distance sex with bad Wi-Fi
a fluffy tail attached to nobody knows what
a rented villa and no witnesses
licking honey off a hairy chest
moist handshakes
sex on the washing machine, spin cycle
the ex, one last time, again
a divorce, a Jacuzzi and a guy called Tony
the head game of a champion
an ice cube with a job to do
a nurse's costume and a real emergency
a foursome with two spectators
a very expensive bottom
a slap that both of us enjoyed
going down and never coming back
a penis-shaped cake for the office
passing out before the good part
sex in a hatchback
a bruise shaped like Sri Lanka
a stripper pole in a rented flat
an affair with two alibis
swinging both ways and missing twice
five minutes in a coat cupboard
an enormous pair of melons
a sausage party
the bill from the strip club
a filthy mouth and clean sheets
being ridden like a government scooter
a bouncer with soft hands
a waxing appointment gone wrong
an unsolicited moan
balls deep in a bad decision
a dirty weekend in a dry state
the horny half of a horse costume
a nude selfie with Dad's photo in the background
drunk texting the gynaecologist
a rubber glove and a wink
a lover with a stopwatch
my mother-in-law's knock on the door
an extremely public display of affection
group sex with minutes of the meeting
a mouthful
the thing we did with the ladle
a stiff drink and a stiff neighbour
the last clean pair of underwear
a hand job with a calloused hand
self-love, twice daily
getting off at the wrong station
sexy talk in the voice of a railway announcer
a thirst trap with no water
the bed that filed a complaint
an ugly, wonderful, sweaty mess
`),
  },
};
