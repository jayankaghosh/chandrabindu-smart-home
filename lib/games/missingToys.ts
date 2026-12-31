// The toys of What's missing?: public/games/missing/<id>.webp. `mono` ones look much the same in another colour, so they never change theirs.
export interface Toy { id: string; name: string; mono?: true }
export const TOYS: Toy[] = [
  { id: "ball", name: "Football" }, { id: "boots", name: "Boots" }, { id: "bulb", name: "Light bulb" }, { id: "camera", name: "Camera" },
  { id: "clock", name: "Alarm clock" }, { id: "duck", name: "Duck" }, { id: "elephant", name: "Elephant" }, { id: "fruit", name: "Pomegranate" },
  { id: "hat", name: "Hat" }, { id: "vase", name: "Vase" }, { id: "watch", name: "Pocket watch", mono: true }, { id: "hammer", name: "Hammer" },
  { id: "magnifier", name: "Magnifying glass" }, { id: "megaphone", name: "Megaphone" }, { id: "trap", name: "Mousetrap" }, { id: "cups", name: "Trophies", mono: true },
  { id: "tv", name: "Television" }, { id: "chest", name: "Treasure chest" }, { id: "buzzer", name: "Red button" }, { id: "glass", name: "Hourglass" },
  { id: "bottle", name: "Bottle" }, { id: "cricket", name: "Cricket ball" }, { id: "parrot", name: "Parrot" }, { id: "owl", name: "Owl" },
  { id: "umbrella", name: "Umbrella" }, { id: "car", name: "Car" }, { id: "boat", name: "Sailing boat" }, { id: "rocket", name: "Rocket" },
  { id: "teapot", name: "Teapot" }, { id: "cupcake", name: "Cupcake" }, { id: "icecream", name: "Ice cream" }, { id: "kite", name: "Kite" },
  { id: "guitar", name: "Guitar" }, { id: "drum", name: "Drum" }, { id: "key", name: "Key", mono: true }, { id: "book", name: "Book" },
  { id: "cactus", name: "Cactus" }, { id: "mushroom", name: "Mushroom" }, { id: "carrot", name: "Carrot" }, { id: "doughnut", name: "Doughnut" },
  { id: "snail", name: "Snail" }, { id: "fish", name: "Fish" }, { id: "snowman", name: "Snowman", mono: true }, { id: "robot", name: "Robot" },
  { id: "crown", name: "Crown", mono: true }, { id: "gift", name: "Present" }, { id: "bucket", name: "Bucket" }, { id: "train", name: "Steam engine" },
];
