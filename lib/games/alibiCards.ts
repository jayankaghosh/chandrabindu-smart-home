// Alibi: what you are accused of, what the detective asks, and the words to slip in.
const lines = (t: string) => t.trim().split("\n");
export const CRIMES = lines(`
All 300 samosas vanished from a wedding, and your jacket smells of chutney.
Someone taught the neighbour's parrot to insult the milkman, in your voice.
The museum's priceless vase now has a cactus in it. Your cactus.
The office aquarium is empty and you had fish for lunch.
A goat was driven through a toll booth in your car.
Someone replaced the mayor's portrait with yours. It is a very good portrait.
The town clock now runs 20 minutes late, exactly like you.
Every left shoe in the temple is missing, and you are wearing two of them.
The bride's elephant was found asleep in your garden.
A stranger gave a 40-minute speech at a funeral. Twelve people drew your face.
The hotel swimming pool is full of jelly. You own a jelly shop.
Someone sold the same scooter to nine people. You were seen waving goodbye to it.
The village cricket trophy was used to serve kheer at your house.
All the lifts in the building play one song. It is your song.
The zoo's penguin was in the front row at the cinema, with your ticket.
Somebody ironed the national news reader's trousers live on air.
The astrologer's crystal ball has been replaced with a pumpkin.
A statue in the park is wearing your grandmother's jewellery.
Someone entered your cat in the election, and it is winning.
The bakery's wedding cake has one perfect bite, and it fits your teeth.
The gym's weights were swapped for painted balloons, and you broke a record.
Every garden gnome in the street now stands facing your window.
The train left without its driver. He says you told him it was Sunday.
A famous painting has gained a moustache, and you have gained a pen.
The hill station's only snowman was arrested. He was in your fridge.
Somebody has been collecting rent from a public bench.
The orchestra's violins were full of popcorn at the interval.
You were found on the wrong island with the right treasure map.
All the traffic lights turned purple the day you got your new remote.
Somebody has married the same couple twice, and kept the envelopes both times.
`);
export const QUESTIONS = lines(`
Who can confirm that?
Then why were you running?
What were you wearing, and why that?
Why was your phone switched off?
What did you do right after that?
What is that stain on your sleeve?
Why did you tell your neighbour something else?
How do you explain the feather?
Where did the money come from?
Why were you smiling in the photo?
What did it smell like in there?
Who else was in the car?
Why did you leave by the window?
What did you eat that night?
How long have you known the goat?
Why did you buy eleven of them?
What were your exact last words to them?
So why did you come back?
What was in the big bag?
Why is there glitter on everything you own?
What would your mother say about this?
Why did you use a false name?
What noise did you hear?
And you didn't think that was strange?
`);
export const WORDS = lines(`
trampoline
accordion
penguin
moustache
pineapple
submarine
wheelbarrow
marmalade
tambourine
spaghetti
lighthouse
hippopotamus
chandelier
broccoli
parachute
crocodile
cardigan
volcano
ostrich
saxophone
kaleidoscope
pyjamas
walnut
cactus
telescope
harmonica
flamingo
bathtub
custard
chessboard
snorkel
meteorite
bagpipes
coconut
turnip
unicycle
stapler
tortoise
velvet
mermaid
toothpick
gladiator
doorbell
pumpkin
haystack
binoculars
slipper
wigwam
dentures
igloo
gondola
monocle
beetroot
cauldron
ladder
scarecrow
honeycomb
typewriter
nostril
elbow
hammock
buttermilk
xylophone
compass
anchor
squirrel
waterfall
mattress
perfume
catapult
`);
/** 18+: only used once the host has asked for it and everyone playing has said they are an adult. */
export const ADULT = {
  crimes: lines(`
The hotel's honeymoon bed collapsed at 3 am, and you were booked in alone.
A pair of handcuffs was found on your ceiling fan. Whose are they, and why the fan?
You were seen climbing out of your neighbour's bedroom window in a towel.
The stripper at the office party turned out to be you.
Somebody's bra is flying from the society's flagpole on Republic Day. It was your turn to raise the flag.
Your very private voice note was played at your cousin's engagement.
The massage parlour has framed your photo as "customer of the year".
You were found naked in a hotel lift, holding a pineapple.
A love letter to your boss was printed 400 times on the office printer, from your computer.
The caterer found lipstick on the wedding horse. Your shade.
You left the bachelor party with a tiger-print thong and came home with a goat.
Your dating profile uses your best friend's body and your uncle's job.
The nudist beach has banned you. Nobody has ever been banned before.
There are three toothbrushes in your bathroom, and you live alone.
A blow-up doll was found in your seat on the flight, wearing your seat belt.
Your ex, your boss and your dentist all have the same love poem from you.
The couple next door say the moaning at midnight comes from your flat. You say it's yoga.
Whipped cream was found on every door handle in the hotel, and you ordered nine cans.
You were caught kissing somebody in the wedding photo. It wasn't your partner. It wasn't your wedding.
The sauna had to be closed for a week after your visit.
A very rude statue has appeared in the park, and it has your nose.
Your search history was shown on the big screen at the annual meeting.
You came back from a "work trip" with a tan, a tattoo and somebody else's trousers.
The adult shop has a loyalty card in your name, and it's full.
`),
  questions: lines(`
What exactly were you wearing?
Who else was in the room, and how close were they?
Why did the neighbours hear you shout "yes"?
What was the oil for?
Where was your underwear at that moment?
Why did you give the name of your boss?
How long did it last? Be honest.
Did anybody take photos?
What did you whisper to the receptionist?
Why is there glitter on your chest?
Who tied the knots?
What does your partner think you were doing?
Why did you need so many candles?
Was it your first time?
What did you do with the handcuffs?
How do you explain the scratches on your back?
Why did you pay in cash?
What was the safe word?
Who is "Bunny" in your phone?
Why was the door locked from the inside?
What happened after the third bottle?
Would you do it again?
How did your shirt lose all its buttons?
Whose perfume is that?
`),
  words: lines(`
moist
naked
spank
nipple
lubricant
thong
moan
orgasm
cucumber
tongue
handcuffs
seductive
throbbing
leather
bottom
massage
virgin
melons
whip
stripper
horny
lipstick
kinky
condom
bedroom
juicy
flexible
sausage
hickey
stiff
goddess
tickle
blindfold
sweaty
peach
naughty
velvet
bareback
hot tub
cleavage
wet
banana
climax
corset
satin
aubergine
honeymoon
tight
feather
threesome
`),
};
