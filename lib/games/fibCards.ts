// Fake it: strange things that are true, and three lies about each that could be.
export interface Fib { q: string; a: string; lies: string[] }
export const FIBS: Fib[] = `
A group of flamingos is called a…|flamboyance|gossip|carnival|blush
Scotland's national animal is the…|unicorn|red deer|otter|golden eagle
Wombats are famous for poo in the shape of…|cubes|stars|rings|corkscrews
An octopus has three…|hearts|stomachs|tongues|ears
Botanically, a banana counts as a…|berry|nut|root|grass seed
In 1386 a French town put this on trial for murder|a pig|a church bell|a windmill|a goat
The inventor of the Pringles can had some of his ashes buried in…|a Pringles can|a potato field|a golf ball|a biscuit factory
Australia once lost a "war" against…|emus|rabbits|jellyfish|kangaroos
Before rubber, people erased pencil with…|bread|a wet feather|cheese rind|sheep's wool
Ketchup was sold in the 1830s as…|medicine|shoe polish|hair oil|paint
Sea otters sleep while holding…|hands|their breath|a fish|a rock
In Switzerland it's illegal to keep only one…|guinea pig|goldfish bowl|bicycle|cow bell
The dot over the letter i is called a…|tittle|jot stone|speck|pippin
Honey found in ancient Egyptian tombs was still…|good to eat|warm|bubbling|full of bees
The Eiffel Tower grows by up to 15 centimetres in…|summer|thunderstorms|leap years|a full moon
A day on Venus is longer than its…|year|night|month|summer
The heart of a shrimp is in its…|head|tail|back leg|claw
In Japan, a popular Christmas dinner comes from…|KFC|a vending machine|a train station|a fishing boat
Tug of war used to be…|an Olympic sport|a way to choose a king|a wedding ritual in Paris|punishment in the navy
The story goes that Napoleon was once attacked by a crowd of…|rabbits|geese|school children|bees
The unit called a "jiffy" is a real measure of…|time|butter|wind|cloth
The plastic tip of a shoelace is called an…|aglet|ornel|ibbet|ulster
In the Middle Ages, animals like this were painted fighting knights in book margins|snails|hedgehogs|ducks|moths
A bolt of lightning is about five times hotter than…|the surface of the Sun|lava|the centre of the Earth|a pizza oven
The King of Hearts is the only king in a pack of cards without a…|moustache|crown|sword|left ear
The shortest war in history, in 1896, lasted about…|40 minutes|two days|a weekend|one lunch
Sharks have existed longer than…|trees|the ocean|the Moon|sand
The smell after rain has a name:|petrichor|pluvia|humidessence|terrasol
In 1919 a street in Boston was flooded with…|molasses|beer foam|soup|purple ink
In 1518 people in Strasbourg could not stop…|dancing|laughing|sneezing|whispering
One of the astronauts smuggled this into space in 1965|a corned beef sandwich|a kitten|a harmonica full of whisky|a love letter from a spy
The first thing people made that broke the sound barrier was probably a…|whip|train whistle|cannon|skipping rope
Bluetooth is named after a…|Danish king|blue whale|dentist|parrot
Koalas have this, almost exactly like ours|fingerprints|eyebrows|wisdom teeth|dimples
Along with a sheep and a duck, the first balloon passengers in 1783 included…|a rooster|a cat|a mayor|a pig
The first thing sold by scanning a barcode, in 1974, was…|chewing gum|a tin of soup|a newspaper|razor blades
Cows are calmer when they are with their best…|friend|bell|pillow|song
The full name of Bangkok in Thai has more than 160…|letters|spellings|meanings|songs about it
Before alarm clocks, Britain had people whose job was to…|knock on windows to wake you|sing under your bed|ring your doorbell all night|throw bread at your door
A "baker's dozen" is…|thirteen|eleven|twenty|six and a half
An ostrich's eye is bigger than its…|brain|beak|heart|foot
A group of owls is called a…|parliament|night school|jury|library
Hawaiian pizza was invented in…|Canada|Hawaii|Portugal|a submarine
Barbie's surname is…|Roberts|Mattel|Malibu|Johnson
The Canary Islands are probably named after…|dogs|canaries|sugar cane|a pirate's daughter
Dalmatian puppies are born without…|spots|teeth marks|a sense of smell|whiskers
Under its fur, a polar bear's skin is…|black|pink|white|pale blue
Bubble wrap was first meant to be…|wallpaper|a swimming aid|a raincoat|a mattress
Play-Doh began its life as a…|wallpaper cleaner|baking dough|glue|dog toy
Nintendo started in 1889 by making…|playing cards|umbrellas|clocks|kites
Samsung started in 1938 by selling…|dried fish and noodles|radios|bicycles|sewing machines
The sign # is also called an…|octothorpe|quadrangle|ampersign|eightfold
Lego makes hundreds of millions of these a year, more than any car company|tyres|windscreens|steering wheels|number plates
The croissant came to France from…|Austria|Italy|Morocco|Belgium
`.trim().split("\n").map((l) => { const [q, a, ...lies] = l.split("|"); return { q, a, lies }; });
