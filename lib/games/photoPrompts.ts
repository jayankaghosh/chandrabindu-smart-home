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
Something you would miss if it disappeared|Gone but not forgotten
The worst gift anyone here ever got|Thank you, you shouldn't have
Something everyone here has argued about|Exhibit A
The most expensive looking cheap thing|Looks like a million
Something that explains this family|Now you understand us
A thing whose purpose nobody knows|What does it even do?
Your excuse for being late|It wasn't my fault
Something that proves this is the future|Welcome to tomorrow
Something your grandparents would not understand|In my day
What boredom looks like|Still waiting
Something that needs an apology|Sorry about this
The most honest corner of the house|No filter
Something you have been meaning to fix|Next weekend, promise
Evidence of a crime|Nobody leaves this room
An album cover|Out this Friday
Something that sums up this week|One of those weeks
Something you would never lend|Hands off
A bad idea|What could go wrong?
Something that has seen everything|The silent witness
Two things that should not go together|It's complicated
Something pretending to be fancy|Ooh la la
The view from an ant's eyes|Everything is huge
Something with a better life than you|Living the dream
Something you bought and never used|It was on sale
The opposite of you|Not me at all
A portrait without a face|Guess who
Something that makes you feel old|Back in the day
Something hiding in plain sight|It was always there
Your job, explained with one object|All in a day's work
Something with too many buttons|Which one is it?
The loneliest thing in the house|Somebody hug it
Something that would confuse an alien|Take me to your leader
A film scene, with what you have|And, action!
Something nobody here will admit to|It wasn't me
Something worth waking up for|Good morning
The best use of a spoon that isn't eating|Spoonfuls of genius
Something that looks guilty|Caught in the act
Something from before the internet|Loading
A thing that is having a bad day|Tomorrow will be better
Something quietly beautiful|Look twice
`.trim().split("\n").map((l) => l.split("|") as [string, string]);

/** Added to every prompt on Tricky, so the same one is never the same hunt. */
export const TWISTS = `
Your hand has to be in it
Taken from the floor, looking up
Nobody may recognise it at first
Make it look very expensive
As if it were a crime scene
As a film poster
Somebody has to be asleep in it
With something red in it
Only its shadow or its reflection
Make it look enormous
With a guest who doesn't belong there
As if it were for sale
Taken with the wrong hand
Make it look sad
With exactly three things in it
As a holiday photo
From as far away as you can
Something in it has to be upside down
As a family portrait
So close that it's hard to tell
`.trim().split("\n");
