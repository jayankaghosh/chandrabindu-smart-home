# Chandrabindu for Fire TV (Vega OS)

The house and its drive on a Fire TV stick that runs Vega OS, such as the Fire TV Stick 4K
Select. Vega sticks can't run Android apps, so this is a separate app, written in React Native
for Vega, with the same features and feel as the Android TV app. The remote does everything.

Older Fire TV sticks (Fire OS) and Android TV use the Android app: see
`experiences/android-app/README.md`.

## Set up the computer

1. Install Amazon's Vega SDK in `~/vega`.
2. Put its tools on the path: `export PATH="$HOME/vega/bin:$PATH"` (`build-vega.sh` does this itself).
3. With Node 20 or later, run `npm install` in `experiences/vega-app`.

## Developer mode on the stick

Needed once per stick, before the app can be installed. The owner of a (free) Amazon developer
account has to do the signing in.

1. On the stick open Settings, My Fire TV, About and press Select on the device name 7 times.
2. Go back to My Fire TV, open Developer options and turn on Developer Mode. The stick shows a code.
3. On the computer run `vega devmode login`, sign in, then
   `vega devmode enable-device --code <code>`.
4. In Developer options set Connection Mode to TCP/IP. A USB connection may be needed the first time.
5. With the stick and the computer on the same Wi-Fi, check the connection:
   `vega exec vda connect <stick-ip>:5555`.

## Build, test, install

```bash
scripts/build-vega.sh --test          # tests and a type check
scripts/build-vega.sh --sim           # release build, run on the Vega Virtual Device
scripts/build-vega.sh --device <ip>   # release build, install and open on the stick
```

A release build makes `build/armv7-release/chandrabindu_armv7.vpkg` for the stick and
`build/aarch64-release/chandrabindu_aarch64.vpkg` for the virtual device on an Apple silicon Mac.
Installing over the app clears what it had saved, so expect to sign in again.

## Signing in

Enter the hub's address first (it starts as `http://192.168.68.68`). The TV then asks for a
6-digit pairing code: on your phone or the web app open Settings, Link a device, Generate pairing
code, and enter the digits with the remote. A code works once, for 5 minutes, and no password is
typed on the TV.

**A code gives standard access only**, even when an admin made it: the TV can run the house and
play from the drive, but can't do what only admins can, such as switching a protected switch or
unlocking the app. There is no password sign-in on the TV.

**Several people.** Every time the app opens it asks "Who's watching?". Choose **Add user** and enter a code made in that
person's own account; the TV then asks what to call them and for an avatar. Each has their own places, likes and
favourites. Change the name or avatar, switch user or sign out (only the one watching) in Settings. A 12-hour or
24-hour clock is chosen there too, and follows that person to every TV and the web. On the web, Settings,
Link a device lists the TVs you are signed in on, and can sign each of them out.

## Using it

Every launch opens on two choices, **Home Control** and **Drive**. Back from the top of either one
returns here, and Back here leaves the app.

### Home Control

A rail on the left (Drive, Home, the rooms, Routines, What's on, Offline, Schedules, Usage, Settings,
All off) and the content on the right. Back goes from the content to the rail, then to Home, then to
the two choices.

| On a tile | |
|---|---|
| Select | Switches it; steps a fan to its next speed (off after the last); turns a dimmer on or off |
| Left / Right | Steps a fan through its speeds or a dimmer in tenths |
| Hold Select, or Menu | Fan speeds, Schedule…, add or remove the favourite |

Protected switches ask first (admins only), the main power switch can't be turned off, locked rooms ask
for their password, and the app lock and the setup step cover the screen, as on the phone.

### Drive

Works only on the home Wi-Fi, and only when the hub has a drive. It is for watching: uploading,
renaming, moving, sharing and deleting stay on the phone and the web app. A menu at the left edge holds
the pages; one with nothing on it is left out.

- **Home**: the title in focus over its picture, and one row of posters at a time: Continue watching (last watched
  first), Recently added (a series counts as new when its newest episode is), You might like, Worth adding to the
  drive, Series, then one row per genre.
- **Films** and **Series**: laid out like Home, with their own rows and one of all of them in order of title.
- **Videos**, **Photos**, **Music** and **Text files**: everything of that kind on one page.
- **Search**: titles, episodes, genres, keywords (people, places, subjects) and years, as you type.
  **Search with AI**, under the keyboard, also finds what isn't written anywhere, such as an actor or a director; the hub
  remembers it, so typing the same finds it next time. It needs AI features turned on in Settings.

Select plays or opens. **Holding Select** on a film, series or episode offers Like and Dislike; the hub keeps
them per person, so every TV shares them, and suggests from them. Back goes to Home, then to the menu, then out.

Titles, pictures, genres and descriptions come from the drive's `Library/library.json` (see "Adding films and shows"
in the main README). A video it doesn't list, such as a family video, is under Videos and
not on Home, by its tidied file name ("The.Movie.2019.1080p.mkv" shows as "The Movie (2019)").

| In a film | |
|---|---|
| Select, or Play/Pause | Plays and pauses |
| Tap Left / Right | Jumps 10 seconds; taps in a row add up |
| Hold Left / Right | Scans: the film pauses and a marker runs along the bar with a small picture of that moment, faster the longer you hold (2x, 3x, 4x) |
| While scanning | **Select plays from the marker**, **Back returns** to where the film was, a tap moves the marker 10 seconds |
| Down | The buttons: Episodes (series), Audio and subtitles, Lights, Speed, Next episode, Start over. Up or Back leaves them |
| Up | Audio and subtitles (on the pause screen: Like and Dislike) |
| Back | One step at a time: the open panel, the buttons, the controls, then the film |

- **Lights** switches the house without leaving the film: this TV's room, then your favourites from other
  rooms, then the routines. Pick the room there the first time, or in Settings, **This TV's room**; it is
  kept on this TV only. Protected switches, the main power switch, button locks, Bluetooth devices and
  rooms with a password never show there.
- **Speed** (0.75x to 2x) and the sound you chose carry over to the next film.
- **Paused** for a few seconds, the film shows what is on, what it is about, how much is
  left and what comes next. **Up** then goes to Like and Dislike; press the one you chose again to take it back.
- **A question first.** Some films, such as those for adults, ask something before they start and play only after a yes. It is
  asked once per person and film or series ("Asking before a film starts" in the main README).
- **Resume.** The TV remembers where each film was left and offers "Resume from 41:20" or "Start
  over" (past the first 30 seconds and before the last 5%). Home pauses the film and keeps the place.
- **Up next.** At the end, the next film in the row or the next episode starts after 10 seconds.
  Select starts it now; Back stays. After three in a row with no button pressed it asks if you are still watching.
- **Subtitles** come from `.srt` and `.vtt` files in the film's folder. Any name works when it is the only
  video there; otherwise name it after the film (`Movie.srt`, `Movie.en.srt`) or give it the same title
  and year. Text subtitles inside an MKV show too. The TV remembers the choice and the size (small, medium, large).
- **Music:** Select plays and pauses, Left / Right jump 10 seconds (hold for 30 at a time), Up / Down
  change song. Home pauses the song and keeps the place.
- **Photos:** Left / Right. **Text files:** Up / Down (the first 64 KB). PDFs and other files open on
  the phone or the web app.

### Series

A series is one card. Opening it shows Resume or Play, the seasons and their episodes. An episode
watched past 95% counts as finished, so Resume moves on to the next.

Places, for films and series, belong to the person: what they started on one TV or in the web app goes on
here, through the hub. Two people each have their own. The TV keeps a copy, for when the hub doesn't answer.

A folder becomes a series in one of two ways:

- it is in the library's `series` (see "Adding films and shows" in the main README). **Season 0 is shown as
  "Specials"**, after the numbered seasons. Files that aren't on the drive are left out.
- otherwise **the file names**: two or more videos with S01E02, s1e2 or 1x02 in the name, loose in a
  folder or under "Season 1" and "Specials" folders. S00E01 is a special.

### Screensaver

A clock and the house's screensaver photos, after a while with no remote presses. It is on by
default; turn it off for this TV under Settings. The same place sets how long it waits and how
long each photo stays on this TV; until then it follows the house's times. The photos are set in the web app. Any button wakes the TV and does nothing else. It never comes up over a film (paused
too), a playing song or while you are typing, and it gives way to the alert that a protected switch is off.

## What plays, and what can jump

| File | Plays | Jumps and Resume |
|---|---|---|
| MP4, H.264 | Yes | Yes |
| MKV, H.264 or HEVC 1080p, with AAC sound | Yes | Yes |
| MKV, AV1 1080p | Yes | No |
| 4K HEVC | No | |
| Dolby Digital (AC3, DD+), DTS or TrueHD sound | No | |

When a name suggests a film won't play (4K, DD+, DTS and so on), the TV says so first and lets you try anyway.
A film that never starts moving is stopped with a message after about 10 seconds. A 1080p copy
with AAC sound usually plays.

**Jumping in an MKV** works because the app reads the film itself and hands it to the TV's player a few
seconds at a time; the hub prepares nothing. An MKV without a seek index plays but shows "Can't jump in
this film". The small pictures while scanning come from the hub (it needs ffmpeg); without them the
marker works the same.

## Not on the TV

Creating or editing rooms, routines, automations, shortcuts and switch groups; Goodnight, Insights, the
assistant and voice. Use the phone or the web app.
