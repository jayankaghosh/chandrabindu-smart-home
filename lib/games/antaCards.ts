// The cards of Antakshari: single words with what they mean, and things a song can be about. Never a line of a song: nothing here but dictionary words.
export interface Word { word: string; means: string }
const words = (l: string): Word[] => l.trim().split("\n").map((x) => { const [word, means] = x.split("|").map((y) => y.trim()); return { word, means }; });

/** Letters songs start with easily, whatever the language. */
export const LETTERS = { easy: [..."MKTDJPHABSNR"], hard: [..."GCEIUOLYBVFZW"] };
/** What the judges can choose from when a song ends: Q and X would end the game. */
export const ENDS = [..."ABCDEFGHIJKLMNOPRSTUVWYZ"];

export const WORDS = {
  easy: words(`Dil | heart
Pyaar | love
Raat | night
Chand | moon
Aankhen | eyes
Zindagi | life
Dost | friend
Baarish | rain
Sapna | dream
Hawa | wind
Dhoop | sunshine
Rang | colour
Mausam | season or weather
Tum | you
Naam | name
Phool | flower
Sanam | beloved
Ishq | deep love
Din | day
Haath | hand
Taare | stars
Duniya | world
Aaj | today
Gaana | song
Raja | king
Paani | water
Ghar | home
Maa | mother
Baby | baby
Saath | together`),
  hard: words(`Kaagaz | paper
Chashma | glasses
Jhumka | earring
Khidki | window
Chai | tea
Gaadi | car or train
Ungli | finger
Bazaar | market
Doctor | doctor
Sheesha | mirror
Chaabi | key
Rumaal | handkerchief
Telephone | telephone
Mirchi | chilli
Namak | salt
Sona | gold, or to sleep
Kursi | chair
Topi | hat or cap
Kitaab | book
Machhli | fish
Ghoda | horse
Jungle | forest
Neend | sleep
Dhuaan | smoke
Paisa | money
Chudiyan | bangles
Darwaza | door
Gulaab | rose
Samundar | ocean
Saal | year`),
};

export const THEMES = {
  easy: ["A song about rain", "A song for a wedding", "A song about friends", "A lullaby, or a song a child would love", "A song everyone dances to", "A song about the moon or the stars", "A sad song", "A song for a festival", "A song about a mother or a father", "A song from an animated film", "A song from a film with one word for a name", "A song older than everyone on your team", "A song about a journey", "A song from this year or last year", "A song that names a colour", "A song about eyes", "A song you know from school", "A song from a cricket or sports film", "A patriotic song", "A song about food or drink", "A song about night", "A duet", "A song in a language you can't speak", "A song from a TV show or an advert"],
  hard: ["A song from a film with a number in its name", "A song on a train, a bus or a bike", "A song that names a city", "A song with someone's name in it", "A song about money", "A song from a film nobody should have made", "A song in Punjabi", "A song in Tamil, Telugu, Malayalam or Kannada", "A song in Bengali or Marathi", "A song from the 1970s", "A song from the 1980s", "A song from the 1990s", "A song a villain or a comedian sings", "A song set in the snow", "A qawwali or a ghazal", "A song from a film with a one-word sequel, like 2 or 3", "A song that names an animal", "A song that says a number", "A song that names a day or a month", "A song about a shop, a market or shopping", "A song that whistles or hums", "A remix of an older song", "A song where the hero is drunk", "A song about a letter or a phone call", "A song sung by its own actor", "A song whose film you haven't seen"],
};
