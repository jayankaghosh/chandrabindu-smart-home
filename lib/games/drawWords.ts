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
