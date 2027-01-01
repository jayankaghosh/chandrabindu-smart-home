# Game Nights on the TV apps

A browser gets the Game Nights pages as web pages. The two TV apps have no web page: the hub runs the very same pages
(`components/games/Host.tsx` and each game's `Tv.tsx`), works out where everything goes, and sends the app a list of plain
things to draw. So **a new game needs no change in either TV app**, and nothing here either: write its `Tv.tsx` and css as
for the web, run `scripts/tv-screens/fonts.py` if it has a new font, and look at it with the TV apps.

    Tv.tsx + css -> tree.ts (React, without a browser) -> css.ts, layout.ts -> scene.ts, paint.ts, motion.ts -> the app

- One thread per TV (`worker.ts`), started by `screens.ts` when the app opens Game Nights and ended 25 s after it left.
- Gradients, soft shadows, drawings and our own pictures become pictures the hub makes once (`paint.ts`), named by what
  is in them. Letters, plain boxes and players' photos are drawn by the app.
- `X.tv.tsx` next to `X.tsx` is used instead of it here (`useRemote`, `sound`, `Ground`, `Blocks`, `Paper`): for what moves
  sixty times a second or needs a browser. `--bake: 1` in css makes one picture of everything in an element.
- Built by `scripts/tv-screens/build.mjs`, which `npm run build` runs last.
- css it knows: what the games use today. Something new (say `grid-row`) goes in `layout.ts` or `css.ts`.

## What the app and the hub say

Everything needs the app's `Authorization: Bearer` header, as elsewhere. The page is 1280 x 720; scale it to the TV.

`GET /api/games/screen?sid=<8 to 64 letters, new each time Game Nights opens>&keep=<json>`: server-sent events. `data:` is one
`FromTv` (`talk.ts`); `event: beat` comes every 10 s. Answer each with `{sid, here: 1}`: a TV
that doesn't for 25 s counts as gone, and its game is held. Nothing for 25 s means the line is dead: open it again with the same
`sid`, and the page is where it was. 404: the hub is older than the app. 429: too many TVs.

An app that can't load fonts while it runs adds `&fonts=<name>,<name>`: letters in any other font then come as pictures.
An app to which a new `t` costs much adds `&can=lead`: many things that move together then get a `way` once, and only
the `lead` they follow (`nodes.ts`) comes again. The Fire TV app needs it, the Android one draws any `t` cheaply.

- `all`: forget every node. `set`: nodes that are new or changed, by id, each whole. `del`: ids that are gone.
  Draw from the node `top` down (`nodes.ts` has the kinds). A group's `kids` are in drawing order, the lowest first; their
  x and y are from the group's corner. Nodes that no group names yet or any more are not drawn.
- `now`: the hub's clock when it was sent. The least `local clock - now` seen so far turns hub times into the app's.
- Load a message's new pictures before showing it, at most half a second, and apply messages in order.
- `m`: `[x, y, scale x, scale y, degrees, see-through]`, round the middle of the thing. `t`: the same over time, instead of
  `m`: `f[i]` at `t0 + t[i]` ms, evenly in between, the first before that and the last after it; `loop` starts over.
- `focus`: `page` (changes with every page) and `spots`, where every button is on the page. See below. `focus.to`: put it there.
- `play` sounds in `in` ms; `quiet` stops them all; `music` is the tune from now on (loops, moves softly to `loud`,
  null for none); `say` is read aloud where the TV can; `keep` is what to send as `?keep=` next time, stored by the app;
  `leave` closes Game Nights; `failed`: say it didn't open, with a button to try again.

`POST /api/games/screen` with `{sid, press: id}`, `{sid, focus: id}` (only for a spot with `tell`), `{sid, back: 1}` or, when the
app leaves on its own, `{sid, bye: 1}`. 404: the screen is gone, open the stream again.

## The remote

The app moves the focus itself, by `components/games/useRemote.ts`'s rules, so that it answers at once:

- An arrow goes to the nearest spot that way: `ahead` is how far its middle is that way, `aside` how far off. Not when
  `ahead < 4`, nor, for left and right, when `aside > ` both heights together. The least `ahead + 2 * aside` wins.
- A new `page`, or the button in focus gone: the spot with `first`, else the first one without `last`. No spot like that:
  none, until an arrow is pressed.
- Until an arrow was pressed on this page, a spot that newly is `first` takes the focus.
- The button in focus shows its `go.ring` over everything in it, and `go.bg` / `go.ink` instead of its box's and letters' colour.
- A spot with `scroll` is inside that group: move the group's kids so that the spot can be seen.
