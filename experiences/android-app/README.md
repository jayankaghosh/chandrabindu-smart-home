# Chandrabindu for Android

A native Android client (Kotlin, Jetpack Compose, Material 3) for the Chandrabindu
hub. Like the macOS menu bar app, it's built for **speed**. The best path is
controlling the house **without opening the app at all**.

| Task | Cost |
|------|------|
| See how many switches are on | 0 taps (home-screen widget, or the "All off" tile subtitle) |
| Toggle a favourite | 1 tap on the widget, a Quick Settings tile, or Device controls |
| Set a fan level or dimmer without opening the app | Drag its Device control (fan levels snap to Off/Low/Med/High/Max) |
| Toggle any switch | 1 tap in Device controls (power menu / shade, works from the lock screen) |
| Everything off | 2 taps (the "All off" tile or the launcher shortcut, then confirm) |
| Run a routine without opening the app | 1 tap on the routine tile, or long-press the app icon |
| In the app: a favourite or a routine | 1 tap from the home grid's section |
| In the app: All off / All on | 2 taps on the floating power button, then confirm |

## Surfaces outside the app

- **Device controls** (Android 11+). Android's built-in smart-home panel. House =
  structure, room = zone, control = title, panel = subtitle. Switches are toggles,
  dimmers and fan regulators are sliders (fan levels snap to the nearest option, and a
  tap turns a fan off or back to its last level). Updates are live. Protected
  switches, panel button locks, the main network switch (the super-protected
  "lifeline"), the mains power plug, locked rooms and Bluetooth panels are left out on
  purpose. Use the app for those. The mains plug is also left out of the tiles, the
  widget, the launcher shortcuts, the "N on" counts and All off.
- **Quick Settings tiles**. "All off" (asks before acting; the subtitle shows how
  many are on), **three favourite tiles** and a **routine tile**. By default the
  favourite tiles follow your first three favourites and the routine tile runs your
  first routine; pick others in the app under Settings, This phone. The
  routine tile asks you to unlock the phone first when used from the lock screen, and
  shows the result ("2 done") as its subtitle.
- **Home-screen widget**. "N on" plus your favourites as one-tap toggles (one column
  when narrow, two when wide). Protected or locked favourites open the app instead.
- **Launcher shortcuts**. Long-press the app icon for the hub's first three routines
  and "Turn everything off" (opens the app at the confirm). Drag one to the home screen
  to pin it. They update when routines change and are removed when you sign out.
- **Alert notifications**. While the app's live connection runs (the app or a tile,
  widget or Device controls panel is in use, and the hub has the device gateway), the
  phone notifies when the app gets locked by loop protection, and, for admins, when a
  protected switch turns off. The notification clears itself once it's fixed. There is
  no push service, so nothing arrives while the app is fully closed. Android asks for
  notification permission once, shortly after you first sign in.
- **Power cut notifications**. When a mains power plug is chosen on the hub, the
  phone says "Power cut" once the plug has been unreachable for about 5 seconds (the grid
  is out and the house is on the inverter), and "Power is back" when it answers again.
  Opening the app during a cut doesn't announce it; only changes seen while the live
  connection runs do.
- **Voltage notifications**. While the live connection runs, the phone also says when
  the mains voltage goes wrong ("Low voltage: 190 V", high voltage or a sudden dip, by
  the limits in Settings, Power quality), once per problem. It clears itself when the
  voltage is back in range.
- **Watch for power cuts** (Settings, This phone, Power cuts; off by default). Normally the alerts
  above only arrive while the app or a tile, widget or Device controls panel is in use.
  Turn this on and a small, silent "Watching mains power" notification keeps the live
  connection open in the background, so a cut and the power coming back are announced
  even with the app closed. It uses a little more battery, still needs the home Wi-Fi
  and the device gateway, and stops when you turn it off or sign out. It doesn't start
  by itself after the phone restarts: open the app once.
- **Themed icon** (Android 13+) follows the wallpaper colours when themed icons are on.

## The app

A native Compose copy of the web app's **Sleek** mobile view, in light and dark, over
the hub's own background photo (`/background/sleek.jpg`, falling back to
`/background.jpg`) and logo (`/logo.png`), cached so they show while away. It has
everything the Sleek view has:

- **Start screen**: every launch asks **Home Control** or **Drive**, as on the TV (Drive can be
  picked only when the hub has a drive; otherwise the card says why). Back from either side, or a
  tap on Home's logo, returns to it. The choice survives rotation and Android closing the app in the
  background, not a fresh launch. A launcher shortcut, tile, notification, the widget or Device
  controls skips it and opens Home Control (or stays on the side already open).
- **Drive side (Theatre)**: always dark, the same pages as the web's Theatre on a phone, over a
  bottom bar that slides sideways: Search, Home, Films, Series,
  All files (the Drive browser below) and Home Control. Only films and series: anything else is in All files. Hold a card to like
  or dislike; a film or series you are part-way through also has **Remove from Continue watching**, which forgets it was
  ever played, on every device, and keeps its rating.
  Search matches title, genre or year; "Search with AI" asks the hub. Series have their seasons and episodes. Also opened by the Theatre tile on Home, where Back returns.
- **Film player**: full screen, lying down. Tap for the controls (they hide after 4 seconds), double
  tap a side to skip 10 seconds or the middle to pause, drag the line to move with a picture of the
  place. Hold the right half of the picture to play at 2x, the left half to go back at 2x, for as long as you hold.
  Episodes, sound track, subtitles and their size, lights, speed, next episode, start over, resume, and the hub's question before some films (such as "For adults only").
- **Home**: greeting and house name, sun/moon theme toggle (defaults to the system,
  remembered), settings, log out, the "N on" pill, Cloud sync (admins in Edit Mode),
  and the section tiles: Favourites, Rooms, Goodnight, Routines, Automations,
  Shortcuts, Switch Groups, Schedules ("N pending"), Usage, Drive and Theatre (only when the hub has a drive set up), Nearby Share, Screensaver, Insights, Assistant.
- **What's on**: tap the "N on" pill for everything that makes up the count, by room:
  each switch or running fan (with its speed) and its panel, with Turn off, and Turn all
  off behind a confirm when two or more can go. Rows leave as things go off. Password-locked
  rooms show a lock instead of Turn off; protected, the main network switch, panel locks
  and Bluetooth panels are never listed. Open to everyone.
- **Offline**: tap the "N offline" pill for every panel that isn't answering, by room,
  with its switch names and a Check again that asks the panel itself. Rows leave as
  panels come back.
- **Schedules**: long-press a switch, fan or dimmer tile (or a plug card) to turn it on
  or off later: in 15 or 30 minutes, 1, 2 or 4 hours, or your own hours and minutes; a
  fan can come on at a chosen speed and a dimmer uses its on/off switch. The sheet lists
  that control's pending schedules with Cancel, and a clock badge on the tile shows how
  many are waiting. The Schedules section lists every pending one in the house, soonest
  first, with who set it. Anyone signed in can schedule or cancel; protected, the main
  network switch, panel locks and Bluetooth panels can't be scheduled, and a locked room
  must be unlocked first.
- **Mains power** (when the hub has a mains plug): a lightning button in the top bar of
  every screen with a green, amber or grey dot. It opens the plug's live voltage,
  current and power, and "Using now": lights and fans by their learned wattage, and the
  rest of the reading as "other". Only the superadmin (the `admin` account) can turn the plug off
  there, after a confirm, or back on. An amber bar under the top bar shows while the
  mains is out ("Mains out · on inverter since …", about 5 seconds after it stops answering) or the
  plug is switched off. The mains plug lives only there, not in its room.
- **Voltage banner**: an amber pill at the top of every screen while the mains voltage is
  too low, too high or has just dipped, with the live reading. Closing it hides it until
  the next problem.
- Inner screens have Back / title / theme / Home and slide like the web's nav stack
  (restored on relaunch). The system Back gesture steps back through screens,
  settings panels, sheets and dialogs, with Android 14's predictive back preview.
- **Rooms**: cards with "N on" badges. A room: switcher pills with on-count badges,
  per-panel sections with the "Buttons locked/unlocked" pill (admins toggle), and the
  web's control tiles (lit gradient per kind, fan levels as segments, dimmer sliders
  that send on release, favourite star, switch-group link). Power-monitoring plugs
  get their own card with a live power chip; tap it for the plug's readings, updated
  every few seconds while open. Locked rooms ask for their password.
- **Routines, Automations, Shortcuts, Switch Groups**: run, view and enable/disable.
  Shortcuts show "Conditions not met" when their IF fails.
- **Drive**: the hub's Home Drive, on the home Wi-Fi only ("Only available on the home Wi-Fi"
  elsewhere; the app checks the hub's home address every time the screen opens). My Drive
  (your own folder), Shared by others and Theatre, breadcrumb, search, kind filter, sort, grid or list. Tap a file to
  preview it: video and audio with seeking (Media3), images with pinch zoom, PDFs page by
  page, text. Item menu: open, download (system downloader), rename, move, delete, for
  your own files (admins: everything). Upload photos, videos or any files; the tray shows
  per-file progress with cancel, and a foreground service (data sync) with a progress
  notification keeps uploads going with the app in the background.
- **Nearby Share** (phone only, not on the TV): send files straight to another phone,
  tablet or browser in the house, on the home Wi-Fi only. Pick Send or Receive; receivers
  show up live, a sender taps one and the receiver accepts. Then the sender adds photos,
  videos or any files (more while earlier ones are going), each row shows progress and
  speed, and either side can close the connection. Files go over WebRTC directly between
  the two devices; if no direct link forms in 10 s they go through the hub instead
  ("Sending through the hub (slower)"). Received files are written to disk as they arrive
  and saved to Downloads ("Saved to Downloads"; the app's own Downloads folder on
  Android 8 and 9). A foreground service with a "Nearby Share" notification keeps
  the connection and transfers going with the app in the background while connected.
  Leaving the screen leaves Nearby Share, at once or once the files still going finish.
- **Goodnight**: the room-by-room bedtime dial (re-reads each room from the panels,
  one-tap Turn off, "what changed since your last check").
- **Usage**: pick the last 1 day, 7 days, 30 days or your own dates, and it draws the
  range as charts like the web: four tiles (units used with a per-day figure for longer
  spans, cost with the energy, fixed and tax split, time on battery and on grid, and the
  number of power cuts with the longest), a strip across the range in green with each
  cut in amber and a table of when the power went and came back ("still out" while it
  is), wattage over time (average with a lighter band up to the peak), voltage over time
  (min to max band, axis zoomed to the readings, gaps where nothing was read, voltage
  problems shaded), power quality (each low, high or sudden-dip spell with when it started,
  how long it lasted and the worst reading), units per day, the hub's own downtime (when the hub computer was off), the billing cycle so far
  with a projection, "By switch" (what each switch used and cost, by room, from the
  wattage the hub learns from the mains plug, plus what no smart switch accounts for), and
  the most used switches as bars. "Every switch, in detail"
  opens each switch's on and off time and toggle count. Touch and drag across a chart
  to read a point. Costs come from Settings, Electricity tariff. Parts an older hub
  doesn't send are left out.
- **Insights**: load or generate the AI report.
- **Assistant**: one conversation you can type into or talk to. Open it from its home
  tile (or the button at the bottom-right when the hub has AI on). Typed questions go
  to the hub's chat, and any actions it proposes need your OK. Tap the mic to talk
  instead: it uses the hub's OpenAI Realtime voice (the hub hands out a short-lived
  key; the real key never reaches the phone), and what you say and what it answers
  join the same thread. Android asks for the microphone the first time. The mic only
  shows once an admin has set up voice, and it stops when you close the assistant or
  leave the app.
- **Screensaver**: the clock-and-photos idle screen, switched on per device; admins
  set the delay and add or remove photos (picked from the phone, downscaled to
  1920 px before upload).
- **Edit Mode** (admins, the small pencil under the power button): rename rooms,
  devices and controls, move devices, protect controls, set a control's wattage by hand
  (per fan speed too; blank uses the learned figure), lock rooms, and create, edit,
  duplicate, export and import routines, automations, shortcuts and switch groups.
- **Settings**: **Link a device** at the top, then one row per group, each opening its own
  page: This phone (hub address with a history of addresses used, appearance, Quick Settings
  tile choices, power cuts), Account (change password, sign-in security with the
  authenticator and backup codes, link a device) and, for admins, the web's groups: Home,
  Power & energy, Safety, Assistant & voice, Connections, Devices & data. Sign out is below
  them. A TV keeps one page. The admin panels: Users, Device gateway, Protected controls, Home name, Location, Goodnight
  round, Main network switch, Main power (mains), Electricity tariff (slabs, fixed
  charge, sanctioned load, tax, meter reading day, free units), Power quality (the voltage
  limits), Apple Home, Shortcut
  API, Loop protection, Backup &
  restore, Re-sync from cloud, Scan LAN for devices, Tuya credentials, AI features,
  Voice (Realtime) and Add a device manually.
- Everywhere: the All On / All Off button (bottom-left, with a confirm), the
  protected-off popup on launch, the app-lock overlay (admins can Unlock) and the
  setup gate.

The app follows the web app's rules, and the hub enforces them anyway. Protected
controls are admin-only and need a second tap. The main network switch shows "Always
on". Only the superadmin can switch the mains plug off. Locked rooms ask for their password. The panel lock pill is admin-only. The app
lock and the setup gate pause all control.

Updates are **live** over the hub's event stream when the device gateway runs.
Without it, the app reads states when it opens and every 20 seconds while it's on
screen, and never in the background.

## Signing in

Use your web app account. If the hub requires an authenticator (two-factor), the app
asks for the 6-digit code after the password, or one of your backup codes. If you
haven't set one up yet and the hub requires it, the app walks you through it: scan
the QR (or copy the key) into an authenticator app, type a code, then save the ten
backup codes it shows once (screenshots are blocked while they're on screen). If the
code step takes too long, the app says so and goes back to the password.

The session is kept in the Android Keystore and tied to the hub's identity, so the
same hub at a new address stays signed in and a different hub never gets the token.

## Away from home

The hub only answers on the home Wi-Fi. When it can't be reached, the app says so
plainly ("Can't reach your home"), not as an error. It retries every 20 seconds
while on screen and immediately when the phone joins a network. The widget, tiles
and controls show "Away from home" instead of failing.

## Install

1. Get `build/Chandrabindu.apk` (build it below, or copy it from whoever built it).
2. Either:
   - **Sideload.** Copy the APK to the phone and open it. Android asks once to allow
     "Install unknown apps" for your file manager or browser. Allow it and install.
   - **adb.** With USB debugging on: `adb install -r build/Chandrabindu.apk`.
3. Open Chandrabindu. If your hub isn't at `http://192.168.68.68`, tap **Change
   address**. Sign in with your web app account.

Then add the shortcuts you want (each one is a one-time setup):

- **Device controls.** Hold power (or open Quick Settings, then Device controls), add
  controls, choose Chandrabindu and tick your switches. To use them without
  unlocking, turn on "Control from locked device" (Android 12+:
  Settings, Display, Lock screen).
- **Quick Settings tiles.** Swipe the shade down twice, tap the pencil, and drag in
  "All off", "Favourite 1", "Favourite 2", "Favourite 3" and "Routine".
- **Widget.** Long-press the home screen, then Widgets, Chandrabindu.
- **Launcher shortcuts.** Nothing to set up: long-press the app icon.

## Fire TV / Android TV

The same APK runs on a Fire TV Stick (Fire OS 7 and 8) and on Android TV. It switches
to a TV layout when the device is a TV (TV UI mode, or the leanback or Fire TV
feature) and stays the phone app everywhere else. It needs no touchscreen; the remote
does everything.

**Install.**

- **Downloader (Fire TV).** Install the Downloader app from the Amazon store, allow
  it under Settings, My Fire TV, Developer options, Install unknown apps, then enter
  the address where the APK is shared and install it.
- **adb.** Turn on ADB debugging (Fire TV: Settings, My Fire TV, Developer options),
  then `adb connect <tv-ip>:5555` and `adb install -r build/Chandrabindu.apk`.

The app appears in the TV's apps row with its banner.

**Signing in.** Enter the hub address first. Then the TV asks for a 6-digit pairing
code: on your phone or the web app open Settings, Link a device, Generate pairing
code, and type the digits with the remote. A code works once, for 5 minutes, and no
password is typed on the TV: a code is the only way in, and it gives standard access.

**Several people.** Every time the app opens it asks "Who's watching?". Choose **Add user** and enter a code made in that
person's own account; the TV then asks what to call them and for an avatar. Each has their own places, likes and
favourites. Change the name or avatar, switch user or sign out (only the one watching) in Settings. A 12-hour or
24-hour clock is chosen there too, and follows that person to every TV and the web. On the web, Settings,
Link a device lists the TVs you are signed in on, and can sign each of them out.

**Using it.** Every launch opens on two big choices: **Home Control** and **Drive**
(Drive can be picked only when the hub has a drive; otherwise the card says why). Each
side has one button to jump to the other (Drive at the top of the Home Control rail,
Home Control at the top right of the Drive), and Back from a side's top level returns
to the choice, where Back exits.

Home Control is a rail on the left (Home, the rooms, Routines, What's on, Offline,
Schedules, Usage, Settings, All off) and the content on the right. Left from the
content goes to the rail, Back goes from the content to the rail, then to Home, then
to the choice. On a tile:

- **Select** switches it, or for a fan or dimmer turns it on or off.
- **Left / right** step a fan through its speeds or a dimmer in tenths.
- **Hold Select** or press **Menu** for the tile menu: fan speeds, Schedule…, and
  add or remove the favourite.

Protected switches ask first (admins only), the mains switch shows "Always on",
locked rooms ask for their password, and the app lock and setup gate cover the
screen, as on the phone. The screensaver is on by default on a TV (Settings,
Screensaver); any key wakes it without doing anything else.

**Drive.** Full screen and always dark, with none of the Home Control screens; the same pages as the Vega TV
app. Offered when the hub has a drive, and works only on the home Wi-Fi, as on the phone. A menu at the left
edge holds the pages; one with nothing on it is left out:

- **Home**: the title in focus over its picture, and one row at a time: Continue watching (last watched first),
  Recently added (a series counts as new when its newest episode is), You might like, Worth adding to the
  drive, Series, then one row per genre.
- **Films** and **Series**: laid out like Home, with their own rows and one of all of them in order of title.
- **Search**: titles, episodes, genres, keywords (people, places, subjects) and years, as you type on its own keyboard.
  **Search with AI**, under the keyboard, also finds what isn't written anywhere, such as an actor or a director; the hub
  remembers it, so typing the same finds it next time. It needs AI features turned on in Settings.

Select plays or opens. **Holding Select** on a film, series or episode offers Like and Dislike; the hub keeps them
per person, so every TV shares them, and suggests from them. One in Continue watching also has **Remove from Continue watching**, which
forgets it was ever played, on every device, and keeps its rating. Back goes to Home, then to the menu, then out.
On the TV the drive is for watching: uploads, new folders, renaming, moving and deleting stay on the phone and the web.

A **series** opens with Resume or Play, Like and Dislike and its seasons on the left, and all its episodes in one list
on the right. It remembers the last episode watched and how far in, for each person, on
every device they use. An episode watched past 95% counts as finished, so Resume moves on to the next one.

Titles, pictures, genres and descriptions come from the drive's `Theatre/Library/library.json`: see "Adding films and shows"
in the main README. A video it doesn't list and that is no episode, such as
a family video, isn't on the TV; nor are photos, music and documents. Open those on the phone or the web app.
Without a readable list every video shows under Films, by its tidied file name ("The.Movie.2019.1080p.mkv" shows
as "The Movie (2019)"), with a poster.png and fanart.png from its folder if there are any, else a frame of it. Two or
more videos named with a season and episode (S01E02, s1e2 or 1x02) still make a series: under "Season 1" style folders
the one named after the folder above, loose in a folder one for each show name. Frames are made by the
hub (they need ffmpeg there; without it a card is a coloured tile with the title).

- **Films** play full screen, with the same player as the Vega TV app:

  | In a film | |
  |---|---|
  | Select, or Play/Pause | Plays and pauses |
  | Tap Left / Right | Jumps 10 seconds; taps in a row add up |
  | Hold Left / Right | Scans: the film pauses and a marker runs along the bar with a small picture of that moment, faster the longer you hold (2x, 3x, 4x) |
  | While scanning | **Select plays from the marker**, **Back returns** to where the film was, a tap moves the marker 10 seconds |
  | Down | The buttons: Episodes (series), Subtitles (and audio), About, Lights, Speed, Next, Start over. Up or Back leaves them |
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

  A file with no seek index can't be jumped in: it plays on and says so. Jumping asks the hub for just that
  part of the file, so a long film doesn't download from the start. mp4, m4v, mov, mkv and webm usually play;
  which video and audio codecs work depends on the TV model. If the TV's decoder gives up in the middle of a
  film, the player starts it again from the same place.
- **Up next.** At the end of a film the next one in the same row starts after 10
  seconds; Select starts it now, Back stays put. After three in a row with no button
  pressed it asks if you are still watching.
- **Subtitles.** **Up** opens Audio and subtitles: the sounds in the file, then Off,
  subtitle files in its folder and the tracks inside the file, then their size. To add one, put a .srt, .vtt, .ass or .ssa file in the
  film's folder; UTF-8 is best. If the film is the only video in that folder, any name
  works. With several films in one folder, name it after the film ("Movie.srt",
  "Movie.en.srt") or give it the same title and year ("Mulholland.Drive.2001...srt").
  The language comes from the name ("en", "eng", "English", "EngHi" for English for
  the hard of hearing) and shows in the picker as "English (SDH)" and the like. The
  choice carries over to the next film that has that language. Subtitle files don't
  show in the rows or search.
- **Resume.** Where each film was left is remembered for each person and shared through the hub, so a film
  started on one TV or the web goes on here. Open it again and it asks
  "Resume from 41:20" or "Start over" (only past the first 30 seconds and before the
  last 5 %). Pressing Home pauses it and keeps the place.

**Left out on TV.** Admin Edit Mode authoring (renaming, room locks, the routine,
automation, shortcut and group builders, export and import) stays on the phone and
the web app. So do Device controls, Quick Settings tiles, the widget, launcher
shortcuts, alert notifications, Voice, the assistant chat, Goodnight, Automations,
Shortcuts and Switch Groups.

To try the TV layout on a phone emulator with a debug build:
`adb shell settings put global chandrabindu_tv 1` (set it back to 0 to undo).

## Build

Requirements: JDK 21 and the Android SDK (platform 36, build-tools). The script
looks for JDK 21 under Homebrew or `/usr/libexec/java_home`, and for the SDK at
`$ANDROID_HOME` (default `/opt/homebrew/share/android-commandlinetools`).

```bash
cd experiences/android-app
scripts/build-apk.sh        # -> build/Chandrabindu.apk (signed release)
```

### The signing key: keep it

The first run creates a release keystore in `keystore/`, with a random password in
`keystore/keystore.properties`. Both are gitignored and never committed. **Back up
the whole `keystore/` folder** (a password manager or an encrypted drive). Android
only installs an update over the existing app if it's signed with the same key. If
the key is lost, you have to uninstall first, which also removes its tiles, Device
controls and widget, and you sign in again.

## Code map

| Path | Role |
|------|------|
| `data/HubClient.kt` | OkHttp REST (Bearer token, persisted cookie jar) and the `/api/events` SSE stream |
| `data/HomeRepository.kt` | All state and actions, shared by every surface: reachability, sign-in, loading, live events, polling fallback, commands |
| `data/HomeState.kt` | Immutable state plus derived rules (blocks, counts, search, favourites, tile bindings) |
| `data/Models.kt`, `data/Controls.kt` | Hub types and control semantics (mirror the web app and the macOS app) |
| `data/Storage.kt` | Keystore-encrypted token and cookies, plain prefs (address, tile choices, a names-only cache) |
| `ui/sleek/` | The Sleek screens (port of `components/sleek/`): style tokens, backdrop, nav, tiles, rooms, lists, usage and its Canvas charts (`UsageCharts.kt`), insights, assistant, overlays, settings; `Lucide.kt` is generated from lucide-react so icons match the web |
| `ui/` | `MainActivity` (theme + routing) and `PhoneApp.kt` (the phone's start screen, its two sides and what covers both) |
| `ui/theatre/` | Drive's films and series. `Theatre.kt`, `DriveCards.kt`, `Film.kt` (the player's engine), `PlayerParts.kt`, `PlayerPanels.kt` and `FilmGate.kt` are shared with the TV; `PhoneTheatre.kt`, `PhoneSeries.kt` and `PhonePlayer.kt` are the phone's screens |
| `ui/tv/` | The TV's screens |
| `data/Phone.kt`, `data/SettingsGroups.kt` | Which side the phone shows, the player's touch rules, and which Settings panel is in which group |
| `data/SleekApi.kt` | Endpoints only the Sleek screens use (shortcuts, switch groups, usage, insights, assistant, setup gate) |
| `data/Rules.kt`, `data/RulesStore.kt` | Routines, automations, shortcuts and switch groups: parsing, builders' logic, export/import |
| `data/Goodnight.kt`, `data/Settings.kt`, `data/TwoFactor.kt` | Goodnight round, the Settings panels' logic, authenticator sign-in |
| `data/RealtimeSession.kt` | The assistant's voice: OpenAI Realtime over a WebSocket, mic capture and playback |
| `data/Schedules.kt`, `data/Wattage.kt`, `data/Quality.kt` | One-time schedules (what can be scheduled, relative times), switch wattage and cost, mains voltage problems |
| `data/Power.kt`, `data/Energy.kt` | Mains state (half-second grace on top of the gateway's 5 s), power cut alerts, plug readings, usage ranges, the tariff |
| `DriveUploadService.kt` | The foreground service (data sync) behind Drive uploads; the queue itself is `data/DriveUploads.kt` |
| `data/ShareProtocol.kt`, `data/ShareApi.kt`, `data/ShareSession.kt` | Nearby Share: the peer protocol (pure, tested), the hub's `/api/share` routes, and the WebRTC connection, transfers and saving |
| `ShareService.kt` | The foreground service (data sync) that keeps Nearby Share transfers going |
| `PowerWatchService.kt` | The optional "Watch for power cuts" foreground service |
| `data/Extras.kt`, `Glanceables.kt` | Launcher shortcuts and alert notifications (what to show, when) |
| `controls/HomeControlsService.kt` | Device controls provider |
| `tiles/Tiles.kt` | Quick Settings tiles (All off, three favourites, routine) |
| `widget/HomeWidget.kt` | Glance widget |
