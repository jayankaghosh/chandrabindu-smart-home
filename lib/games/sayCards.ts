// Don't say it: the word, then the five that can't be said.
import type { Card } from "./cards.ts";

const cards = (t: string): Card[] => t.trim().split("\n").map((l) => { const [word, ban] = l.split(": "); return { word, ban: ban.split(", ") }; });
export const DECK: Record<"easy" | "hard", Card[]> = {
  easy: cards(`
Umbrella: rain, wet, open, handle, monsoon
Auto rickshaw: three, wheels, meter, driver, yellow
Pressure cooker: whistle, kitchen, dal, steam, lid
Honeymoon: wedding, couple, trip, married, hotel
Alarm clock: morning, wake, snooze, ring, sleep
Pani puri: water, street, spicy, crispy, eat
Mosquito: bite, blood, buzz, night, malaria
Lift: up, down, floor, button, building
Selfie: photo, phone, camera, yourself, front
Hangover: drink, morning, headache, party, alcohol
Traffic jam: cars, road, stuck, late, horn
Mother-in-law: wife, husband, marriage, family, saas
Gym: weights, muscles, exercise, body, membership
Pillow: bed, head, sleep, soft, cover
Cricket: bat, ball, wicket, Kohli, run
Password: login, secret, forget, email, type
Haircut: barber, scissors, short, salon, trim
Ice cream: cold, sweet, cone, melt, vanilla
Diwali: lights, crackers, festival, sweets, diya
Remote control: TV, channel, button, battery, sofa
Snoring: sleep, noise, night, nose, loud
Wedding: bride, groom, marry, guests, ring
Passport: travel, country, visa, airport, photo
Biryani: rice, chicken, Hyderabad, spicy, dum
Office: work, boss, desk, job, Monday
Diet: food, weight, eat, thin, salad
Helmet: head, bike, safety, police, wear
Samosa: potato, triangle, fried, chutney, snack
Vampire: blood, teeth, Dracula, night, bite
Dentist: teeth, doctor, drill, pain, mouth
Jackpot: lottery, money, win, casino, lucky
Karaoke: sing, song, microphone, lyrics, music
Goa: beach, sea, party, holiday, Portuguese
Landlord: rent, house, owner, deposit, flat
Photocopy: paper, machine, Xerox, same, print
Fish: water, swim, sea, tank, eat
Astrologer: stars, future, predict, planets, horoscope
Pickle: mango, jar, oil, spicy, achar
Swimming pool: water, dive, blue, hotel, chlorine
Handbag: carry, woman, shoulder, purse, leather
Ghost: dead, scary, white, haunted, spirit
Wi-Fi: internet, router, password, signal, connect
Tattoo: ink, skin, needle, permanent, arm
Lipstick: red, lips, makeup, colour, kiss
Sunglasses: eyes, sun, dark, wear, cool
Monkey: banana, tree, tail, animal, climb
Birthday: cake, candles, gift, age, born
Laundry: clothes, wash, machine, dirty, iron
Tea: chai, milk, sugar, cup, hot
Fever: hot, temperature, sick, thermometer, doctor
Bald: hair, head, shiny, wig, man
Parking: car, space, ticket, stop, basement
Pizza: cheese, Italian, slice, Domino's, round
Yoga: pose, stretch, breathe, mat, Ramdev
Sofa: sit, living room, cushion, couch, comfortable
Curtain: window, cloth, sunlight, hang, close
Milkman: morning, cow, deliver, packet, bottle
Bucket: water, bath, mug, plastic, fill
Popcorn: cinema, corn, butter, pop, snack
Lizard: wall, tail, reptile, insect, green
`),
  hard: cards(`
Small talk: weather, chat, boring, strangers, polite
Jealousy: envy, green, partner, love, other
Awkward silence: quiet, talk, nobody, uncomfortable, conversation
Fashionably late: time, party, arrive, style, clock
Gossip: talk, secret, people, aunty, rumour
Midlife crisis: forty, age, sports car, old, young
Peer pressure: friends, force, smoke, school, everyone
Blind date: meet, stranger, dinner, love, Tinder
Karma: do, back, good, bad, deserve
Sarcasm: opposite, mean, joke, Chandler, serious
Overthinking: mind, worry, night, thoughts, brain
Ghosting: reply, message, disappear, dating, stop
Conspiracy theory: moon, secret, government, believe, truth
Stage fright: audience, nervous, scared, perform, speak
Plot twist: film, story, ending, surprise, unexpected
Placebo: medicine, fake, pill, effect, doctor
Nostalgia: past, memory, old, childhood, remember
Irony: opposite, situation, Alanis, funny, expect
Deadline: time, work, finish, submit, late
White lie: truth, small, colour, false, tell
Comfort zone: outside, safe, step, easy, new
Networking: people, business, contacts, LinkedIn, event
Second-hand embarrassment: cringe, shame, other, feel, watch
Procrastination: later, lazy, delay, work, tomorrow
Loophole: law, rule, find, trick, tax
Poker face: cards, expression, Gaga, bluff, hide
Impulse buying: shop, sale, money, online, need
Power nap: sleep, short, minutes, afternoon, tired
Terms and conditions: accept, read, agree, website, long
Baggage claim: airport, belt, suitcase, wait, flight
Emotional support: help, friend, cry, dog, feelings
Guilty pleasure: secret, enjoy, embarrassed, love, bad
Autocorrect: phone, spelling, type, wrong, message
Inflation: price, money, expensive, economy, rise
Third wheel: couple, date, extra, alone, bicycle
Reality show: TV, Bigg Boss, contestants, drama, scripted
Déjà vu: again, before, feel, happened, French
Mansplaining: explain, woman, man, already, know
Arranged marriage: parents, love, wedding, biodata, matrimonial
Fake news: WhatsApp, true, media, forward, believe
Black market: illegal, sell, buy, ticket, colour
Backseat driver: car, passenger, steer, front, tell
Silent treatment: talk, angry, ignore, partner, quiet
Wardrobe malfunction: clothes, tear, Janet, stage, embarrassing
Moral of the story: lesson, learn, end, tale, teach
Office politics: boss, promotion, colleagues, work, credit
Free will: choose, destiny, decide, God, philosophy
Beginner's luck: first, win, new, game, chance
Catfish: online, profile, fake, dating, photo
Bucket list: die, things, before, do, travel
Passive aggressive: angry, note, polite, indirect, fine
Time zone: hour, country, clock, jet lag, different
Food coma: eat, sleep, full, lunch, tired
Double meaning: joke, dirty, two, words, innuendo
Elephant in the room: animal, obvious, ignore, big, nobody
Devil's advocate: argue, opposite, lawyer, evil, side
Cold feet: wedding, nervous, socks, run, doubt
Wishful thinking: hope, dream, want, unlikely, positive
Trust issues: believe, cheat, relationship, partner, doubt
Main character energy: film, important, hero, centre, attention
`),
};
export const TWISTS = ["Whisper every word", "Keep your eyes closed", "Speak like a news reader", "Only three words at a time", "Sound heartbroken about it", "No hands: sit on them", "Speak as if you're on a bad phone line", "Sell it like a TV advert", "Stand on one leg", "Answer every guess with \"interesting\" first"];
/** 18+: only dealt once the host has asked for it and the player has said they are an adult. */
export const ADULT: Card[] = cards(`
Handcuffs: police, lock, key, wrists, tie
One-night stand: sex, stranger, morning, once, bar
Condom: safe, rubber, protection, sex, chemist
Foreplay: before, sex, kiss, touch, start
Striptease: clothes, dance, take off, slowly, club
Kamasutra: positions, book, sex, ancient, India
Orgasm: finish, climax, sex, fake, scream
Hickey: neck, love, bite, mark, scarf
Lap dance: club, stripper, sit, legs, money
Friends with benefits: sex, relationship, just, casual, feelings
Skinny dipping: naked, swim, pool, sea, night
Walk of shame: morning, night, clothes, home, last
Lingerie: underwear, lace, bra, sexy, wear
Aphrodisiac: oysters, chocolate, mood, food, desire
Threesome: trio, two, sex, couple, extra
Dirty talk: words, bed, say, whisper, phone
Blindfold: eyes, see, dark, cover, tie
Quickie: fast, sex, lunch, minutes, short
Vibrator: toy, battery, buzz, pleasure, women
Viagra: pill, blue, old, up, men
Nude beach: clothes, sand, naked, sea, swimsuit
Sexting: phone, message, photo, send, naughty
Strip poker: cards, clothes, lose, take off, game
Massage oil: rub, back, slippery, hands, relax
Morning wood: wake, erection, men, bed, up
Cougar: older, woman, younger, man, cat
Sugar daddy: old, rich, money, young, gifts
Role play: nurse, costume, pretend, character, bed
Whipped cream: lick, cake, white, body, spray
Booty call: late, phone, sex, night, text
Mile-high club: plane, toilet, sex, member, sky
Friend zone: like, just, girl, boy, relationship
Cleavage: breasts, dress, low, look, chest
G-spot: find, woman, inside, pleasure, letter
Love handles: waist, fat, hold, belly, sides
Bedroom eyes: look, stare, seductive, flirt, face
Edible underwear: eat, candy, knickers, taste, sexy
Make-up sex: fight, argue, sorry, after, bed
Wet dream: sleep, night, sheets, wake, erotic
Safe word: stop, say, bondage, code, secret
Silk sheets: bed, smooth, soft, satin, sleep
French kiss: tongue, mouth, lips, Paris, deep
Spanking: slap, bottom, hand, naughty, hit
Bikini wax: hair, pain, strip, Brazilian, remove
Swingers: couples, swap, party, partners, keys
Pole dancing: club, stripper, metal, spin, exercise
Seduction: charm, attract, flirt, tempt, bed
Love bite: neck, teeth, mark, hickey, vampire
Naked: clothes, nude, bare, shower, birthday suit
Affair: cheat, married, secret, husband, wife
Champagne bath: tub, bubbles, bottle, luxury, naked
Sex toy: shop, vibrator, battery, drawer, play
Pick-up line: bar, flirt, chat, cheesy, girl
Adult film: porn, watch, website, actor, naked
Erection: hard, up, man, stiff, Viagra
Bedsprings: noise, squeak, mattress, neighbours, bounce
Hangover: drink, head, morning, alcohol, sick
Body shot: tequila, lick, salt, stomach, drink
Swipe right: Tinder, dating, app, match, phone
Doggy style: position, behind, animal, knees, sex
`);
