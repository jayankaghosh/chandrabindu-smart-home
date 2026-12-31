# Chandrabindu for iPhone and iPad

A native SwiftUI client for the Chandrabindu hub (iOS 17+), with the web app's
Sleek look (light and dark) and every feature of the web app. No WebView, except for a
game night's page (below). The one
third-party package is the prebuilt WebRTC Swift package
([stasel/WebRTC](https://github.com/stasel/WebRTC) 159.0.0, pinned in
`Package.resolved`) for Nearby Share; Xcode fetches it on the first build (about
100 MB download, about 12 MB added to the app on the phone).

## Build and install

```bash
scripts/build-ios.sh --test     # unit tests in the iPhone 17e simulator
scripts/build-ios.sh --sim      # build and run in the iPhone 17 simulator
scripts/build-ios.sh --device   # sign and install on your iPhone
```

`--device` signs with the free personal team in the project (the Apple account
signed in to Xcode). Apps signed that way stop opening after 7 days: run
`--device` again to renew. The iPhone must be paired with Xcode once (a cable,
or Xcode's Devices window); after that it installs over the same Wi-Fi, as long
as the phone is unlocked and Developer Mode is on (Settings, Privacy & Security).
Set `SIM_NAME` or `TEST_SIM_NAME` to use other simulators, and `ONLY=IntentTests`
to run one test class.

### Renewing on its own

Renewal runs outside this repo, from `~/iPhoneSync` on the Mac (an "iPhone Sync"
app in Applications): every few hours it gets a fresh profile from Xcode,
rebuilds and reinstalls the app before it expires, and pops up only when it
needs you.

## Using it

1. A splash screen, then the hub address screen. It is pre-filled with
   `192.168.68.68`; any address works, including a hostname or a full
   `https://` URL.
2. Every address you connect to is saved and listed under the field; tap one to
   use it again, swipe left to forget it.
3. When the hub stops answering, the same screen comes back and asks whether
   it has moved or you have another address. It keeps retrying on network
   changes, on return to the app and every 20 seconds.
4. Sign in once. The session is stored in the Keychain against the hub's id, so
   the same hub at a new address keeps you signed in and another hub never gets
   your token. A hub that hasn't been set up yet is set up from the app.
5. Choose Home Control or Drive. This start screen comes up each time the app
   starts and after signing in. Drive is greyed out when the hub has no drive.
   The logo on the Home Control home screen brings you back to it.

## What's in it

Rooms, live updates, favourites, routines, the goodnight round, master on/off,
automations, shortcuts, switch groups, one-time schedules, usage, insights, the assistant, the
screensaver, Edit Mode authoring with export and import, and every Settings
panel, with the same rules as the web app (app lock, setup gate, protected
controls, the main network switch, panel locks, locked rooms).

Settings opens on its groups, with "Link a device" at the top; tap a group for its panels.

What's on: tap the "N on" pill on the home screen for everything that is on,
by room, with the fan speed for fans and a Turn off on each row (plus "Turn all
off", which asks first, when two or more can be switched off). Rows go as
things turn off, from anywhere. A locked room shows a lock until you unlock it;
protected switches, the main network switch, panel locks and Bluetooth devices
are never listed.

Offline: the "N offline" pill opens the panels that aren't answering, by room,
with their switch names and a "Check again" that asks the panel directly. Rows
go as panels come back.

Schedules: press and hold a switch, fan or plug and choose "Schedule…" to turn
it on or off later (in 15 or 30 minutes, 1, 2 or 4 hours, or your own hours and
minutes). A dimmer schedules its on/off switch. A clock badge on the tile shows
how many are waiting, and the home "Schedules" tile lists every one in the house,
soonest first, with who set it and a Cancel button. Anyone signed in can add or
cancel one; protected switches, the main network switch, panel locks and
Bluetooth devices can't be scheduled, and a locked room must be unlocked first.

Power:

- A smart plug gets its own card in its room. If it measures power, a chip
  shows the watts; tap it for the full readings, refreshed while the sheet is
  open.
- The mains plug (Settings, Main power) leaves its room and sits in the top bar
  of every screen as a bolt with a status dot, plus the voltage on an iPad. Tap
  it for its readings. Only the `admin` account can switch it off (it asks
  first) or back on. An amber bar under the header shows while the grid is out
  (the hub reports the plug gone about 5 seconds after the power goes) or the plug is switched off.
- "Power cut" and "Power is back" notifications. The app asks for permission
  once a mains plug is set. There is no push service, so they only arrive while
  the app is open, or for the short time iOS lets it finish in the background
  after you leave it (usually about 30 seconds). A cut that starts after that
  shows as the amber bar when you next open the app.
- Usage is one screen of charts for the last day, 7 days, 30 days or your own
  dates: used, cost, time on battery and the number of power cuts; a strip of
  the range with each cut marked and a list of when the power went and came
  back; wattage and voltage over time (touch and drag for a readout); units per
  day for longer ranges; when the hub computer itself was off (Hub downtime);
  the bill so far this billing cycle; what each switch used and cost (By
  switch, from the wattage the hub learns from the mains plug, plus "Other" for
  everything no smart switch accounts for); and the most used switches, with
  every switch's on and off time on request.
- Power quality: low or high mains voltage, and sudden dips, are listed in Usage
  and shaded on the voltage chart. While one is going on, an amber strip with the
  live voltage shows under the header of every screen (close it and it stays
  hidden until the next one). Admins set the limits in Settings, Power quality.
- The mains readings show "Lights & fans ≈ X W · other ≈ Y W" while on grid. In
  Edit Mode, an admin can type a switch's (or each fan speed's) wattage in the
  device's edit sheet; blank uses the learned figure. Older hubs that
  don't send the chart data just leave those cards out. The rates come from
  Settings, Electricity tariff (slabs, fixed charge per kW, sanctioned load,
  tax, meter reading day and free units).

The assistant takes typing and talking in one thread: the mic starts a voice
conversation (when Voice is set up on the hub) and what you both say appears
in the chat.

Native extras: Siri and the Shortcuts app get four actions: run a routine, run a
home shortcut, turn a switch on or off, and turn everything off (asks first).
Your routine, shortcut and switch names appear as ready-made Siri phrases, for
example "Run Warm & Cozy in Chandrabindu" or "Turn on the MBR strip light in
Chandrabindu". A switch answers to its full name (room first), its own name, and
joined words split ("striplight" as "strip light"). The mains plug is never
offered to Siri or Shortcuts.

Home Drive (shown when the hub has a drive, home Wi-Fi only): My Drive (your own
folder), Shared by others and Theatre, with breadcrumbs, search, a kind filter, sort, and grid or list. Videos and
music stream in the app, PDFs, photos and text open in place, and Download opens
the share sheet (Save to Files, or Save to Photos for photos and videos). Upload
picks photos and videos (sent as the originals) or files, two at a time, with
progress and cancel in the tray. Rename, move and delete appear only where you
may change the item.

Home Drive uploads go to the hub's home Wi-Fi address only, in 32 MiB slices. A long
upload keeps going while the app is open and for a short while after you leave it
(iOS allows about 30 seconds); if it gets cut off, starting the same upload again
resumes from where the hub's copy ends. Signing out or switching hub stops it.

Theatre (the Drive side of the start screen, and a tile in Home Control; home Wi-Fi
only): the same films and series as Theatre on the web, always dark. The bar at the
bottom has Search, Home, Films, Series, All files (the Home Drive screen) and Home
Control. Only films and series: anything else is in All files. Hold a card
to like or dislike it. A film or series in Continue watching also has Remove from Continue
watching there: its place is forgotten on every device, its rating stays. Where you stopped is kept on the hub, so a film started on the
TV carries on here. Search with AI needs AI features turned on in the hub's Settings.

The player turns to landscape and keeps the screen on. Tap for the controls, double tap
a side to skip 10 seconds, hold the right or left half to go forwards or backwards at 2x
until you let go, drag the bar to move, and pick subtitles, sound and speed
from the menus. Subtitles come from `.srt` files beside the film or from inside an MKV.

- MP4, M4V and MOV play through AVPlayer.
- AVPlayer can't open MKV, so `Player/Mkv*.swift` reads the file from the hub a few
  seconds at a time and hands its frames unchanged to the system's decoders. Nothing is
  converted, on the phone or on the hub.
- MKV pictures: H.264, HEVC, and AV1 on devices with a hardware decoder. MKV sound: AAC,
  AC-3, E-AC-3 and MP3. With other sound (DTS, TrueHD, Opus, FLAC) the film plays
  silently and says so; with another picture format it says it can't play.

Nearby Share (home Wi-Fi only): pick Send or Receive. Receivers show up live on a
sender's screen; tap one and they get Accept or Decline. Once connected the sender
adds photos and videos (sent as the originals) or files, as many and as often as
they like, and both sides see progress and speed. Files go straight between the two
devices over WebRTC (no STUN or TURN, nothing leaves the house); if no direct link
forms in 10 seconds they go through the hub instead, more slowly. Received files are
written to disk as they arrive and, once complete, kept in Files (On My iPhone >
Chandrabindu > Received), even after you leave the screen. Each one also offers Save
to Files, and Save to Photos for photos and videos. iPhone pauses apps in the background, so keep Nearby Share open
until the files finish: after the short background time iOS allows, unfinished files
fail and the other device is told the connection closed.

Game Nights: "Open in the app" on the page a game's QR code opens brings that page up here full
screen, signed in or not. It gets nothing of the app's sign-in, and only a hub on the home network opens.

Not yet: Home Screen and Lock Screen widgets and Control Center, because with a
free account they would expire every 7 days along with the app.

## Code layout

| Folder | What |
|--------|------|
| `Chandrabindu/App` | App entry and version info |
| `Chandrabindu/Hub` | `HubClient` (REST, SSE, uploads), `ServerStore` (addresses and Keychain sessions), `DriveClient` (Home Drive over the LAN), `ShareClient` (Nearby Share signalling and relay) |
| `Chandrabindu/State` | `AppRouter` (splash, address, sign-in, home), `HomeStore` (rooms, live state, commands), `TheatreStore` and `DrivePlaces` (films, series and where you stopped), rules, settings, AI models, `ShareSession` (Nearby Share over WebRTC or the relay) |
| `Chandrabindu/Model` | Codable mirrors of the hub's types |
| `Chandrabindu/UI` | SwiftUI screens, one folder per area (`Sleek` holds the shell and theme) |
| `Chandrabindu/Player` | Film playback: `FilmModel`, the MP4 engine, and the MKV reader and engine |
| `Chandrabindu/Voice` | Realtime voice session and audio |
| `Chandrabindu/Intents` | Siri and Shortcuts actions |
| `ChandrabinduTests` | XCTest; hub calls are stubbed with `StubProtocol` |

Try anything that changes the whole house (master, restore, Apple Home reset,
unlocking the app lock, screensaver uploads) against a local dev hub first.
