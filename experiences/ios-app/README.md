# Chandrabindu for iPhone and iPad

A native SwiftUI client for the Chandrabindu hub (iOS 17+), with the web app's
Sleek look (light and dark) and every feature of the web app. No WebView and no
third-party packages.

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

```bash
scripts/auto-install.sh --enable    # check every 3 hours while you are logged in
scripts/auto-install.sh --status    # when the app on the phone stops opening
scripts/auto-install.sh --disable
```

Each check reinstalls once the installed signing profile has under 2 days left.
Only the Xcode app can fetch a profile with your Apple account (command-line
builds report "No Accounts"), so the check sets the old profile aside and opens
the project in Xcode, which fetches a new 7-day one within seconds; Xcode is
closed again if it wasn't already open, and the old profile goes back if no new
one arrives. A
check that can't reach the phone tries again 3 hours later; with under a day
left it pops up a dialog asking you to unlock the phone on this Wi-Fi, with a
"Try again" button. It also asks when Xcode needs you to sign in to your Apple
account. It builds whatever this checkout holds. Log:
`~/Library/Logs/Chandrabindu/auto-install.log`.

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

## What's in it

Rooms, live updates, favourites, routines, the goodnight round, master on/off,
automations, shortcuts, switch groups, usage, insights, the assistant, voice,
the screensaver, Edit Mode authoring with export and import, and every Settings
panel, with the same rules as the web app (app lock, setup gate, protected and
main power switches, panel locks, locked rooms).

Native extras: Siri and the Shortcuts app get four actions: run a routine, run a
home shortcut, turn a switch on or off, and turn everything off (asks first).
Your routine and shortcut names appear as ready-made Siri phrases, for example
"Run Warm & Cozy in Chandrabindu".

Not yet: Home Screen and Lock Screen widgets and Control Center, because with a
free account they would expire every 7 days along with the app.

## Code layout

| Folder | What |
|--------|------|
| `Chandrabindu/App` | App entry and version info |
| `Chandrabindu/Hub` | `HubClient` (REST, SSE, uploads), `ServerStore` (addresses and Keychain sessions) |
| `Chandrabindu/State` | `AppRouter` (splash, address, sign-in, home), `HomeStore` (rooms, live state, commands), rules, settings, AI models |
| `Chandrabindu/Model` | Codable mirrors of the hub's types |
| `Chandrabindu/UI` | SwiftUI screens, one folder per area (`Sleek` holds the shell and theme) |
| `Chandrabindu/Voice` | Realtime voice session and audio |
| `Chandrabindu/Intents` | Siri and Shortcuts actions |
| `ChandrabinduTests` | XCTest; hub calls are stubbed with `StubProtocol` |

Try anything that changes the whole house (master, restore, Apple Home reset,
unlocking the app lock, screensaver uploads) against a local dev hub first.
