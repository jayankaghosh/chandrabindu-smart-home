// What to run and photograph, and what the wall of photos is called while everyone votes.
export const PROMPTS: [string, string][] = `
Something older than you|Older than you? Prove it
Something that shouldn't be in this house|Why do we own this?
The strangest thing in the fridge|Who is going to eat that?
Something you'd save in a fire|Out of the window first
The best hiding place|Nobody would look here
Something that looks like a face|It's looking at you
The softest thing you can find|Go on, touch it
Something nobody has used in a year|Gathering dust
Your best villain|Pure evil
Something red, but not boring|The red carpet
The most dangerous thing in the kitchen|Handle with care
Something that belongs to someone else here|Sorry, is this yours?
A shoe with a story|If shoes could talk
The view nobody ever looks at|You live here, really
Something that smells amazing|Scratch and sniff
The ugliest thing we refuse to throw away|Beautiful, in its own way
A sculpture made in ten seconds|Modern art
Something smaller than a coin|Blink and you'd miss it
A pet, or something that could be one|Who's a good boy?
Your most dramatic faint|Somebody call a doctor
Something that makes a terrible noise|Turn it down
The tidiest corner of the house|Suspiciously clean
Something with a missing piece|Not all there
What you'd take to the moon|One small step
A hat that isn't a hat|Fashion week
Something from another country|It came a long way
The best shadow you can make|From the dark side
Something that has been repaired|Good as new, almost
The messiest drawer|We don't open that one
Something round, but not a ball|Well rounded
Proof that you are strong|Show-off
An advert for something you own|Buy one, get one free
A person pretending to be furniture|Have a seat
Something that glows|Lights out
The snack you thought was hidden|Found it
Something you made yourself|Handmade, clearly
A photo of a photo|Do you remember this?
Something with your name on it|It's mine, look
The oldest food in the house|A vintage year
The best reflection|Mirror, mirror
`.trim().split("\n").map((l) => l.split("|") as [string, string]);
