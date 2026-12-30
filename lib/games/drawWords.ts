// What people get to draw. The first is what the drawer sees, the rest also count as a right guess.
export const DRAW_WORDS: string[][] = `
Auto rickshaw|Auto|Rickshaw|Tuk tuk
Umbrella|Chhata
Pressure cooker|Cooker
Ceiling fan|Fan
Bicycle|Cycle|Bike
Coconut tree|Palm tree|Coconut
Samosa|Singara
Jalebi|Jilipi
Ice cream|Cone
Elephant
Peacock
Kite
Snowman
Traffic jam
Traffic light|Signal
Tiger
Lion
Giraffe
Crocodile|Alligator
Octopus
Spider web|Web|Cobweb
Snail
Tortoise|Turtle
Penguin
Butterfly
Rabbit
Monkey
Camel
Dinosaur
Shark
Whale
Jellyfish
Bat
Owl
Rooster|Cock|Hen|Chicken
Duck
Parrot
Snake
Cactus
Sunflower
Rainbow
Volcano
Waterfall
Island
Mountain
Moon
Rocket
Aeroplane|Plane|Airplane
Helicopter
Hot air balloon|Balloon
Train
Steam engine
Tractor
Bullock cart
Sailing boat|Boat|Sailboat
Submarine
Bridge
Lighthouse
Taj Mahal
Igloo
Tent
Castle
Pyramid
Windmill
Temple
Swing
Slide
See-saw
Ladder
Stairs|Staircase
Door
Window
Chair
Sofa
Bed
Mosquito net
Mosquito
Television|TV
Remote control|Remote
Washing machine
Fridge|Refrigerator
Toaster
Kettle|Tea pot
Cup of tea|Tea|Chai
Rolling pin|Belan
Frying pan|Pan
Spoon
Fork
Knife
Pizza
Burger
Noodles
Fried egg|Egg
Rosogolla|Rasgulla
Banana
Pineapple
Watermelon
Mango
Grapes
Carrot
Mushroom
Birthday cake|Cake
Lollipop
Popcorn
Tabla|Drums|Drum
Guitar
Piano|Harmonium
Trumpet
Microphone
Cricket bat|Bat
Football
Carrom board|Carrom
Chess
Dice|Die
Skipping rope
Roller skates|Skates
Swimming pool|Swimming
Parachute
Ghost
Mermaid
Robot
Pirate
Clown
King
Queen
Astronaut
Policeman|Police
Barber|Haircut
Dentist
Bride
Moustache
Spectacles|Glasses
Saree|Sari
Bangles|Bangle
Slippers|Chappal|Flip flops
Socks
Hat
Backpack|Bag|School bag
Handbag|Purse
Key
Lock
Candle
Diya|Lamp
Torch|Flashlight
Light bulb|Bulb
Firecracker|Cracker|Rocket
Rangoli|Alpona
Garland
Broom|Jharu
Bucket
Toothbrush
Comb
Scissors
Hammer
Newspaper
Letter
Camera
Mobile phone|Phone|Mobile
Alarm clock|Clock
Calendar
Money
Lottery ticket
Selfie
Sneeze
Snoring|Sleeping
Yoga
Tug of war
Dancing|Dance
Fishing
Haunted house
Sandcastle
Scarecrow
Postman
Tooth fairy
Honey bee|Bee
Bird's nest|Nest
Treasure chest|Treasure
`.trim().split("\n").map((l) => l.split("|"));
/** For grown-ups: ideas, places and sayings rather than things. Worth more, for whoever draws them and whoever sees it. */
export const HARD_DRAW_WORDS: string[][] = `
Power cut|Load shedding|Blackout
Wi-Fi is down|No internet|No wifi
Lost luggage|Lost bag
Job interview|Interview
Monday morning|Monday
Midnight snack
Awkward silence|Silence
Blind date|First date|Date
Identity theft|Impostor
Jet lag
Déjà vu|Deja vu
Brain freeze
Road rage
Stage fright
Peer pressure
Cold shoulder
Couch potato
Early bird
Night owl
Black sheep
White elephant
Elephant in the room
Skeleton in the cupboard|Skeleton in the closet
Storm in a teacup
Cat out of the bag|Let the cat out of the bag
Raining cats and dogs
Piece of cake
Head in the clouds
Cold feet
Butterflies in the stomach|Butterflies
Two birds with one stone
Walking on eggshells
Crocodile tears
Wild goose chase
Spill the beans
Bull in a china shop
Needle in a haystack
Tip of the iceberg|Iceberg
Falling asleep in a meeting|Boring meeting|Meeting
Working from home
Traffic police
Wedding buffet|Buffet
Mother-in-law
Bargaining|Haggling
Gossip|Rumour
Hangover
Diet
Gym membership|Gym
New Year's resolution|Resolution
Retirement
Bankruptcy|Bankrupt
Inflation|Price rise
Income tax|Tax|Taxes
Election|Voting|Vote
Traffic fine|Speeding ticket
Password
Spam|Junk mail
Computer virus|Virus
Artificial intelligence|AI
Online shopping
Video call
Autocorrect
Low battery|Battery low
Queue jumping|Cutting the queue
Missed the train|Missing the train
Window seat
Middle seat
Seat belt|Seatbelt
Hitchhiking|Hitchhiker
Bermuda Triangle
Time machine|Time travel
Black hole
Gravity
Evolution
Global warming|Climate change
Big Bang
Northern Lights|Aurora
Solar eclipse|Eclipse
Lunar landing|Moon landing
Trojan horse
Mona Lisa
Titanic
Sherlock Holmes|Detective
Dracula|Vampire
Pirated film|Piracy
Plot twist
Film director|Director
Stunt double|Stuntman
Karaoke
One-man band
Air guitar
Statue of Liberty
Leaning Tower of Pisa|Tower of Pisa
Great Wall of China|Great Wall
Howrah Bridge
Kolkata tram|Tram
Durga Puja|Pandal
Gulab jamun
Pani puri|Golgappa|Phuchka
Filter coffee|Coffee
Street food
Cooking disaster|Burnt food
Secret recipe|Recipe
Food poisoning
Lost in translation|Translator
Lie detector
Witness
Prison break|Jailbreak
Bank robbery|Bank robber
Kidnapping|Kidnap
Bodyguard
Double agent|Spy
Poker face|Poker
Checkmate
Photo finish
Own goal
Third umpire|Umpire
Hat-trick|Hat trick
Marathon
Sleepwalking|Sleepwalker
Nightmare
Snooze button|Snooze
Bad hair day
Midlife crisis
Second-hand|Second hand
Expiry date|Expired
Domino effect|Dominoes
Balance|Work-life balance
Freedom
Jealousy|Jealous
Karma
Luck|Lucky
Echo
Invisible man|Invisible
Shadow
Secret
Promise
`.trim().split("\n").map((l) => l.split("|"));
