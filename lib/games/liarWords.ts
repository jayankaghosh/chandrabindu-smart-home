// The words of Secret word spy: what both are, everyone's word, and the spy's, either way round. Close enough that one clue could be about
// both, different enough that a careful question tells them apart.
import type { Level } from "./engine.ts";

export type Pair = [about: string, a: string, b: string];
const pairs = (t: string) => t.trim().split("\n").map((l) => l.split("|") as Pair);

/** adult is 18+: only used once the host has asked for it and everyone playing has said they are an adult. */
export const PAIRS: Record<Level | "adult", Pair[]> = {
  easy: pairs(`
Something to eat|Biryani|Pulao
Something to eat|Samosa|Kachori
Something to eat|Pizza|Naan
Something to eat|Jalebi|Imarti
Something to eat|Momo|Spring roll
Something to eat|Ice cream|Kulfi
Something to eat|Popcorn|Potato chips
Something to eat|Omelette|Pancake
Something to eat|Pickle|Chutney
Something to eat|Leftovers|Hospital food
An animal|Crocodile|Lizard
An animal|Owl|Bat
An animal|Camel|Horse
An animal|Octopus|Jellyfish
An animal|Peacock|Parrot
An animal|Penguin|Seal
An animal|Vulture|Crow
Something in the house|Mirror|Window
Something in the house|Fridge|Air conditioner
Something in the house|Pillow|Blanket
Something in the house|Candle|Torch
Something in the house|Broom|Vacuum cleaner
Something in the house|Doorbell|Alarm clock
Something in the house|Bucket|Bathtub
A place|Railway station|Airport
A place|Beach|Swimming pool
A place|Hospital|Dentist's clinic
A place|Library|Bookshop
A place|Cinema|Theatre
A place|Barber shop|Beauty parlour
A place|Museum|Art gallery
A place|Temple|Palace
A job|Pilot|Astronaut
A job|Magician|Pickpocket
A job|Teacher|Coach
A job|Judge|Referee
A job|Chef|Food critic
A job|Actor|Politician
A job|Detective|Journalist
Something to play|Chess|Carrom
Something to play|Badminton|Table tennis
Something to play|Kabaddi|Wrestling
Something to play|Hide and seek|Treasure hunt
Something to play|Bowling|Golf
Something to ride in|Bicycle|Scooter
Something to ride in|Submarine|Aeroplane
Something to ride in|Lift|Escalator
Something to ride in|Hot air balloon|Parachute
Something to ride in|Tram|Metro
Something you wear|Helmet|Turban
Something you wear|Sunglasses|Spectacles
Something you wear|Raincoat|Bathrobe
Something you wear|Slippers|Socks
Something you wear|Wristwatch|Bangles
A time or a day|Wedding|Engagement
A time or a day|Birthday|New Year's Eve
A time or a day|Monday morning|Exam day
A time or a day|Diwali|Christmas
A time or a day|Monsoon|Winter
Something that makes a sound|Thunder|Firecracker
Something that makes a sound|Snoring|Mixer grinder
Something that makes a sound|Mosquito|Drone
Something that makes a sound|Tabla|Heartbeat
Something to eat|Idli|Dhokla
Something to eat|Paratha|Dosa
Something to eat|Rasgulla|Gulab jamun
Something to eat|Noodles|Pasta
Something to eat|Burger|Sandwich
Something to eat|Vada pav|Pav bhaji
Something to eat|Mango|Papaya
Something to eat|Banana|Coconut
Something to eat|Chocolate|Fudge
Something to eat|Biscuit|Cake
Something to eat|Butter|Cheese
Something to eat|Paan|Chewing gum
An animal|Tiger|Leopard
An animal|Goat|Sheep
An animal|Monkey|Squirrel
An animal|Elephant|Rhinoceros
An animal|Tortoise|Snail
An animal|Frog|Lizard
An animal|Dolphin|Shark
An animal|Bee|Mosquito
An animal|Butterfly|Moth
An animal|Rabbit|Rat
Something in the house|Sofa|Bed
Something in the house|Ceiling fan|Cooler
Something in the house|Curtain|Bedsheet
Something in the house|Pressure cooker|Kettle
Something in the house|Doormat|Carpet
Something in the house|Television|Laptop
Something in the house|Toothbrush|Comb
Something in the house|Tap|Shower
Something in the house|Ladder|Stool
Something in the house|Iron|Toaster
A place|Zoo|Circus
A place|Hotel|Hostel
A place|School|Prison
A place|Gym|Playground
A place|Market|Mall
A place|Desert|Beach at noon
A place|Post office|Bank
A place|Garden|Forest
A place|Restaurant|Wedding buffet
A job|Tailor|Fashion designer
A job|Dentist|Barber
A job|Postman|Delivery rider
A job|Plumber|Electrician
A job|Bus driver|Taxi driver
A job|Farmer|Gardener
A job|Singer|DJ
A job|Security guard|Police officer
Something to play|Cricket|Baseball
Something to play|Football|Hockey
Something to play|Ludo|Snakes and ladders
Something to play|Cards|Tambola
Something to play|Kite flying|Fishing
Something to play|Swimming|Surfing
Something to play|Snooker|Marbles
Something to ride in|Auto rickshaw|Taxi
Something to ride in|Helicopter|Drone
Something to ride in|Houseboat|Cruise ship
Something to ride in|Bullock cart|Horse carriage
Something to ride in|Ambulance|Fire engine
Something to ride in|School bus|Night bus
Something to ride in|Skateboard|Roller skates
Something you wear|Saree|Lehenga
Something you wear|Necktie|Bow tie
Something you wear|Jeans|Leggings
Something you wear|Gloves|Mittens
Something you wear|Belt|Necklace
Something you wear|Lipstick|Nail polish
Something you wear|Wig|Hat
Something you wear|Perfume|Deodorant
A time or a day|Holi|Water park
A time or a day|Sunday|Public holiday
A time or a day|Midnight|Sunrise
A time or a day|Funeral|Farewell party
A time or a day|Power cut|Camping
A time or a day|Picnic|Train journey
A time or a day|Lunch break|Tea break
Something that makes a sound|Alarm clock|Pressure cooker whistle
Something that makes a sound|Piano|Harmonium
Something that makes a sound|Whistle|Car horn
Something that makes a sound|Violin|Cat fight
Something that makes a sound|Baby crying|Ambulance siren
Something that makes a sound|Ceiling fan|Helicopter
Something that makes a sound|Popcorn|Rain on a tin roof
`),
  hard: pairs(`
Something people feel|Jealousy|Pride
Something people feel|Boredom|Loneliness
Something people feel|Stage fright|First date nerves
Something people feel|Nostalgia|Homesickness
Something people do|Gossiping|Snooping
Something people do|Haggling|Begging
Something people do|Flirting|Showing off
Something people do|Daydreaming|Meditating
Something people do|Bluffing|Acting
Something about money|Pocket money|Salary
Something about money|Tip|Bribe
Something about money|Lottery ticket|Share market
Something about money|Loan|Credit card
Something at work|Job interview|Exam
Something at work|Video call|Phone call
Something at work|Sick leave|Holiday
Something at work|Office party|Wedding reception
Something you can't touch|A secret|A rumour
Something you can't touch|Luck|Karma
Something you can't touch|A shadow|A reflection
Something people feel|Guilt|Regret
Something people feel|Love|Obsession
Something people feel|Anger|Frustration
Something people feel|Relief|Happiness
Something people feel|Envy|Admiration
Something people feel|Shyness|Embarrassment
Something people feel|Excitement|Nervousness
Something people feel|Trust|Hope
Something people feel|Loneliness|Peace and quiet
Something people feel|Road rage|Hunger
Something people feel|Hangover|Jet lag
Something people do|Sulking|Silent treatment
Something people do|Procrastinating|Relaxing
Something people do|Name dropping|Bragging
Something people do|Apologising|Making excuses
Something people do|Dieting|Fasting
Something people do|Snoring|Sleep talking
Something people do|Eavesdropping|Stalking online
Something people do|Negotiating|Arguing
Something people do|Teasing|Bullying
Something people do|Proposing|Confessing
Something people do|Hoarding|Collecting
Something people do|Winking|Blinking
Something people do|Lying|Storytelling
Something about money|Discount|Free sample
Something about money|Pawn shop|Second-hand shop
Something about money|Income tax|Fine
Something about money|Inheritance|Lottery win
Something about money|Dowry|Wedding gift
Something about money|Rent|EMI
Something about money|Savings|Hidden cash
Something about money|Insurance|Gambling
Something about money|Donation|Investment
Something about money|Splitting the bill|Paying for everyone
Something at work|Resignation|Retirement
Something at work|Promotion|New job title
Something at work|Deadline|Expiry date
Something at work|Boss|Landlord
Something at work|Performance review|School report card
Something at work|Lunch thief|Pickpocket
Something at work|Intern|New neighbour
Something at work|Office gossip|News channel
Something at work|Team outing|School trip
Something at work|Working from home|Bunking
Something at work|Coffee machine|Water cooler
Something at work|Password|PIN
Something you can't touch|Silence|Darkness
Something you can't touch|An echo|A copycat
Something you can't touch|Gravity|Magnetism
Something you can't touch|Time|Youth
Something you can't touch|A dream|A memory
Something you can't touch|Fame|Reputation
Something you can't touch|A promise|A contract
Something you can't touch|A smell|A taste
Something you can't touch|The internet|Electricity
Something you can't touch|A joke|A pun
Something you can't touch|An opinion|A fact
Something you can't touch|A ghost|A soul
Something about love|First date|Job interview
Something about love|Crush|Celebrity crush
Something about love|Honeymoon|Holiday
Something about love|Love letter|Apology note
Something about love|Ex|Old school friend
Something about love|Arranged marriage|Blind date
Something about love|Break-up|Moving house
Something about love|Kiss|Hug
Something about love|Flirting|Being polite
Something about love|Wedding ring|Handcuffs
Something about love|Divorce|Retirement
Something about love|Dating app|Shopping app
Something at a party|Hangover|Food poisoning
Something at a party|Beer|Whisky
Something at a party|Karaoke|Bathroom singing
Something at a party|DJ|Radio host
Something at a party|Bouncer|Strict father
Something at a party|Selfie|Passport photo
Something at a party|Gatecrasher|Late guest
Something at a party|Birthday cake|Wedding cake
Something at a party|Dance floor|Boxing ring
Something at a party|Toast|Speech
Something people believe in|Horoscope|Weather forecast
Something people believe in|Ghosts|Aliens
Something people believe in|Luck|Skill
Something people believe in|Black cat|Broken mirror
Something people believe in|Palm reading|Personality test
Something people believe in|Heaven|A long holiday
Something people believe in|Superstition|Habit
Something people believe in|Miracle|Coincidence
Something people believe in|Curse|Bad luck
Something people believe in|Conspiracy theory|Gossip
`),
  adult: pairs(`
Someone at a party|Stripper|Belly dancer
Someone at a party|Ex|One-night stand
Someone at a party|Bouncer|Bodyguard
Someone at a party|Flirt|Player
Someone at a party|Sugar daddy|Rich uncle
Someone at a party|Bachelor|Groom
Something people wear|Lingerie|Bikini
Something people wear|Thong|G-string
Something people wear|Leather trousers|Wetsuit
Something people wear|Corset|Seat belt
Something people wear|Nurse costume|Maid costume
Something people wear|Blindfold|Sleep mask
Something in a bedroom drawer|Handcuffs|Rope
Something in a bedroom drawer|Vibrator|Electric toothbrush
Something in a bedroom drawer|Condom|Balloon
Something in a bedroom drawer|Massage oil|Lubricant
Something in a bedroom drawer|Love letter|Naughty photo
Something in a bedroom drawer|Feather|Whip
Something people do in private|Skinny dipping|Hot tub for two
Something people do in private|Sexting|Phone sex
Something people do in private|Foreplay|Cuddling
Something people do in private|Quickie|Nap
Something people do in private|Striptease|Lap dance
Something people do in private|Spanking|Massage
Something people do in private|Role play|Cosplay
Something people do in private|French kiss|Love bite
Something people do in private|Orgasm|Sneeze
Something people do in private|Make-up sex|Morning sex
A place for couples|Honeymoon suite|Love hotel
A place for couples|Nude beach|Sauna
A place for couples|Strip club|Nightclub
A place for couples|Back seat of a car|Cinema's last row
A place for couples|Waterbed|Trampoline
A place for couples|Hot tub|Bathtub
A love affair|Friends with benefits|Open marriage
A love affair|Affair|Holiday romance
A love affair|Threesome|Love triangle
A love affair|Booty call|Blind date
A love affair|Crush|Obsession with an ex
A love affair|Walk of shame|Late for work
A love affair|Friend zone|Waiting list
Something said to be good for love|Oysters|Strawberries
Something said to be good for love|Viagra|Strong coffee
Something said to be good for love|Champagne|Tequila
Something said to be good for love|Whipped cream|Melted chocolate
Something said to be good for love|Scented candles|Slow jazz
`),
};
/** Every word there is of one kind: what a caught spy chooses from. */
export const wordsAbout = (about: string): string[] => [...new Set(Object.values(PAIRS).flat().filter((p) => p[0] === about).flatMap((p) => p.slice(1)))];
