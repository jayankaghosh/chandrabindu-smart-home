// Who am I?: names everybody knows, with a hint for when it takes too long.
export interface Who { name: string; hint: string; hard?: boolean }
const list = (t: string, hard = false): Who[] => t.trim().split("\n").map((l) => { const [name, hint] = l.split(": "); return { name, hint, ...(hard && { hard }) }; });
export const WHO: Who[] = [
  ...list(`
Shah Rukh Khan: Indian film star
Amitabh Bachchan: Indian film star
Sachin Tendulkar: Sport
Virat Kohli: Sport
MS Dhoni: Sport
Mahatma Gandhi: History
Albert Einstein: Science
Cleopatra: History
Napoleon: History
Michael Jackson: Music
Taylor Swift: Music
A. R. Rahman: Music
Lata Mangeshkar: Music
Lionel Messi: Sport
Usain Bolt: Sport
Charlie Chaplin: Old films
Marilyn Monroe: Old films
Mr. Bean: Made-up character on TV
Sherlock Holmes: Made-up character in books
Harry Potter: Made-up character in books
James Bond: Made-up character in films
Batman: Superhero
Spider-Man: Superhero
Wonder Woman: Superhero
Mickey Mouse: Cartoon
Shrek: Cartoon
Tom the cat: Cartoon
Pikachu: Cartoon
Homer Simpson: Cartoon
Doraemon: Cartoon
Chhota Bheem: Cartoon
Barbie: Toy
Gabbar Singh: Film villain
Darth Vader: Film villain
Dracula: Monster
Frankenstein's monster: Monster
King Kong: Monster
Godzilla: Monster
Santa Claus: Comes once a year
The Tooth Fairy: Comes at night
Cinderella: Fairy tale
Pinocchio: Fairy tale
Little Red Riding Hood: Fairy tale
Snow White: Fairy tale
Aladdin: Old story
Hanuman: Old story
Robin Hood: Old story
Tarzan: Old story
A zombie: Not quite alive
A mermaid: Half and half
A giraffe: Animal
A mosquito: Animal
A sloth: Animal
A samosa: Food
A slice of pizza: Food
A toilet brush: In the house
A pressure cooker: In the house
The Moon: Very far away
The Taj Mahal: Building
The Statue of Liberty: Building
`),
  ...list(`
Leonardo da Vinci: Art and science
Vincent van Gogh: Art
Frida Kahlo: Art
The Mona Lisa: Art
William Shakespeare: Writing
Rabindranath Tagore: Writing
Agatha Christie: Writing
Isaac Newton: Science
Marie Curie: Science
APJ Abdul Kalam: Science
Neil Armstrong: Travel
Christopher Columbus: Travel
Julius Caesar: History
Genghis Khan: History
Rani Lakshmibai: History
Queen Elizabeth II: History
Akbar: History
Freddie Mercury: Music
Elvis Presley: Music
Kishore Kumar: Music
Beethoven: Music
Adele: Music
Rajinikanth: Indian film star
Sridevi: Indian film star
Alfred Hitchcock: Old films
Bruce Lee: Films and fighting
Muhammad Ali: Sport
Serena Williams: Sport
PV Sindhu: Sport
Gordon Ramsay: Food on TV
David Attenborough: Animals on TV
Oprah Winfrey: Talking on TV
Walter White: Made-up character on TV
Jon Snow: Made-up character on TV
Sheldon Cooper: Made-up character on TV
Hannibal Lecter: Film villain
The Joker: Film villain
Mogambo: Film villain
Voldemort: Film villain
Gollum: Made-up character in books
Mowgli: Made-up character in books
Medusa: Old story
Zeus: Old story
Birbal: Old story
Betaal: Old story
The Loch Ness Monster: Perhaps not real
A Yeti: Perhaps not real
An alien: Perhaps not real
Your landlord: Someone you know
A wedding DJ: A job
A traffic policeman: A job
An astrologer: A job
A black hole: Very far away
A Wi-Fi router: In the house
The last biscuit in the packet: Food
The Leaning Tower of Pisa: Building
`, true),
];
/** 18+: only used once the host has asked for it and everyone playing has said they are an adult. People from stories, kinds of people and things: nobody real and living. */
export const ADULT: Who[] = list(`
Casanova: A famous lover
Romeo: He dies for love
Mata Hari: She danced, and spied
A vampire with a crush: He goes for the neck
Cupid: He shoots people
Aphrodite: A goddess
Don Juan: A famous lover
Eve: The first
A stripper: A job
A bachelor party: An event
The ex: You try to forget them
A one-night stand: It doesn't last
A condom: It comes in a small packet
A vibrator: It lives in a drawer
Handcuffs: They need a key
The other woman: She is a secret
A sugar daddy: He pays
The best man: He is at a wedding
A bra: Clothing
A thong: Clothing, only just
Whipped cream: Food, usually
A nudist: A kind of person
A gigolo: A job
The hot neighbour: A kind of person
A love bite: It fades
A waterbed: Furniture
A hot tub: It bubbles
A lap dance: It costs money
Viagra: It is blue
A dating app: It is on your phone
A jealous husband: A kind of person
A mistress: A kind of person
A massage therapist: A job
The Kamasutra: A book
A pole dancer: A job
A naughty photo: Handle with care
A blow-up doll: She never complains
A nude model: A job
A wedding night: It happens once, hopefully
The hangover: The next morning
A love letter: On paper
Leather trousers: Clothing
A mirror on the ceiling: Part of a room
A shirtless firefighter: He is on a calendar
A flirty bartender: A job
A mother-in-law on the honeymoon: Nobody invited her
A blindfold: You wear it
The first kiss: You remember it
A cougar: An animal, or not
A romance novel: It has a man with no shirt on it
`);
