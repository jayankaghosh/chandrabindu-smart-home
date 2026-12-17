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
  switches, panel button locks, the super-protected "lifeline" switch, locked rooms
  and Bluetooth panels are left out on purpose. Use the app for those.
- **Quick Settings tiles**. "All off" (asks before acting; the subtitle shows how
  many are on), **three favourite tiles** and a **routine tile**. By default the
  favourite tiles follow your first three favourites and the routine tile runs your
  first routine; pick others in the app under Settings, Quick Settings tiles. The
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
- **Themed icon** (Android 13+) follows the wallpaper colours when themed icons are on.

## The app

A native Compose copy of the web app's **Sleek** mobile view, in light and dark, over
the hub's own background photo (`/background/sleek.jpg`, falling back to
`/background.jpg`) and logo (`/logo.png`), cached so they show while away. It has
everything the Sleek view has:

- **Home**: greeting and house name, sun/moon theme toggle (defaults to the system,
  remembered), settings, log out, the "N on" pill, Cloud sync (admins in Edit Mode),
  and the section tiles: Favourites, Rooms, Goodnight, Routines, Automations,
  Shortcuts, Switch Groups, Usage, Insights, Screensaver, Voice.
- Inner screens have Back / title / theme / Home and slide like the web's nav stack
  (restored on relaunch). The system Back gesture steps back through screens,
  settings panels, sheets and dialogs, with Android 14's predictive back preview.
- **Rooms**: cards with "N on" badges. A room: switcher pills with on-count badges,
  per-panel sections with the "Buttons locked/unlocked" pill (admins toggle), and the
  web's control tiles (lit gradient per kind, fan levels as segments, dimmer sliders
  that send on release, favourite star, switch-group link). Locked rooms ask for
  their password.
- **Routines, Automations, Shortcuts, Switch Groups**: run, view and enable/disable.
  Shortcuts show "Conditions not met" when their IF fails.
- **Goodnight**: the room-by-room bedtime dial (re-reads each room from the panels,
  one-tap Turn off, "what changed since your last check").
- **Usage** (on/off time and toggles per switch over a range), **Insights** (load or
  generate the AI report) and the **Assistant** chat (bottom-right when the hub has AI
  on; proposed actions need your OK).
- **Voice**: hands-free speech with the hub's OpenAI Realtime voice (the hub hands out
  a short-lived key; the real key never reaches the phone). Asks for the microphone on
  the first Connect; you can also type. Shows "Voice isn't set up" until an admin adds
  a key.
- **Screensaver**: the clock-and-photos idle screen, switched on per device; admins
  set the delay and add or remove photos (picked from the phone, downscaled to
  1920 px before upload).
- **Edit Mode** (admins, the small pencil under the power button): rename rooms,
  devices and controls, move devices, protect controls, lock rooms, and create, edit,
  duplicate, export and import routines, automations, shortcuts and switch groups.
- **Settings**: hub address (with a history of addresses used), appearance, Quick
  Settings tile choices, account (change password, sign-in security with the
  authenticator and backup codes, link a device, sign out) and, for admins, every hub
  panel: Users, Device gateway, Protected controls, Home name, Location, Goodnight
  round, Main power switch, Apple Home, Shortcut API, Loop protection, Backup &
  restore, Re-sync from cloud, Scan LAN for devices, Tuya credentials, AI features,
  Voice (Realtime) and Add a device manually.
- Everywhere: the All On / All Off button (bottom-left, with a confirm), the
  protected-off popup on launch, the app-lock overlay (admins can Unlock) and the
  setup gate.

The app follows the web app's rules, and the hub enforces them anyway. Protected
controls are admin-only and need a second tap. The lifeline switch shows "Always
on". Locked rooms ask for their password. The panel lock pill is admin-only. The app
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
| `ui/sleek/` | The Sleek screens (port of `components/sleek/`): style tokens, backdrop, nav, tiles, rooms, lists, usage, insights, assistant, overlays, settings; `Lucide.kt` is generated from lucide-react so icons match the web |
| `ui/` | `MainActivity` (theme + routing) and the full-app WebView |
| `data/SleekApi.kt` | Endpoints only the Sleek screens use (shortcuts, switch groups, usage, insights, assistant, setup gate) |
| `data/Rules.kt`, `data/RulesStore.kt` | Routines, automations, shortcuts and switch groups: parsing, builders' logic, export/import |
| `data/Goodnight.kt`, `data/Settings.kt`, `data/TwoFactor.kt` | Goodnight round, the Settings panels' logic, authenticator sign-in |
| `data/RealtimeSession.kt` | Voice: OpenAI Realtime over a WebSocket, mic capture and playback |
| `data/Extras.kt`, `Glanceables.kt` | Launcher shortcuts and alert notifications (what to show, when) |
| `controls/HomeControlsService.kt` | Device controls provider |
| `tiles/Tiles.kt` | Quick Settings tiles (All off, three favourites, routine) |
| `widget/HomeWidget.kt` | Glance widget |
