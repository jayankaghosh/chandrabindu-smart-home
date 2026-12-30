// Act it out: things to be, with no words and no sounds.
import type { Card } from "./cards.ts";

const cards = (t: string): Card[] => t.trim().split("\n").map((word) => ({ word }));
export const DECK: Record<"easy" | "hard", Card[]> = {
  easy: cards(`
Eating very hot pani puri
Threading a needle
A penguin
Walking a dog that won't move
Taking the perfect selfie
A mosquito in the dark
Changing a baby's nappy
Riding a scooter in the rain
A sumo wrestler
Opening a jar that won't open
Sneaking home at 3 in the morning
A weightlifter
Brushing a crocodile's teeth
Trying to swat a fly
Being stuck in a lift
A robot running out of battery
Eating noodles with chopsticks for the first time
Parallel parking
Walking on hot sand
A cat pushing a glass off a table
Putting on jeans that are too small
Ironing a shirt
Bathing an unwilling dog
A traffic policeman
Stepping on a Lego brick
Watching a horror film
Bargaining at a market
A ballet dancer
Making a round roti
Bowling out the last batsman
Blowing out too many candles
Sleeping on a crowded train
A chicken laying an egg
Carrying too many shopping bags
Learning to swim
Getting an injection
A kangaroo
Playing the drums
Taking off a wet swimming costume
Milking a cow
Falling asleep in a meeting
Being chased by a goose
A snake charmer
A flight attendant's safety show
Putting up a tent in the wind
Walking on the moon
Getting a massage that hurts
Trying to get a waiter's attention
Hanging out the washing
A monkey stealing food
Riding a camel
Cutting onions
Pushing a door that says pull
A magician whose trick fails
Finding a hair in your food
Playing kabaddi
Looking for a phone that is in your hand
Tying a tie
A vampire at the dentist
Someone who has just sat on something wet
`),
  hard: cards(`
Pretending to understand modern art
Realising you replied all
Meeting your ex at a wedding
Laughing at your boss's joke
Smelling milk to see if it's gone off
Trying to look sober in front of your parents
A tourist who is completely lost but proud
Being the only one dancing
Waving back at someone who wasn't waving at you
Having a terrible haircut and saying you love it
A yoga teacher with a bad back
Trying to end a phone call with a relative
An action hero defusing a bomb
A very old rock star
A judge on a talent show who hates it
Watching your card get declined
Listening to an aunty ask about marriage
A mind reader who doesn't like what they see
Eating something awful the host cooked
Being an extra in a zombie film
A statue that needs to sneeze
Hiding from the landlord
Walking past a mirror and liking it
A cricket umpire who isn't sure
A model whose heel breaks
A detective with no clues
Pretending you know the words to the song
Arguing with a satnav
A spy ordering coffee
Two people sharing one umbrella
A wedding photographer in a hurry
Someone reading their own horoscope
Seeing the bill at an expensive restaurant
Trying to open crisps quietly in a cinema
A ghost nobody is afraid of
Falling in love with a samosa
Being in a slow-motion entrance
A surgeon who has lost something
Getting a surprise party you already knew about
A villain explaining the plan
A superhero whose costume itches
Trying to leave a party without saying goodbye
Pretending to work when the boss walks in
Karaoke with too much feeling
Holding in a laugh at a funeral
Assembling furniture without the instructions
An influencer reviewing water
A plant nobody waters
A bouncer who secretly wants to dance
Someone who has sent a message to the wrong person
Being hypnotised
A very bad ventriloquist
Trying to look taller in a photo
The last person picked for the team
A cat who has been told off
An astronaut with an itchy nose
Speed dating as a nervous person
Discovering the toilet paper is finished
A time traveller seeing a phone for the first time
Two rival chefs tasting each other's food
`),
};
export const TWISTS = ["Everything in slow motion", "Only from the waist up", "Without moving your arms", "As if you're underwater", "Very, very small", "With your back to them", "As a soap opera", "Sitting down the whole time", "Angrily", "As if you're on a catwalk"];
