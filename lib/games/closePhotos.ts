/**
 * The pictures of Too close. Their place in this list is their number in public/games/close/p, so add new ones
 * at the end: `<n>-0.webp` to `<n>-3.webp` are the four pieces, `<n>.webp` the whole square picture. `at` is the
 * circle of the first piece on the whole picture: its middle and radius, as parts of the side.
 */
export interface ClosePhoto { name: string; answers: string[]; hints: string[]; at: number[] }

export const CLOSE_PHOTOS: ClosePhoto[] = [
  { name: "a pineapple", answers: ["pineapple", "ananas"], hints: ["It has a crown but no kingdom", "People fight about it on pizza", "Spiky outside, sweet and yellow inside"], at: [0.5, 0.6, 0.065] },
  { name: "a cat", answers: ["cat", "kitten", "billi"], hints: ["It thinks it owns the house", "It lands on its feet", "It says meow"], at: [0.44, 0.6, 0.065] },
  { name: "a coconut", answers: ["coconut", "nariyal", "narkel"], hints: ["It can fall on your head at the beach", "You can drink it, eat it and oil your hair with it", "Hairy brown shell, white inside"], at: [0.16, 0.62, 0.065] },
  { name: "a dandelion", answers: ["dandelion", "dandelion clock", "blowball"], hints: ["Make a wish", "One breath and it is gone", "A fluffy white ball of seeds"], at: [0.36, 0.42, 0.065] },
  { name: "a dragonfly", answers: ["dragonfly", "dragon fly"], hints: ["It was here before the dinosaurs", "It hangs over ponds like a tiny helicopter", "Four see-through wings and a long thin tail"], at: [0.5, 0.44, 0.065] },
  { name: "an elephant", answers: ["elephant", "hathi", "hati"], hints: ["It never forgets", "It is afraid of mice, they say", "Big ears and a trunk"], at: [0.62, 0.3, 0.065] },
  { name: "a football", answers: ["football", "soccer ball", "soccerball"], hints: ["Twenty-two people chase it", "Hands off, unless you are the goalkeeper", "Black and white, and it gets kicked"], at: [0.55, 0.45, 0.065] },
  { name: "a giraffe", answers: ["giraffe", "jiraf"], hints: ["It sleeps standing up, and barely", "It eats from the top of the tree", "The longest neck in the zoo"], at: [0.72, 0.68, 0.065] },
  { name: "a golf ball", answers: ["golf ball", "golfball", "golf"], hints: ["It has over three hundred dimples", "People hit it, then go for a long walk", "It ends up in a small hole with a flag"], at: [0.42, 0.67, 0.065] },
  { name: "an owl", answers: ["owl", "ullu", "eagle owl"], hints: ["It works the night shift", "It can look right behind itself", "Wise, with huge round eyes. Hoot"], at: [0.5, 0.8, 0.065] },
  { name: "a parrot", answers: ["parrot", "macaw", "tota"], hints: ["It repeats what you say", "Pirates like to keep one", "A bright bird with a curved beak"], at: [0.72, 0.68, 0.065] },
  { name: "a peacock", answers: ["peacock", "mor", "mayur", "peafowl"], hints: ["It dances when it rains", "The national bird of India", "A blue neck and a fan of eyes"], at: [0.42, 0.6, 0.065] },
  { name: "a pine cone", answers: ["pine cone", "pinecone", "conifer cone", "fir cone"], hints: ["It opens when it is dry and shuts when it is wet", "You find it on a walk in the hills", "It falls off a Christmas tree"], at: [0.45, 0.57, 0.065] },
  { name: "a snail", answers: ["snail", "ghonga"], hints: ["It carries its house", "It is never in a hurry", "A spiral shell and a slimy trail"], at: [0.52, 0.62, 0.065] },
  { name: "a bicycle", answers: ["bicycle", "bike", "cycle", "racing bike"], hints: ["It stays up as long as you keep going", "It runs on breakfast", "Two wheels, two pedals and a bell"], at: [0.42, 0.72, 0.065] },
  { name: "blueberries", answers: ["blueberries", "blueberry"], hints: ["They turn your tongue a funny colour", "They love a muffin", "Small, round, and named after their colour"], at: [0.5, 0.55, 0.065] },
  { name: "a light bulb", answers: ["light bulb", "bulb", "lightbulb", "lamp", "filament"], hints: ["It appears over your head when you have an idea", "Edison gets the credit", "Screw it in, switch it on"], at: [0.5, 0.45, 0.065] },
  { name: "a burger", answers: ["burger", "hamburger", "cheeseburger"], hints: ["It is always taller in the advert", "You need both hands and a napkin", "A bun, a patty and some lettuce"], at: [0.68, 0.5, 0.065] },
  { name: "a chess set", answers: ["chess set", "chess", "chess pieces", "chess board", "king", "shatranj"], hints: ["Two armies, no blood", "It was born in India", "Pawns, knights, and a queen who does all the work"], at: [0.5, 0.62, 0.065] },
  { name: "coins", answers: ["coins", "coin", "money", "stack of coins", "change"], hints: ["It never stays in your pocket for long", "Heads or tails?", "You get it back as change"], at: [0.43, 0.72, 0.065] },
  { name: "a doughnut", answers: ["doughnut", "donut"], hints: ["The best part is missing", "The police in films love it", "Fried, sugary, and with a hole"], at: [0.68, 0.62, 0.065] },
  { name: "eggs", answers: ["eggs", "egg", "anda", "dim"], hints: ["Which came first?", "Do not put them all in one basket", "Boiled, fried or scrambled"], at: [0.4, 0.18, 0.065] },
  { name: "the Eiffel Tower", answers: ["eiffel tower", "eiffel", "tower paris"], hints: ["It was meant to stand for only twenty years", "It grows a little taller in summer", "The tallest thing in Paris"], at: [0.5, 0.62, 0.065] },
  { name: "a flamingo", answers: ["flamingo"], hints: ["It is what it eats", "It often stands on one leg", "A tall pink bird"], at: [0.45, 0.62, 0.065] },
  { name: "garlic", answers: ["garlic", "lahsun", "rosun", "garlic cloves"], hints: ["You can smell who had it", "Vampires can't stand it", "It comes in cloves"], at: [0.38, 0.35, 0.065] },
];
