// The secret words, by what everyone (the liar too) is told they are. Things the whole family knows.
export const WORDS: Record<string, string[]> = {
  "Something to eat": ["Biryani", "Samosa", "Pizza", "Dosa", "Ice cream", "Jalebi", "Momo", "Omelette", "Popcorn", "Pickle", "Rasgulla", "Noodles"],
  "An animal": ["Elephant", "Peacock", "Crocodile", "Monkey", "Penguin", "Camel", "Octopus", "Tiger", "Goat", "Giraffe", "Squirrel", "Owl"],
  "Something in the house": ["Pressure cooker", "Mirror", "Ceiling fan", "Fridge", "Doorbell", "Pillow", "Umbrella", "Bucket", "Iron", "Curtain", "Candle", "Broom"],
  "A place": ["Railway station", "Beach", "Hospital", "Cinema", "Airport", "Temple", "Zoo", "Library", "Swimming pool", "Barber shop", "Museum", "Petrol pump"],
  "A job": ["Teacher", "Dentist", "Pilot", "Tailor", "Magician", "Plumber", "Chef", "Lifeguard", "Postman", "Astronaut", "Judge", "Farmer"],
  "Something to play": ["Football", "Cricket", "Chess", "Carrom", "Kite flying", "Badminton", "Hide and seek", "Kabaddi", "Bowling", "Snooker", "Table tennis", "Ludo"],
  "Something to ride in": ["Auto rickshaw", "Aeroplane", "Bicycle", "Submarine", "Bullock cart", "Helicopter", "Tram", "Lift", "Fire engine", "Hot air balloon", "Skateboard", "Houseboat"],
  "Something you wear": ["Saree", "Sunglasses", "Helmet", "Slippers", "Necktie", "Raincoat", "Wristwatch", "Turban", "Gloves", "Bangles", "Jeans", "Nightdress"],
  "A time or a day": ["Diwali", "Monday morning", "Birthday", "Wedding", "Exam day", "Monsoon", "Holi", "Power cut", "Summer holidays", "New Year's Eve", "Picnic", "First day at school"],
  "Something that makes a sound": ["Tabla", "Alarm clock", "Pressure horn", "Thunder", "Whistle", "Piano", "Mosquito", "Vacuum cleaner", "Snoring", "Firecracker", "Harmonium", "Mixer grinder"],
};
/** Harder to be sure about: added for a table of grown-ups. */
const MORE: Record<string, string[]> = {
  "Something to eat": ["Leftovers", "Airline meal", "Paan", "Sushi", "Hospital food", "Free samples"],
  "An animal": ["Chameleon", "Vulture", "House lizard", "Street dog", "Pigeon", "Sloth"],
  "Something in the house": ["Wi-Fi router", "Junk drawer", "Spare key", "Doormat", "Exercise bike", "Guest towel"],
  "A place": ["Lift that is stuck", "Passport office", "Dentist's waiting room", "Wedding buffet", "Night bus", "Lost luggage counter"],
  "A job": ["Food critic", "Wedding photographer", "Spy", "Weather forecaster", "Politician", "Stunt double"],
  "Something people feel": ["Jealousy", "Stage fright", "Homesickness", "Boredom", "Relief", "Guilt", "Love at first sight", "Nostalgia", "Road rage", "Pride"],
  "Something people do": ["Gossiping", "Haggling", "Snooping", "Procrastinating", "Flirting", "Bluffing", "Queue jumping", "Name dropping", "Daydreaming", "Sulking"],
  "Something about money": ["Pocket money", "Credit card bill", "Lottery ticket", "Income tax", "Pawn shop", "Tip", "Discount", "Loan", "Salary day", "Bribe"],
  "Something at work": ["Job interview", "Office party", "Video call", "Deadline", "Sick leave", "Resignation letter", "Coffee machine", "The boss's chair", "Password", "Monday meeting"],
  "Something you can't touch": ["Gravity", "A secret", "Password", "An echo", "A rumour", "Karma", "Silence", "A shadow", "Time", "Luck"],
};
export const HARD_WORDS: Record<string, string[]> = Object.fromEntries([...new Set([...Object.keys(WORDS), ...Object.keys(MORE)])].map((k) => [k, [...(WORDS[k] ?? []), ...(MORE[k] ?? [])]]));

/** Two words one clue could be about. When nobody is told who the odd one out is, everyone has one of them and one player the other. */
export const TWINS: [string, string, string][] = `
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
`.trim().split("\n").map((l) => l.split("|") as [string, string, string]);
