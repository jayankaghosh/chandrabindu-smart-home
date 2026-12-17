# Native iOS and Android apps: design

## Intent

Give the house a real phone app on both platforms. Today the hub's web app is
the full experience; the Android app covers about two thirds of it and opens
the web app in a WebView for the rest, and there is no iPhone app. The goal is
a native app on each platform that does **everything the web app does** in the
web's **Sleek** look, with nothing rendered from the web. Where the platform can
do something better (haptics, system sheets, photo and file pickers, the share
sheet), use it. No biometric lock (builder's call: it would be a security
feature nobody asked for).

Order: **iOS first**, installed on the owner's iPhone with the free Apple
account through Xcode. Then **Android** to the same parity, shipped as an APK.

## Goals

1. Every user-facing feature of the web app's Sleek theme, natively (inventory
   below), for both roles (admin and standard user), with the same rules.
2. A launch flow built around the hub's address:
   - A **splash screen** on launch, shown while the app checks the saved hub.
   - If there is **no saved address** (first launch) or the saved hub **cannot
     be reached**, the **server screen** follows the splash: a text field for the
     hub URL and, below it, **every address used before** as tappable rows. When
     it appears because the hub stopped answering, it says so: "Can't reach your
     home at <address>. Has it moved, or do you have another address?"
   - Typing an address and connecting saves it as the current one **and** adds
     it to the history (most recent first, no duplicates; a row can be removed
     with a swipe).
   - Once the hub answers, the splash is gone for the rest of the session and
     the app goes to sign-in (or straight home with a saved session).
   - If the hub becomes unreachable **at any point** while the app is open, the
     same server screen comes back over the app.
3. Parity is kept visual: the native screens follow `components/sleek/` (colours,
   gradients per section, tile states, nav stack), as the Android app already does.

## Non-goals (for now)

- Classic and Nebula themes. Sleek only, light and dark.
- Home Screen / Lock Screen widgets and Control Center controls on iOS. They
  need a second target that also expires every 7 days on a free account; to be
  revisited later. (The existing Android widget, Quick Settings tiles and
  Device Controls stay; they need no new work.)
- App Store / TestFlight distribution.
- Phase B (TV remote) and Phase C (watch) of the Sleek roadmap.
- Any change to how the hub controls devices.

## Anti-goals

- A WebView anywhere in the app, including "open the full web app for this".
  The Android `WebAppActivity` goes away.
- The app enforcing rules the hub does not. The hub stays the authority; client
  checks only give a nicer message first.
- Losing a saved session or the address history on an update.

## Constraints

- **Free Apple account (personal team)**: the installed iOS app expires after
  7 days; re-running the build script re-signs and reinstalls it. Personal
  teams allow 3 sideloaded apps per device and a limited set of capabilities
  (no push, no iCloud). The app must not need any paid capability.
- **LAN only**: the hub answers on the home Wi-Fi (plain HTTP, e.g.
  `http://192.168.68.68`). iOS needs ATS exceptions for local networking and
  `NSLocalNetworkUsageDescription`; Android already allows cleartext to the LAN.
- **Auth**: `POST /api/auth/login` returns a `token` for native clients, sent as
  `Authorization: Bearer`. Room unlocks live in the `shc_unlocks` cookie, so a
  cookie jar per hub is kept. Token in the Keychain (iOS) / Keystore-wrapped
  storage (Android, existing).
- **Live state**: `GET /api/events` (SSE: `snapshot`, `change`, `state`, `lock`);
  204 means no gateway, then poll `/api/devices/[id]/status` every 20s while on
  screen, a few at a time.
- **Reachability**: `GET /api/metadata` must answer `name == "Chandrabindu Smart Home"`.
  Re-check on network change, on return to foreground, and every 20s while
  unreachable.
- Xcode 27 is installed; one signing identity (personal team). Tooling choices
  must not add paid services.

## Approaches considered

- **A. Native SwiftUI app plus system surfaces (picked, minus widgets).** A
  SwiftUI app copying the Sleek screens, reusing the Swift hub client and models
  of `experiences/macos-app`. Widgets and Control Center deferred by the owner
  because of the 7-day expiry. Siri / Shortcuts actions (App Intents) live in
  the main app target, need no extra target or capability, and are included.
- **B. SwiftUI app only.** Same screens, no system surfaces. Fewer moving parts,
  but drops what native does better.
- **C. One shared codebase (Kotlin Multiplatform / Flutter).** Rejected: the
  Android app is already native Kotlin/Compose, and a shared UI feels less native
  on iPhone.

For Android the existing app is **extended**, not rewritten.

## Hubs, addresses and sessions (builder's calls)

- The history is a list of **addresses**; usually they are one hub reached
  different ways, but a different hub must never get another hub's token.
- Hub change: `/api/metadata` also returns `hubId` (a random id generated once
  and stored in `config.json`) and `onboarded`. Sessions (token + cookie jar),
  cached rooms, nav stack and Android tile bindings are stored **per hubId**.
  Connecting to a new address that reports a known hubId reuses that hub's
  session ("it moved" keeps you signed in); an unknown hubId means sign in.
- Hub change: `/api/onboarding/password` also returns `token` (like login), so a
  native client is signed in after onboarding.
- An older hub without these fields still works: no `hubId` -> the session is
  keyed by address; no `onboarded` -> assume onboarded. The hub must be
  redeployed to get onboarding and session carry-over.

## Testing (builder's calls)

- The real house hub answers on the LAN from the dev machine; read-only checks
  and normal switching run against it. Destructive actions (restore, Apple Home
  reset, master all on/off, loop-protection unlock) are tested against a local
  dev hub (`next dev` on a throwaway copy of `data/`), never the house, unless
  the owner says otherwise. Onboarding is tested against a dev hub with an empty
  data directory.
- Unit tests for models/parsing, the address-history store, hub/session keying
  and the client-side rule blocks. UI checked in the iOS Simulator, then on the
  phone.

## Feature inventory (what "every feature" means)

Each line is a web feature and must exist natively on both platforms. "Admin"
means admin role; "Edit" means admin in Edit Mode, as on the web.

**Shell and global**
- Splash, server screen with address history (new, above).
- Sign-in; sign-out; change own password (`/api/auth/password`).
- First-run hub onboarding when the hub is not set up yet (`/api/onboarding/password`,
  Tuya credentials, AI key, first sync). Needs one hub change: `/api/metadata`
  also returns `onboarded: boolean`.
- Home: greeting, house name, "N on" pill, light/dark toggle, section grid
  (Favourites, Rooms, Goodnight, Routines, Automations, Shortcuts, Switch Groups,
  Usage, Screensaver, Insights, Voice), Settings, nav stack restored on relaunch.
- Master All On / All Off button on every screen, with confirm (`/api/master`).
- Run / Edit mode switch for admins, remembered per device.
- App lock overlay (`/api/lock`, admins Unlock), super-protected setup gate
  (admin picker or "not a smart switch"; users see "contact your admin"),
  protected-off popup on launch (dismissible until next launch).
- AI assistant chat (`/api/ai/chat`, `/api/ai/execute`; proposed actions need a
  confirm) where the hub has AI on.
- Live updates (SSE) with polling fallback.

**Rooms and controls**
- Room list with on-counts and lock state; room detail with room switcher,
  per-panel sections, control tiles: switch, fan levels/modes, dimmer
  (send on release), favourite star via long-press menu ("Change state",
  "Add/Remove favourite"), switch-group link, protected (admin-only, confirm),
  super-protected ("cannot be turned off"), Bluetooth ("cannot control from
  here"), offline panels.
- Panel lock (child lock) pill: admins toggle, others read-only.
- Room lock: unlock with password (`/api/rooms/[id]/unlock`); Edit: lock, set
  password, remove (`/api/rooms/[id]/lock`).
- Edit: rename room, add room (`/api/rooms` POST), device edit sheet (rename,
  move room, relabel controls, toggle protected) (`/api/devices/[id]`,
  `/api/devices/[id]/protect`).

**Favourites** list (`/api/favourites`).

**Routines**: run with result (`/api/routines/[id]/run`); Edit: new, edit,
duplicate, delete, export/import (`.cnbdu`), builder with the shared action
picker (device -> control -> value, delays), excluding protected controls.

**Automations**: list with WHEN/IF/THEN, enable toggle (admin); Edit: builder
(match all/any; device / time / sun conditions; device or run-routine actions;
edit row in place), duplicate, delete, export/import.

**Shortcuts**: run with result; copyable run URL when API-enabled; Edit: builder
in shortcut mode (device / group / time-window conditions, "Accessible via
API"), duplicate, export/import, delete.

**Switch Groups**: list, all on/off; Edit: create, edit members, duplicate, delete.

**Goodnight round**: full-screen dark overlay, rotary dial (drag, buttons),
tick sound (mutable) and haptics, per-room fresh reads, Turn off, "Leave it
tonight", finish posts the round, next round shows what changed.

**Usage**: on/off time and toggle count per switch over 1h/3h/12h/1d/3d/7d/custom.

**Screensaver**: per-device enable, idle overlay with clock and cross-fading
hub images; admins set idle delay and add (photo picker, multiple) / remove
images, downscaled before upload.

**Insights**: load cached report per timeframe or generate.

**Voice**: hands-free talk to the house through OpenAI Realtime, using the
hub's ephemeral session (`/api/voice/session`) and the same tools
(`/api/voice/execute`, `/api/voice/status`, routines run, `/api/voice/memory`).

**Settings** (admin unless noted): change password (all), appearance (all), link
a device / pairing code (all), users, device gateway status + re-initialise,
protected controls + auto-restore, home name, location, Goodnight order/skip,
main power switch, Apple Home (enable, QR + code, reset), Shortcut API token,
loop protection, backup (download/share) and restore (file picker), re-sync from
cloud, scan LAN, Tuya credentials, AI features (provider, key/model, local
model check), Voice (Realtime) config, add a device manually.

**Siri / Shortcuts (iOS, new)**: "Run <routine>", "Run <shortcut>", "Turn
<control> on/off", "All off", as App Intents in the main app.

## Architecture (iOS)

- New folder `experiences/ios-app/`: an Xcode project (iOS 17+, SwiftUI,
  `@Observable` state), one app target, no third-party dependencies.
- Layers, mirroring the Android app so the two stay in step:
  `Hub/` (HTTP client, SSE, reachability, server-address store with history),
  `Model/` (Codable types for the hub's JSON), `State/` (one `HomeStore` with
  rooms, live status, favourites, lock/gate flags, commands with optimistic
  updates), `UI/Sleek/` (screens and components), `UI/Settings/`, `Intents/`.
- Start from the macOS app's `HubClient`, `Models`, `Controls` and the
  `AppState.block` rule logic; copy and adapt (the Mac app keeps its own copy;
  no shared package for now).
- Voice: `AVAudioEngine` (24 kHz PCM16) over a `URLSessionWebSocketTask` to
  OpenAI Realtime with the ephemeral key from the hub, playing response audio
  through `AVAudioPlayerNode`. Tool calls are mapped to the same hub endpoints
  the web uses. If the hub's session endpoint only mints a WebRTC-style token
  that the WebSocket rejects, the builder decides between a small hub change and
  a native WebRTC path and reports it.
- `scripts/build-ios.sh`: builds, signs with the personal team and installs on
  the connected iPhone (`xcodebuild` + `devicectl`), so the weekly re-sign is one
  command.

## Architecture (Android)

Extend `experiences/android-app/`: add the launch flow (splash via the
SplashScreen API, server screen with history replacing "Change address"), and
the missing features: Goodnight, Screensaver, Voice, admin Edit Mode with all
builders and edit sheets, export/import, every Settings panel, onboarding.
Remove `WebAppActivity`. Keep widgets, tiles and Device Controls.

## Delivery stages (iOS, then the same stages on Android)

1. Shell: splash, server screen + history, sign-in, home, rooms, controls,
   live updates, master, lock/gate/protected overlays. Install on the iPhone.
2. Favourites, Routines, Automations, Shortcuts, Switch Groups (viewing and
   running), Goodnight, Usage.
3. Admin Edit Mode: edit sheets, room locks, all builders, export/import,
   every Settings panel, onboarding.
4. Insights, assistant, voice, screensaver, Siri actions.

Each stage ends installed on the phone (iOS) or as an APK (Android).

## Left to the builder

Exact file layout inside the layers; how the nav stack is persisted; icon set
(SF Symbols on iOS matched to the web's lucide icons; Android keeps `Lucide.kt`);
test approach for parsing and rule logic (unit tests for models, reachability
and address-history behaviour, rule blocks).
