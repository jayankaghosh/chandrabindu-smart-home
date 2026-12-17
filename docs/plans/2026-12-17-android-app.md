# Android app parity Implementation Plan

> Steps use checkbox (`- [ ]`) syntax for tracking. Executed inline (native), one whole-branch review at the end.

**Goal:** Bring `experiences/android-app` to the same feature set as the web's Sleek view and the iOS app, plus Android-only extras, shipped as a signed APK.

**Architecture:** Extend the existing Kotlin/Compose app (no rewrite). `data/` gains a `ServerStore` (address history, sessions per hubId), a metadata probe with no cookies, rule models and API calls; `HomeRepository` keeps owning state and live updates. New screens live in `ui/sleek/` next to the existing ones and follow `components/sleek/` and the iOS app visually.

**Tech Stack:** Kotlin 2.4, Jetpack Compose (Material 3), OkHttp 5 (+SSE, WebSocket for voice), `androidx.core:core-splashscreen`, JUnit 4 + `org.json` for JVM tests.

**Spec:** `docs/specs/2026-12-17-native-mobile-apps-design.md` (Architecture (Android), feature inventory, hubs/sessions, launch flow). The iOS app (`experiences/ios-app`) is the reference for every hub call and rule.

## Global Constraints

- minSdk 26, targetSdk 36, JDK 21 toolchain, no new paid services; new dependencies only where the platform has nothing (splash screen compat, JUnit, org.json for tests).
- No WebView anywhere: `WebAppActivity` and its links go.
- The hub enforces every rule; client checks only give a nicer message first.
- Default address `http://192.168.68.68`; hostnames and full `https://` URLs accepted.
- Copy: "Can't reach your home at <address>. Has it moved, or do you have another address?"
- A session token never goes to a hub with another hubId, is never stored as a cookie, and the metadata probe sends no cookies at all.
- Saved session and address history survive updates (existing single `server`/`session` prefs migrate).
- Protected, super-protected, `child_lock`, locked-room and Bluetooth controls are never offered to builders, groups' all on/off, Device Controls or shortcuts.

## Review Focus

1. An old hub without `hubId`: sessions fall back to the address key and still work.
2. The hub drops for one slow request: the app probes first and only shows the server screen when the probe fails or a different hub answers.
3. Upgrade from the current APK: the stored session (keyed by address) carries over to the hubId key on the first successful probe.
4. Voice transcript order: your words stay above the reply when their transcription arrives after the reply starts.
5. Switch-group all on/off with a member that became protected or sits in a locked room: that member is skipped.

---

### Task 1: Hub identity, address history and sessions per hub

**Files:** Create `data/ServerStore.kt`, `app/src/test/.../ServerStoreTest.kt`, `HubClientTest.kt`; modify `data/HubClient.kt`, `data/Storage.kt`, `app/build.gradle.kts`.

**Interfaces:** Produces `Probe` (`Hub(meta: HubMeta)`, `NotHub`, `Unreachable`), `HubMeta(name, hubId?, onboarded)`, `HubClient.probe(): Probe` (cookie-free client), `ServerStore(kv: KeyValue)` with `current`, `history`, `remember(address)`, `forget(address)`, `sessionKey(address, hubId)`, `session(key)`, `setSession(key, s)`, `hubIdFor(address)`, `setHubId(address, id)`; `PersistentCookieJar` never keeps `shc_session`.

- [ ] Tests first: history most-recent-first without duplicates, forget, normalisation (`hub.local/` -> `http://hub.local`), session keyed `hub:<id>` else `addr:<address>`, legacy migration, jar drops `shc_session`, metadata parsing (old hub without hubId/onboarded).
- [ ] Implement; `./gradlew test` green; commit "Android: remember every hub address and keep sessions per hub".

### Task 2: Launch flow (splash, server screen, lost hub, onboarding)

**Files:** modify `HomeRepository.kt`, `HomeState.kt`, `MainActivity.kt`, `AndroidManifest.xml`, `res/values/themes.xml`; create `ui/sleek/SleekLaunch.kt` (server screen, onboarding), remove `ui/WebAppActivity.kt`.

**Interfaces:** `Phase` gains `SERVER` (with `ServerReason.FirstRun | Unreachable(address) | NotHub(address)`) and `ONBOARDING`; `HomeRepository.connect(address): String?`, `hubLost()` (probes first), `onboard(password, confirm, houseName): String?`, `finishOnboarding()`.

- [ ] Tests: `LostHubDecision` (same hubId answers -> keep home; other hubId / not hub / unreachable -> lost).
- [ ] SplashScreen API keeps the splash until the first probe answers; server screen with history rows (tap connects, swipe forgets); the server screen overlays the blurred app when the hub drops; loops stop while lost and reconnect only to the same hubId.
- [ ] Onboarding: house name + admin password, then Tuya credentials + sync (or skip), as on iOS.
- [ ] Commit "Android: splash, hub address screen with history, and onboarding".

### Task 3: Shared rule fixes

**Files:** `data/Controls.kt`, `ui/sleek/SleekLists.kt`, tests `ControlsTest.kt`.

- [ ] Tests: fan level counts as on; protected/child lock never; kind regex matches web `labels.ts`; `groupTargets` skips protected, super-protected, child_lock, locked room, Bluetooth, unknown.
- [ ] Commit "Android: count fans as on and skip protected switches in group all on/off".

### Task 4: Edit Mode, rooms and devices

**Files:** create `ui/sleek/SleekEdit.kt`; modify `SleekApp.kt`, `SleekRoom.kt`.

- [ ] Run/Edit FAB for admins (remembered per device), room rename/add, room lock sheet (lock / password / remove), device edit sheet (rename, move room, relabel controls, protect), Cloud sync button.
- [ ] Commit "Android: Edit Mode with room and device editing".

### Task 5: Rule builders and export/import

**Files:** create `data/Rules.kt` (models + JSON both ways), `ui/sleek/SleekBuilders.kt`, `ui/sleek/SleekRules.kt`; tests `RulesTest.kt`.

- [ ] Tests: automation/shortcut/routine JSON round trip incl. time/sun/group/window conditions and routine actions.
- [ ] Action picker (excludes protected/super-protected), routine builder (delays), automation builder (match all/any, device/time/sun, device/routine actions, edit row in place), shortcut builder (device/group/window, API toggle, run URL), switch group editor with all on/off, duplicate/delete on every card, `.cnbdu` export (share sheet) and import (file picker).
- [ ] Commit "Android: build and edit routines, automations, shortcuts and switch groups".

### Task 6: Goodnight and Screensaver

**Files:** create `ui/sleek/SleekGoodnight.kt`, `ui/sleek/SleekScreensaver.kt`.

- [ ] Goodnight: dark overlay, rotary dial with tick + haptics, fresh reads (`?fresh=1`), Turn off, Leave it tonight, finish posts, "since last round".
- [ ] Screensaver: per-device switch, idle overlay with clock + cross-fading hub photos, admin delay, photo picker (multiple) downscaled to a 1920 px JPEG.
- [ ] Commit per feature.

### Task 7: Settings panels

**Files:** create `ui/sleek/SleekSettingsPanels.kt`; modify `SleekSettings.kt`.

- [ ] Account (password, pairing code), appearance, users, gateway, protected + auto-restore, home name, location, Goodnight order, main power switch, Apple Home (QR + code, reset), Shortcut API token, loop protection, backup (share) / restore (file picker), sync, scan, Tuya credentials, AI provider, Voice config, add device manually.
- [ ] Commit "Android: every Settings panel".

### Task 8: Voice

**Files:** create `data/RealtimeSession.kt`, `ui/sleek/SleekVoice.kt`; tests `VoiceTest.kt`.

- [ ] Tests: transcript order (committed placeholder filled later), tool call goes to the hub.
- [ ] OkHttp WebSocket to OpenAI Realtime with the hub's ephemeral key, `AudioRecord`/`AudioTrack` 24 kHz PCM16, same tools as iOS, mic permission.
- [ ] Commit "Android: voice".

### Task 9: Android extras

- [ ] Dynamic app shortcuts (long-press icon: favourites routines, All off), Quick Settings tile bindable to a routine, predictive back, themed (monochrome) icon, notification when a protected switch is off / app locked (only while the app runs live).
- [ ] Commit "Android: app shortcuts, routine tile, predictive back and themed icon".

### Task 10: Docs, APK, emulator check

- [ ] README; `scripts/build-apk.sh`; check on the emulator against the house (read-only) and the sandbox hub (destructive flows).
