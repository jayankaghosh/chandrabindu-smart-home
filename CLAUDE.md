# CLAUDE.md — Chandrabindu Smart Home knowledge base

Reference for AI agents working on this repo. Read this first. It documents what
exists, how the pieces fit, and the non-obvious constraints that will bite you.

---

## 1. What this is

A **local-first** smart-home app that controls Tuya / SmartLife Wi-Fi devices
(switches, fans, dimmers) **directly over the LAN** via [tuyapi](https://github.com/codetheweb/tuyapi).
The Tuya cloud is used **only once**, during onboarding, to discover devices,
rooms and per-device local keys. After that, day-to-day control is 100% local —
no cloud dependency.

The house it runs is "Chandrabindu" (~15 physical devices across ~10 rooms). It
is deployed on a home hub (referenced as `192.168.68.68` in several places) and
accessed from phones/tablets on the same Wi-Fi.

**Stack:** Next.js 14 (App Router) · React 18 · TypeScript · Tailwind ·
lucide-react · framer-motion · tuyapi · OpenRouter SDK (LLM + audio).

There is **no database**. All state is JSON files under `data/` (gitignored),
read/written with synchronous or promise `fs`. This is deliberate — a
single-hub, single-house deployment.

---

## 2. Sub-projects (each is its own npm package)

| Path | What | Runtime |
|------|------|---------|
| `/` (root) | The Next.js web app — the whole UI + REST API | Next 14 |
| `device-gateway/` | Daemon owning one persistent LAN connection per device | Node (CommonJS) |
| `telegram-bot/` | Standalone grammY bot controlling the house via the REST API | tsx/ESM |
| `mobile-app/` | Thin Expo/React-Native Android WebView wrapper around the hub | Expo 51 |
| `experiences/macos-app/` | Native macOS menu bar client (quick control panel + full web app window) | Swift / SwiftUI + AppKit |
| `experiences/android-app/` | Native Android client: Device Controls, Quick Settings tiles, home-screen widget + in-app panel | Kotlin / Compose (APK) |
| `experiences/vega-app/` | Native Vega OS Fire TV client: launcher, Drive player and Home Control for the remote | React Native for Vega (vpkg) |

The web app is the source of truth. The gateway, bot, and mobile app are all
**optional** satellites that talk to it (or, for the gateway, that the app talks
to). Everything degrades gracefully if a satellite is absent.

---

## 3. Local device control — the core, and its constraints

### The hard constraint: Tuya allows ONE local client per device
A Tuya panel accepts a single LAN client at a time and is flaky about freeing
that slot. Two consequences that shaped the whole architecture:

- Holding keep-alive connections leaks dead sockets until the device stops
  answering.
- Two things connecting at once → contention → connect-then-instant-disconnect
  (the classic "disconnects a few ms after connecting" symptom).

### Two control paths

**A) `lib/local.ts` — ephemeral connections (default / fallback).**
Each read or command opens a tuyapi connection, runs, and disconnects
immediately. Per-device serialization (`queues` map) guarantees at most one
short-lived connection per device at a time. Caches: `ipCache` (skip UDP
discovery), `confirmedVersion` (once a device answers at a protocol version, stop
cycling `["3.4","3.3","3.5","3.1"]`). Cold start across many devices is slow
(~20s) — hence the heartbeat (§8) to keep caches warm.

**B) `device-gateway/` — one persistent connection per device (opt-in, preferred).**
When `GATEWAY_URL` is set, `lib/local.ts` routes status reads + commands through
the gateway via `lib/gateway.ts`. The gateway becomes the **sole** local client
per device: no contention, warm-cache reads (~5–10ms vs ~20s cold), and — its
reason for existing — **real-time change events** (see §7). If the gateway is
unreachable, `lib/gateway.ts` throws `GatewayUnavailable` and callers fall back
to direct ephemeral connections. A down gateway holds no connections, so the
fallback can't contend with it. `lib/gateway.ts` has a 15s circuit breaker
(`downUntil`) so a dead gateway doesn't add a timeout to every request. A call that
waits on one panel gets 8s (`deviceWait`, longer than the gateway's own 6s), and
running out of time means "that panel isn't answering": no fallback, no breaker, or
one slow panel would push the whole house onto the direct path.

> **Key operational gotcha:** the app only uses the gateway if `GATEWAY_URL` is
> exported in the app's environment. A common "still polling / not instant"
> report = gateway is running but the app process doesn't have `GATEWAY_URL`
> set, so it's silently using the direct path.

---

## 4. The device gateway daemon (`device-gateway/`)

CommonJS, no build step (`npm start` → `node src/index.js`). Files:

- `src/index.js` — entry: starts `Gateway`, `RuleEngine`, and the HTTP server.
  Port `GATEWAY_PORT` (default 4000), host `GATEWAY_HOST` (default `127.0.0.1`,
  localhost-only).
- `src/catalog.js` — loads devices from the app's `data/catalog.json`.
- `src/connection.js` — **`DeviceConnection`**: one persistent, self-healing
  socket per device. Version detection (verified by a real `get()`), reconnect
  with backoff, live status cache (`code -> value`), emits `change` on proactive
  dp-refresh (the automation signal) and `state` on connect/disconnect. Serves
  `get()`/`set()` over the same socket (serialized). Always disconnects cleanly.
- `src/gateway.js` — **`Gateway`**: owns one `DeviceConnection` per catalog
  device; aggregates all `change`/`state` events; exposes status/command;
  `reinit()` tears down and respawns all connections. Skips devices without a
  valid 16-char key.
- `src/server.js` — localhost HTTP API the app calls. Endpoints: status read,
  command, `/events` (SSE: `snapshot` on connect + `change`/`state`), `/reinit`.
  Auth: optional `GATEWAY_SECRET` via `x-gateway-secret` header. Sends an SSE
  keepalive comment every 20s (beats nginx's 60s read timeout).
- `src/rules.js` — **`RuleEngine`**: watches `data/automations.json`, evaluates
  rules against live status caches on every real state change. **Edge-triggered**
  (fires on false→true, not repeatedly), **primed to current state on load** (so
  saving an already-true rule does NOT retro-fire), per-rule cooldown (3s),
  and **never auto-actuates protected controls** (reads `data/config.json`).
- `src/protect.js` — **`ProtectedGuard`**: when `config.json#autoRestoreProtected`
  is on, turns a protected control back ON the moment it goes off (any source),
  logs `PROTECT_RESTORE` to the app's `logs/`. Cooldown + circuit breaker so it
  never fights a stuck device; watches `config.json` (live enable/disable). See §8.

- `src/homekit.js` - **`HomeKitBridge`**: the Apple Home bridge (see §8). Uses
  `src/model.js` (port of the app's `getModel()`: catalog + overrides + config
  flags, so Home shows the user's names/rooms) and `src/actionlog.js` (writes
  to the app's `logs/`).

App-side glue: `lib/gateway.ts` (client), `app/api/events/route.ts` (SSE proxy
to the browser), `app/api/gateway/route.ts` + `app/api/gateway/reinit/route.ts`
(status + the Settings "Re-initialize" button).

---

## 5. Data directory (`data/`, gitignored — the entire app state)

| File / dir | Contents | Written by |
|------------|----------|------------|
| `config.json` | Admin `passwordHash`/`Salt`, auto-generated `sessionSecret`, `houseName`, `users[]` (standard users), room locks, Tuya creds, insights model, **protected controls**, **`superProtected`** (the lifeline switch, or `{none:true}`), `shortcutToken` (shortcut API secret), `driveFolders` (`{username: folder name in Drive/}`, when it isn't the username), `goodnight` (`{order, skip}` room ids for the Goodnight round), `location` (lat/lng), app `locked`+`lockInfo`, `loopGuard` thresholds, `driveRetired` (removed users whose Drive folders stay private) | onboarding, Settings, `lib/config.ts` (+ gateway `loopguard.js` writes `locked`) |
| `catalog.json` | Synced device catalog: `rooms[]` + `devices[]` (id, **key**, version, category, cloudName, functions with dpId/type/name/range) | cloud sync, `lib/store.ts` |
| `overrides.json` | Local edits that survive re-sync: `deviceRoom`, `deviceName`, `roomName`, `controlName`, `extraRooms` | Settings/rename, `lib/store.ts` |
| `automations.json` | `automations[]` (match all/any, conditions[] incl. time/sun triggers, actions[] incl. run-routine) | web UI, `lib/automations.ts` |
| `switchGroups.json` | `groups[]` (name + member switches kept in sync) | web UI, `lib/switchGroups.ts` |
| `gameRecords.json` | Best score ever per game (Stack the tower, Six hitter (`long`: its twelve overs), Cut in half, Make the number, Hit the note (`score` and `long`: quickest time for Straight up and Up and down, in ms)): `{<game>: {score, name, at}}`. | `lib/games/hub.ts` |
| `gameUsed.json` | What this house has already had in each game (words, pictures, prompts): `{<game>: string[]}`, so an evening doesn't repeat the last | `lib/games/hub.ts` |
| `goodnight/<username>.json` | That user's last finished Goodnight round: `{checkedAt, on[]}` (ignored after 12h) | `lib/goodnight.ts` |
| `shortcuts.json` | `shortcuts[]` (manually run IF/THEN: match, conditions incl. group + time window, actions, `apiEnabled`) | web UI, `lib/shortcuts.ts` |
| `suntimes.json` / `automationFired.json` | Cached daily sun times / per-trigger fired dates | `lib/sunTimes.ts`, `lib/automationScheduler.ts` |
| `history/YYYY-MM-DD.jsonl` | Boolean on/off transitions `{deviceId,code,value,at}` for the Usage report | **gateway** `device-gateway/src/history.js` |
| `screensaver/<id>.<ext>` | Admin-uploaded screensaver images | `/api/screensaver/images` |
| `driveTaste/<username>.json` | That person's likes and dislikes on the drive and the last suggestions of what to add | `lib/driveTaste.ts` |
| `profiles/<username>.json` | The name and avatar that person goes by on the TVs, and how they read the time: `{name, avatar, timeFormat: "12"\|"24"}` | `lib/profiles.ts` |
| `tvSets.json` | Which TV set each TV stick is plugged into, and the token that set gave the hub (a secret) | `lib/tvSets.ts` |
| `linkedDevices.json` | Devices signed in with a code: whose, what they are, when linked and last seen (never the token) | `lib/linkedDevices.ts` |
| `confirmations.json` | What to ask before a film or series starts. Written once with the 18+ question, then **edited by hand** (README, "Asking before a film starts") | `lib/confirmations.ts` |
| `confirmations/` | Pictures for those questions, put there by hand (not in backups) | by hand |
| `confirmed/<username>.json` | What that person agreed to: `{<question id>: {<film path or series folder>: time}}` | `lib/confirmations.ts` |
| `drivePlaces/<username>.json` | Where that person left each film, episode and series: `{films, series}` | `lib/drivePlaces.ts` |
| `driveShares.json` | `{shared: string[]}`: Home Drive paths (inside people's own folders, `Drive/<person>/…`) made visible to the whole house; a shared folder shares everything under it. Backed up | `/api/drive/share`, rename/move/delete in `/api/drive/entry` (`lib/driveShares.ts`) |
| `drive-thumbs/` | Cached Home Drive thumbnails (only made when ffmpeg is installed). The drive's files themselves are NOT here: they live under `DRIVE_ROOT` (external disk, not backed up) | `/api/drive/thumb` |
| `drive-mp4heads/` | Generated MP4 headers for MKV films, named by path + size + modified time (an empty file = "can't be shown as MP4"). Capped at 5 GB, least recently used dropped first; safe to delete, not backed up | `lib/mkvHeads.ts` |
| `homekit/` | Apple Home bridge identity (`identity.json`: setup code, MAC-style id) + HAP pairing data (`persist/`). Included in backups so a restored hub stays paired | gateway `src/homekit.js` |
| `routines.json` | Routines (named lists of actions) | web UI, `lib/store.ts` |
| `favourites/<username>.json` | Per-user starred controls (`{deviceId, code}[]`) | `lib/favourites.ts` |
| `insights/<days>d_<date>.json` | Cached LLM insight reports | `lib/insights.ts` |
| `pairing.json` | Short-lived pairing codes | `lib/pairing.ts` |
| `chatbot/memory` | Assistant long-term memory | `lib/chatMemory.ts` |

`catalog.json` holds **secret local keys** — never commit, never log, never send
off-device. `config.json` holds password hashes and the session-signing secret.

---

## 6. Auth model (`lib/auth.ts` + `lib/config.ts`)

- **Cookie:** `shc_session` = a standard **HS256 JWT** (`base64url(header).
  base64url(payload).base64url(sig)`) with claims `{sub, role, cs, iat, exp}`,
  signed with `sessionSecret`. **1-year lifetime** (`exp` + cookie `maxAge`,
  `SESSION_MAX_AGE`). `cs` is a credential stamp = `sha256(passwordHash).slice(0,16)`,
  so changing/deleting the account's password invalidates outstanding tokens.
  Because `sessionSecret` is persisted on disk (never regenerated on boot),
  sessions survive server restarts. Legacy `base64url(payload).hex(hmac)` tokens
  (payload `{u,r,t,cs}`) are still accepted by `readSessionToken` for a seamless
  upgrade. Also accepts `Authorization: Bearer <token>` (bot + paired devices).
- **`isSecureRequest()`** decides the cookie `secure` flag from
  `x-forwarded-proto` / URL protocol — **not** from `NODE_ENV` (a `secure`
  cookie over plain-HTTP LAN would be dropped by the browser).
- **Roles:** `admin` (the onboarding superadmin, reserved username `admin`,
  read+write+manage) and `user` (standard users added by admin; read + execute
  only). Guards: `guard()` (any session) and `guard({ admin: true })`.
- **Turning a user off:** `users[].disabled` (`PUT /api/users/[username] {disabled}`, the switch in Settings > Users).
  Every session of theirs is refused from the next request and they can't sign in; nothing of theirs is deleted.
  Never yourself or the superadmin. `/api/events` checks its session again every 5 s, so an open TV hears it at once.
- **Room locks:** admins can password-lock a room; unlocks are recorded
  per-session in the `shc_unlocks` cookie.
- **Pairing (`lib/pairing.ts`):** a signed-in user mints a 6-digit code
  (`POST /api/pairing/code`); an external client exchanges it for a session
  token (`POST /api/pairing/token`). Single-use, 5-min TTL. **Paired sessions always
  have standard access**, even for an admin account: the JWT carries `paired: true` and
  `readJwt` then returns role `user` (the account's own role is ignored), and
  `requireDrive` refuses anything but reads. `guard({ account: true })` also keeps them
  off password, authenticator setup (it ends in a full sign-in) and new pairing codes. Tokens paired before this rule have no
  mark and keep the account's role until they are paired again. Each pairing gets an id in the token and an entry in
  `data/linkedDevices.json` (`GET/DELETE /api/pairing/devices`, "Your linked devices" in Settings > Account): revoking
  signs out that device only. A device sends what it is itself (`PUT`, for its own entry). This is how the
  Telegram bot (and future TV/POS clients) authenticate **without ever seeing a
  password**.
- **TV sign-in QR (`lib/linkRequests.ts`, in memory):** a TV's sign-in screen asks for one (`POST /api/pairing/request`
  `{client, model, hub}`) and draws the QR rows the hub sends. The QR is the web page `<hub>/link/<id>` (built from the
  address the TV itself uses), so a phone's own camera opens it; its "Open in the app" goes to `chandrabindu://link/<id>`,
  and a signed-in browser can approve there. The id only names the request; the TV polls with a separate secret
  (`/api/pairing/request/poll`) and, once someone approves (`GET/POST /api/pairing/approve`, full accounts only), gets an
  ordinary pairing code to redeem, so a QR sign-in is a pairing in every way (standard access, listed, revocable).
  One use, 5 minutes, at most 50 waiting. Apps: "Scan a QR" in Link a device. Android scans with Google's code scanner
  (no camera permission), iOS with AVFoundation. A hub without the route makes the TV fall back to codes only.

---

## 7. Real-time updates (SSE)

`components/useHomeData.ts` (Sleek) and the Classic `Dashboard` both open an
`EventSource("/api/events")`. That route proxies the gateway's SSE stream:
`snapshot` (full state on connect) → sets `live=true`; `change` (a dp value
changed) and `state` (device connect/disconnect) patch `statusByDevice`. When
`live` is false (no gateway), a **20s polling fallback** kicks in per device.
Rooms are read again when the stream comes back after a drop, and every 10 minutes
on a screen left open (`useKeepFresh.ts`). `/api/events` answers 204 both without a
gateway and while one restarts, so the native apps poll and ask again after 60s.
Result: a switch toggled by one user (or physically) reflects on all clients in
real time when the gateway is up.

---

## 8. Feature reference

- **Favourites** (`lib/favourites.ts`, `/api/favourites`, `components/Favourites.tsx`,
  `SleekFavourites.tsx`): per-user starred individual controls. Toggled via a
  long-press / right-click **context menu** ("Change state" + "Add/Remove
  favourite"), not a persistent star. `favKey.ts` builds the `deviceId:code` key.
- **Routines** (`routines.json`, `/api/routines`, `Routines.tsx`,
  `SleekRoutines.tsx`): named lists of actions run in one tap (`/api/routines/[id]/run`).
- **Automations** (`lib/automations.ts`, `/api/automations`, `Automations.tsx`,
  `SleekAutomations.tsx`): admin-authored IF/THEN rules (conditions with
  AND/OR = match all/any; actions set on/off/fan values). Non-admins can view.
  Conditions have a `type` (`AutomationCondition` in `lib/types.ts`):
  - `device` (default; also matches legacy rules with no `type`) — a device
    control equals a value. A **guard** ("IF"). **Executed by the gateway's
    `RuleEngine`** on device-change edges, as before.
  - `time` (`{time:"HH:MM"}`) and `sun` (`{event, offsetMin}`) — **triggers**
    ("WHEN"), fired once/day by the **app-side scheduler**
    (`lib/automationScheduler.ts`), NOT the gateway. A rule reads as "WHEN a
    trigger is due, IF the device guards pass (per match), THEN run actions".
  - The gateway re-primes a device rule when its panel connects, so a switch that was
    already on never looks like a press after a restart or a dropped connection. In the
    same way `ProtectedGuard` checks a panel when it connects and turns on a protected
    switch that went off meanwhile (not the mains plug: a deliberate off isn't remembered).
  - **Ownership split (no double-fire):** any rule that contains a trigger is
    evaluated solely by the app scheduler; `device-gateway/src/rules.js`
    `loadAutomations()` skips those rules. Device-only rules stay in the gateway.
- **Automation scheduler** (`lib/automationScheduler.ts`): an in-process 30s
  loop started by **`instrumentation.ts`** when the server starts, before any page is
  opened, and never during `next build`. ⚠️ Start background work only there: it used
  to start from `app/layout.tsx`, so after a restart (a deploy, or Ubuntu's automatic
  updates around 6-7 am) nothing ran until someone opened the web page. Its imports
  sit inside `if (process.env.NEXT_RUNTIME === "nodejs")`, or the Edge build fails on
  `crypto`/`net`. The one-time schedules (`lib/schedules.ts`) start there too.
  Each tick fires due time/sun triggers, checks guards via `getStatusLocal`, and
  runs actions with `setCommandLocal` (skipping protected controls, like the
  gateway). When a trigger is due is decided in `lib/automationTriggers.ts` (no server
  imports, tested): up to 5 min late, or up to 30 min on the first check after a start
  if the rule has no IF and wasn't saved after its time. A rule is marked as run before
  its actions, so a slow one never runs twice (`data/automationFired.json`, by trigger
  time, so a trigger moved later runs again that day). Actions that fail are tried 4 more
  times, 30s apart, since a panel may not be connected yet after a restart. Sun times come from
  `lib/sunTimes.ts` (fetches `api.sunrisesunset.io` once/day using the config
  `location` lat/lng, cached to `data/suntimes.json`; no location → sun triggers
  are skipped). Location is set in Settings → **Location** (`/api/location`,
  `getLatLng`/`setLatLng` in `lib/config.ts`).
- **Insights** (`lib/insights.ts`, `/api/insights`, `Insights.tsx`): feeds
  recent action logs (`logs/`) to an LLM via OpenRouter, caches per timeframe.
  On-demand, not real-time. Default model `qwen/qwen3-coder:free`.
- **AI Assistant** (`lib/chat.ts`, `/api/ai/chat`, `Assistant.tsx`): NL Q&A about
  the home + translates requests into validated device actions the UI confirms
  before running. Has long-term memory (see below).
- **Shared assistant memory** (`lib/chatMemory.ts`) — **one store used by both
  the chat and voice agents**, two tiers:
  - **Personal** — `data/chatbot/memory/<username>.json`, private to that user.
  - **Core (house)** — `data/chatbot/core-memory.json`, read by *every* user's
    agent. **Only the superadmin writes it, and only on explicit intent**
    (`scope:"core"` — "remember for everyone / in core memory"). A non-admin's
    core request is **downgraded to personal server-side** in `applyMemoryUpdate`.
  Everyone reads core + their own personal. The model proposes
  `memory.{add,remove,scope}` (chat, in its JSON) or calls the `remember` tool
  (voice → `POST /api/voice/memory`); both route through the same
  `applyMemoryUpdate(username, update, {isAdmin})`. Existing `admin.json` stays
  the admin's personal memory (no migration; core starts empty).
- **Run-routine automation action** (`lib/types.ts` `RunRoutineAction`): a THEN
  action can be `{type:"routine", routineId}` instead of a device set. Executed
  by both evaluators — the app scheduler via `lib/runRoutine.ts` (`runRoutineActions`,
  session-less, skips protected, honors delays) and the gateway `RuleEngine.runRoutine()`
  (loads `routines.json`). Authored via a Device/Routine toggle in both builders.
- **Switch Groups** (`lib/switchGroups.ts`, `data/switchGroups.json`,
  `/api/switch-groups`, `components/sleek/SleekSwitchGroups.tsx`): named sets of
  Boolean switches kept in sync — any member on → all on, any off → all off.
  Synced by the **gateway** `GroupSyncEngine` (`device-gateway/src/groups.js`) on
  the `change` stream; loop-safe because it only commands a member whose cached
  value differs from the target (the fan-out self-terminates), and skips protected
  members. Sleek-only authoring (admin + Edit Mode), a home section + `switchGroups`
  screen.
- **Shortcuts** (`lib/shortcuts.ts`, `data/shortcuts.json`, `/api/shortcuts`,
  `components/sleek/SleekShortcuts.tsx`, Sleek "Shortcuts" section): IF/THEN rules
  that **run only when triggered**, never in the background. `runShortcut()` checks
  the IF against live state (`getStatusLocal`) and, if it holds (match all/any; no
  conditions = always), runs the THEN like an automation (`setCommandLocal`, skips
  protected, run-routine via `runRoutineActions`; app lock -> 423). Conditions
  (`ShortcutCondition` in `lib/types.ts`): `device` (shares `guardMet` with the
  scheduler), **`group`** ("all lights / all switches in the house or a room are
  off" or "any is on"; lights = light-named Booleans (`controlKind`) + dimmers;
  protected and `child_lock` never count; unreachable panels are ignored and
  reported) and **`window`** (between two points, each a clock time or
  sunrise/sunset ± min, may wrap midnight; sun points need the Settings location).
  Built with `SleekAutomationBuilder mode="shortcut"`. Run from the card (any user)
  via `POST /api/shortcuts/[id]/run`, or, when the shortcut's **`apiEnabled`** is on,
  with no session via **`GET /api/shortcuts/[id]/run?shortcut_token=…`** (for an
  iPhone Shortcut on "joined home Wi-Fi"). The token is one shared secret in
  `config.json#shortcutToken`, managed in Settings > Shortcut API
  (`/api/shortcuts/token` GET/POST regenerate/DELETE, admin); constant-time check,
  failures rate-limited; it appears in proxy access logs, so it is regenerable.
  Response JSON: `{ran, conditionsMet, done, failed, skippedProtected, conditions[], message}`.
- **Goodnight round** (`components/sleek/SleekGoodnight.tsx`, Sleek home tile
  "Goodnight", `lib/goodnight.ts`, `/api/goodnight` GET + PUT (admin),
  `/api/goodnight/check` POST, Settings > Goodnight round =
  `components/GoodnightSettings.tsx`): a calm bedtime check, built for someone who
  likes to check every room is off before sleeping. A dark full-screen overlay
  (`z-[65]`, opened from `SleekApp`, not a nav-stack screen) walks the rooms in
  the admin-set order (`config.json#goodnight.order`, drag-to-reorder with
  framer `Reorder` + a grip handle; unticked rooms go in `skip`; new rooms are
  appended). A rotary **dial** (drag, scroll wheel, arrow keys, or prev/next
  buttons) steps between rooms with a WebAudio tick (mutable,
  `localStorage["sleek-goodnight-sound"]`) and `navigator.vibrate` where it exists.
  Landing on a room re-reads its panels **from the devices themselves**
  (`/api/devices/[id]/status?fresh=1` -> `getStatusLocal(meta,{fresh})` ->
  gateway `/status/:id?fresh=1`); a room counts as checked once confirmed, every
  panel answered (or she chose "Leave it tonight") and nothing in it is on
  (switches + fans, via `countsAsOn`; protected, super-protected and `child_lock`
  never count). Anything on gets a one-tap Turn off. When every room is checked it
  shows "The house is asleep" and POSTs the round (what was still on) per user.
  The next round opens with what changed since then: gateway history for switches
  (needs the gateway), plus anything on now that wasn't on then (covers fans and
  the no-gateway case). Deliberately no counters or streaks. Locked rooms are
  shown from the live connection and can't be switched off from the round.
- **Item export / import** (`lib/itemTransfer.ts`, `/api/items/export?kind&id`,
  `/api/items/import?kind`, `components/sleek/ItemTransfer.tsx`): any single
  routine / automation / shortcut downloads as `<timestamp>.cnbdu`, a JSON envelope
  `{format:"cnbdu-item", kind, item, routines?}` (distinct from the full-backup
  `format:"cnbdu"`; each import/restore rejects the other with a pointer).
  Automations and shortcuts bundle the routines they run; import reuses a routine
  with the same id or recreates it from the bundle. Imports always create a NEW
  record (name gets " (imported)" if taken); switches/rooms missing on this hub
  are dropped and listed as warnings. Admin + Edit Mode (Export icon per card,
  Import next to "New …").
- **Loop-protection kill switch / app lock** (`config.json#locked`+`lockInfo`,
  `device-gateway/src/loopguard.js`, `components/LockedOverlay.tsx`,
  `/api/lock`, `/api/loop-guard`): the gateway `LoopGuard` counts real toggles per
  switch in a sliding window; if one switch toggles more than `maxToggles` times
  within `windowSec` seconds (config `loopGuard`, **default 20/20**, set in
  Settings → Loop protection), it **TRIPS**: writes `locked:true` to `config.json`
  (read-merge-write), emits a `lock` SSE event, logs `LOOP_LOCK`. On trip it does
  **NOT** touch devices — it just halts. Enforcement: the gateway's
  `gateway.command()` refuses while `gateway.locked`, and the app's single choke
  point `setCommandLocal()` throws `AppLockedError` (blocks manual/routines/voice/
  AI/scheduler at once → `/api/rooms` also returns `locked`). Every client shows the
  non-dismissible `LockedOverlay` ("APP IS LOCKED", polls `/api/lock`); **admins get
  Unlock** (`PUT /api/lock {locked:false}`), which the gateway sees via its config
  watch and resets its counters. Getters/setters: `isAppLocked`/`setAppLocked`/
  `getLockInfo`, `getLoopGuard`/`setLoopGuard` in `lib/config.ts`.
- **Master on/off** (`/api/master`, `components/sleek/SleekMasterControl.tsx`): a
  persistent floating power button on **every** Sleek screen (rendered in
  `SleekApp` outside the screen switch) → expands to **All On / All Off**, each
  behind a confirm dialog. The endpoint enumerates every controllable Boolean via
  `getModel`, **skips protected + Bluetooth + locked rooms**, and `setCommandLocal`s
  each (master-off leaves protected on). Blocked by the app lock like any command.
- **Usage report** (`/api/usage`, `lib/history.ts`, `components/sleek/SleekUsage.tsx`,
  Sleek "Usage" section): per-control **on-duration / off-duration / toggle count**
  over a range (1h/3h/12h/1d/3d/7d/custom), grouped by room. Data is the **gateway's**
  history store (`data/history/*.jsonl`, written by `device-gateway/src/history.js`
  from the `change` stream — Boolean only, **forward-only**, needs the gateway
  running). `aggregateUsage(from,to)` reconstructs intervals; the state before the
  first in-window event is inferred as the opposite of that event's value.
- **Screensaver** (`config.json#screensaver` = `{idleSec, images}`, `/api/screensaver`,
  overlay `components/sleek/SleekScreensaver.tsx`, screen `SleekScreensaverSettings.tsx`):
  after `idleSec` of no input, a Sleek idle overlay (`z-[80]`, below the lock) fades
  in a fullscreen clock + cross-fading images; any input dismisses. Managed from a
  **home "Screensaver" section** (not Settings): the **enable toggle is per-device**
  (`localStorage["sleek-screensaver-on"]`; the overlay listens for the
  `sleek-screensaver-change` event); **admins** set the idle delay and manage the
  shared images. Image add is **drag-and-drop of files, multiple, or whole folders
  (recursed)** via `components/sleek/screensaverUpload.ts` (`collectImageFiles` uses
  `webkitGetAsEntry`), and every image is **downscaled client-side** (canvas → ≤1920px
  JPEG) before upload to dodge proxy body limits (the 413). Images upload to
  `data/screensaver/` via `POST /api/screensaver/images` (admin, multipart) and serve
  from `GET /api/screensaver/images/[id]`. GIFs upload as-is (bump nginx
  `client_max_body_size` for large ones).
- **Backup / restore** (`lib/backup.ts`, `/api/backup`, `/api/restore`, Settings →
  Backup & restore): `GET /api/backup` (admin) bundles the state JSON files
  **including secrets** (config, catalog, overrides, routines, automations,
  switchGroups, driveShares, favourites/, chatbot/) into a `.cnbdu` JSON envelope downloaded as
  `<timestamp>.cnbdu`. `POST /api/restore` (admin, multipart or raw body) validates
  and writes them back (path-traversal-guarded), then `gatewayReinit()`. The file
  holds password hashes + keys — treat as a credential; a restore can end sessions
  if the session secret changes.
- **Protected controls** (`config.json`, `/api/devices/[id]/protect`,
  `/api/protected`): controls that should stay ON (e.g. a modem). `/api/protected`
  (admin-only) reports live state. **Both themes** show the intrusive popup
  (`components/ProtectedAlert.tsx`, shared) on every load when a protected control
  is off, dismissible until next load (in-memory `protDismissed` flag in
  `SleekApp.tsx` / `Dashboard.tsx`); Classic also keeps its inline red banner as
  the after-dismiss reminder. The gateway rule engine never auto-actuates a
  protected control as an automation *action*.
- **Super-protected switch / lifeline** (`config.json#superProtected`,
  `/api/super-protected`, `components/SuperProtectedGate.tsx`,
  `components/SuperProtectedSettings.tsx`): the single switch that powers the
  internet, router and hub. It is a stricter form of a protected control:
  - **Setup gate.** Until an admin sets it, the app refuses to operate. Every
    signed-in client renders `SuperProtectedGate` (z-[95], both themes, driven by
    `superProtected.configured` from `/api/rooms`). A normal user sees "contact
    your admin"; an admin gets a Boolean-control picker plus a "my main switch
    isn't a smart switch" button (saves `{none:true}`, which satisfies the gate
    without protecting anything). Also settable in Settings, "Main power switch".
  - **Value shapes** (`SuperProtected` in `lib/types.ts`): `null` (unset, gate on),
    `{deviceId, code}` (a smart switch), or `{none:true}` (dumb switch, gate off,
    no enforcement or badge). Choosing a device also adds it to the protected set,
    so it inherits all protected behaviour (excluded from counts, skipped by
    master-off, never actuated by automations, the off-popup).
  - **Cannot be turned off, from any path.** Enforced server-side at the command
    route (403 `superProtected`), at `setCommandLocal` (`SuperProtectedError`,
    covers routines/voice/AI/scheduler/master), and in the gateway's `command()`
    (covers group sync + rule engine). Turning it ON is always allowed.
  - **Always auto-restored.** The gateway `ProtectedGuard` restores the lifeline
    switch the instant it goes off, even when the global auto-restore toggle is
    OFF (it reads `superProtected` from config, sets `gateway.superProtected`).
  - **UI.** Shown but locked in both tiles (`SleekControlTile`, `ControlTile`)
    with a loud "SUPER PROTECTED, cannot be turned off" overlay (`fn.superProtected`
    from `getModel`), replacing the plain protected grey-out.
- **Panel lock (child lock)** (`lib/panelLock.ts` `CHILD_LOCK_CODE`/`isChildLock`,
  `components/PanelLockToggle.tsx`): Tuya `kg` panels expose one `child_lock`
  Boolean DP that disables the panel's physical buttons (app/LAN control still
  works). It is **panel-wide** (no per-gang lock on this hardware). It is NOT
  shown as a normal control tile: both themes filter `child_lock` out of the
  control grid and render a dedicated "Buttons locked / unlocked" toggle in the
  panel header (`SleekRoomDetail`, `RoomCard`). **Admins toggle it; everyone else
  sees it read-only** (enforced server-side in the commands route, 403
  `childLock`). It is also excluded from the "N on" counts and from the
  super-protected picker (it is a lock, not a switch), and Master on/off never
  touches it (else master-on would lock every panel).
- **Apple Home / HomeKit bridge** (`device-gateway/src/homekit.js`, `/api/homekit`
  + `/api/homekit/reset` (admin), `components/HomeKitSettings.tsx`, Settings >
  Apple Home, `config.json#homekit.enabled`, default OFF): publishes the house to
  the iPhone **Home app** with HAP-NodeJS, so every iPhone/iPad/Watch gets
  Control Center, Lock Screen, widgets, StandBy and Siri with **nothing to
  install** (works on the LAN without an Apple TV/HomePod; those only add
  remote access/automations). Runs **inside the gateway**: state is read from the
  live connection caches (offline panel = "No Response"), `change` events push
  live, and every write goes through `gateway.command()` so the loop-guard lock
  and super-protected refusal still apply; writes are also refused while the app
  is locked or the setup gate is open, and logged as `COMMAND` (user "Apple Home").
  - **Layout:** one bridged accessory **per room** (user assigns ~10 rooms once,
    then optionally "Show as Separate Tiles"), each control a service named via
    `ConfiguredName`; plus a "Routines" accessory with a momentary switch per
    routine (runs `RuleEngine.runRoutine`, flips back off after 1s).
  - **Mapping:** Boolean -> Lightbulb / Outlet / Fan / Switch by name keywords;
    Integer -> Lightbulb + Brightness; numeric fan Enum ("0","25".."100") ->
    Fanv2 Active + RotationSpeed stepped to the levels; other enums skipped.
  - **Never exposed** (HomeKit has no admin role): protected, super-protected,
    `child_lock`, password-locked rooms, Bluetooth devices.
  - Watches config/catalog/overrides/routines and re-syncs (adds, removes, renames
    services on the live bridge). Pairing: QR (generated server-side by `qrcode`
    from `bridge.setupURI()`) + 8-digit code in Settings; Reset pairing removes it
    from every Home and makes a new code. HAP port `HOMEKIT_PORT` (default 51826)
    plus mDNS (5353/udp) must be reachable on the hub's LAN.
- **Home Drive** (`lib/drive.ts`, `drivePaths.ts`, `driveIndex.ts`, `driveUpload.ts`,
  `driveApi.ts`, `httpRange.ts`, `/api/drive/*`, `components/drive/`): a file drive
  on an external disk plugged into the hub, **home network only**. Off unless
  `DRIVE_ROOT` is set; `/api/drive/status` reports `enabled` (env set) and
  `connected` (the folder has something visible, so an unmounted disk reads as
  not connected).
  - **Home-only guard** (`lib/lanNet.ts`, `lib/lanGuard.ts`, `homeOnly()`): every
    drive route except `/api/drive/status` (signed in only, so a client away from
    home can see why it is blocked) requires the request's `X-Real-IP` (set by nginx) to be inside a
    LAN subnet (the hub's own IPv4 interfaces, or `LAN_SUBNETS`). Loopback and
    100.64.0.0/10 (Tailscale) are never home. In dev (`NODE_ENV` not production) a
    missing header counts as home. Off the LAN the route answers 403
    `{error:"lanOnly", lanUrl}`; `GET /api/net` (public) returns `{home, lanUrl}`
    and `/api/metadata` carries `lanUrl` too. `lanUrl` = `HUB_LAN_URL`, else
    `http://<first LAN IPv4>`. The guard trusts nginx, so the Next server must
    listen on 127.0.0.1 only (see §13).
  - **What is where (asked for by Joy, 2026-12-26):** the drive holds two folders, and nothing else in it is shown to
    anybody, the admin included:
    - **`Theatre/`**: every film and series, and `Library/`. Everyone sees all of it. **New films and shows always go in here.**
    - **`Drive/<person>/`**: one folder per person, for everything that isn't Theatre's. The folder's name is the
      username unless `config.json#driveFolders` (`{username: folder}`) says otherwise: `admin` is `Drive/Joy`, `indu` is
      `Drive/Indu`. Nobody can be added with a name that is someone else's folder.
  - **Scopes** (`?scope=` in `/api/drive/list` and `/search`, `lib/driveIndex.ts`): `mine` (*My Drive*, one's own folder),
    `others` (*Shared by others*: what other people marked, flattened into one list), `theatre`, and `shared` (all one may
    see: older apps and "Move to" use it). `lib/drivePaths.ts` has the rules: `ownerOf` ("house" for Theatre, a username,
    or "" for what nobody may see), `canWrite` (the owner; in Theatre the admin). The drive's root, anything directly in it
    and each person's own folder can't be renamed, moved or deleted (`isStructural`).
  - **Paths from before the two folders** (`theatrePath`): a path that doesn't start with `Theatre/` or `Drive/` is read as one
    inside Theatre, so an app that isn't updated yet, or a place saved earlier, still finds its film.
  - **Sharing** (`lib/driveShares.ts`, `PUT /api/drive/share {path, shared}`): a person's folder is private, from the admin
    too. Its owner can make any item inside it "Visible to everyone in the house"; a shared folder shares
    everything beneath it, files added later included, and an item under it can't
    be unshared alone (409 "Shared by folder <name>"). Theatre is always visible (400 on share), and a person's whole
    folder can't be shared (400).
    `canSee` gates list, search, file, thumb and
    entry; a hidden item is always **404**, never 403. Listing a hidden folder that
    holds shared items returns just those shared roots, flattened. List entries carry
    `shared` and `sharedVia` (the shared folder above, when inherited). Sharing never
    grants write rights. Rename/move rewrites stored paths (a move into Theatre
    drops them), delete drops them.
    Folder names match case-insensitively (`Drive/JOY/x` is Joy's, for
    exFAT disks); share paths match exactly. A full index walk of a mounted disk
    drops stored shares whose path is gone (never when a folder couldn't be read
    or the disk reads empty), so deleting and re-creating an item outside the app
    within the 10-minute index age keeps its share until the next rebuild.
    Removing a user drops their shares; their folder stays on the disk, seen by nobody until the name is added back.
    Reads also check the real path behind symlinks. Known and accepted: the
    names of hidden folders above a shared item show in its `path`/`parent` and
    match in search.
    A corrupt store is renamed to `driveShares.json.corrupt-<time>` before a
    change starts it empty; any other read error fails the change.
  - **Uploads:** chunked and resumable (32 MiB pieces, `lib/driveUpload.ts`), never
    overwrite (a clash gets a new name). Partials live in `DRIVE_ROOT/.uploads` and
    are dropped after 24h idle. Downloads and video/audio stream with HTTP Range
    (`lib/httpRange.ts`). Thumbnails come from ffmpeg and are skipped when it is
    not installed.
  - **MKV as MP4** (`lib/mkvMp4.ts`, `lib/mkvHeads.ts`): Amazon's TV player can't
    jump in an MKV over HTTP but can in an MP4. `GET /api/drive/playable?path=`
    looks for a header made earlier (it never scans, see below) and answers
    `{as:"mp4"}` or `{as:null}`; then `/api/drive/file?path=&as=mp4` serves a
    generated MP4 header followed by the untouched MKV bytes (409 without a ready
    header, never the plain file). H.264/HEVC with AAC only; anything else, damaged
    files and Dolby Vision are null. Raise `VERSION` in `mkvHeads.ts` when the header changes.
    **Making headers is off:** it reads every film in full, and the hub's disk is failing (read
    errors, then a freeze on 2026-12-22). Nothing calls `startPreparingFilms()` or `canShowAsMp4()`
    in `lib/mkvHeads.ts`, and the Vega app no longer asks for them (it reads MKVs itself, section 11e).
    Don't turn it back on before the disk is replaced.
  - **Scan pictures** (`GET /api/drive/frame?path=&t=`): one 320 px JPEG of the keyframe before `t` seconds, for
    the TV players' scan; `&size=screen` gives 1280 px, behind the resume question. Made on request by ffmpeg, never stored, in the thumbnails' two slots.
  - **Adding a film or show to the drive.** "Put this film / episode / season in the hub" is the whole request. **Every
    time, do all of these steps, in this order, without asking first** (the details are in README, "Adding films and shows"):
    1. **Look it up online:** real title, year, genres, director, lead actors; for a series also every season's episode
       numbers, titles and what happens in each. If the user says a download is finished, take their word: no frame by frame check.
    2. **Subtitles:** English, checked against that very copy. **Only a film or show in an Indian
       language gets a second file:** that language written in English letters, never in its own script (Hindi:
       `<video>.hi.srt`, "kitne aadmi the"). Everything else (Japanese, French, ...) gets English only, unless another
       language is named.
    3. **Sound and video the Vega stick can play** (AC3 / DTS become AAC). Convert on the Mac, before copying: the hub's
       disk is failing, so only copy to it.
       **The picture times must go back and forth when the video has B-frames** (`ffprobe -show_entries packet=pts_time`). Some
       MP4s list them in stored order, and players then drop half the frames: `-c copy -bsf:v dts2pts` mends one without loss.
    4. **Pictures:** poster and fanart in `Theatre/Library/pictures`.
    5. **Description** in our own words, never copied, giving nothing away.
       **Groups** go in the same `genres` list, after the real genres: every one already in the file that fits ("Anime",
       "Based on a book", "Under 100 minutes" by its real running time), so each row on Home stays complete. **Every title is in
       at least one narrow group** ("Eerie vibes", "First love", "Under the sea": about 3 to 12 titles), as wide ones ("Disney
       movies", "Animation") are too long to find anything in. Start a new narrow one once three titles share it, never one
       whose name gives a story away, and add its name to `rows` at the top of the file: each person sees the ones
       that suit them first (`groupsFor`), and every other row follows with the widest last.
    6. **Rating and warnings:** `rating` is its age certificate (India's CBFC first: U, UA 13+, A...; else the UK's or the
       US's), from a source that says so, never guessed. **If it is for adults** (A, 18, R18, NC-17, TV-MA), add `warnings`,
       the reasons in a few plain words each ("strong violence", "drug use"): together they make the "For adults only"
       question come up before it starts. Tell the user which certificate was used, and when none could be found.
    7. **Copy** the folder into **`Theatre/`** on the drive (`/home/joy/shared/Theatre/<film or show>/`, never beside it), each file under a hidden name (`.incoming.part`), compare checksums, then rename it. Never overwrite a video.
    8. **Put all of it in the JSON,** `Theatre/Library/library.json`, every path in it starting with `Theatre/`: for a film, title, year, description, genres, keywords, poster,
       backdrop, rating and warnings; for a series the same, plus `seasons` with every episode's number, file, title,
       description and `nextAt` (the second its credits start, found by looking at that very file's last minutes; if a scene
       follows the credits, where that scene ends). Copy the old `library.json` aside before replacing it.
    9. **About:** `Theatre/Library/about/<name>.json` for every new title, named as `about` in its library entry (format in README):
       directors, main cast with characters, a longer description, trivia (up to 10 juicy, sourced behind-the-scenes stories only
       real fans know; never awards, box office or encyclopedia facts), and for a series every episode. Nothing given away, in trivia and character names either. **One photo per person** in `Theatre/Library/people/`:
       use the one that is there, fetch only for someone new.
    10. **Check:** `node scripts/check-library.mjs <the drive's folder>` on the hub, until no film or show is named (it looks
       only in Theatre; someone's own videos belong in their folder in `Drive/`).
    11. **Delete it from the Mac:** once the checksums match, the download and anything made from it go to the Mac's Trash.
        Emptying the Trash is the user's.
  - **Thousands of films:** `GET /api/drive/search` gives at most 1,000 at a time and the `total`; ask again with `&offset=`
    until it is reached (`allParts` in `library.ts` and `Drive.kt`). `&own=1` leaves out Theatre/Library/ and subtitle files. The
    Theatre and both TV apps load the text of the whole list, so rows and search are instant, but draw cards and fetch
    pictures only near the screen: `components/More.tsx` on the web (also the Drive section), lazy lists on the TVs. Never
    `map` a whole list of files into cards. `library.json` may be up to 16 MiB (`LIBRARY_MAX_BYTES`, in three places).
  - **Theatre's rows on the web** (`RowView` in `components/theatre/parts.tsx`): away from the screen a row is only its name, and
    comes back at the same card. The rows beside the focused one are always drawn, or held arrow keys outrun the scrolling and stop.
  - **The library file** (`Theatre/Library/library.json`, format in README, `lib/driveLibrary.ts`): the one place that says
    what the drive's films and shows are. **Any change to a film's or show's files (added, renamed, moved, removed)
    changes this file and `Theatre/Library/pictures` in the same go.** Film and season folders hold only videos and their
    subtitles. Older `film.json`, `series.json`, `poster.jpg` and `fanart.jpg` files are no longer read when
    a film is in the library; they stay only until every TV has an app that reads the library.
  - **Next episode** (`offerAt` in `series.ts` and `Series.kt`, `Episode.offerAt` in `DriveSeries.swift`): all players offer it at the
    episode's `nextAt` (seconds, `library.json`), else 5 seconds before the end, with a 10 second countdown cut short by the end. From there
    the episode is saved as watched. "Stay" at a `nextAt` is asked once more at the end. Films in a row still wait for the end.
  - **Search with AI** (`lib/driveAiSearch.ts`, `POST /api/drive/ai-search {q}` -> `{ids, words}`, allowed for a paired TV): a
    button beside the web Theatre's search box and under both TVs' keyboards. The LLM set in Settings picks from the numbered
    titles, years and keywords (400 at a time), names titles from memory beside that, and then **checks its own picks**, since small
    models invent roles: an actor, a director, a plot. About 2,500 tokens a search for 36 titles. The hub keeps the typed words,
    and the right name if it was misspelled, on those titles in `library.json` as `found`, which the ordinary search
    (`findCards`, `DriveLibrary.find`) also looks through and **nothing shows**. Pressing it again asks again and replaces what was
    kept for those words; an empty or broken answer changes nothing. **Keep every `found` when editing `library.json` by hand**, and
    start from the hub's current file, since the hub writes to it too.
  - **About** (`lib/driveAbout.ts`, `GET /api/drive/about?path=<video>` -> `{about: {title, year, directors, description, cast, trivia} | null}`):
    a button in every player (web, both TVs, both phones). The hub merges an episode with its show and hides cast whose `from` is
    a later episode, so clients only draw it. One small file per title, read when About opens, so `library.json` stays small; photos
    go through `/api/drive/thumb`. The Vega types and texts (`experiences/vega-app/src/drive/about.ts`) are shared with the web.
    The TVs' row says "Subtitles" and "Next" so that seven buttons fit.
    Story, Cast and Trivia fold: one open at a time, the first there is (`aboutParts`) when About opens, the same on every client.
  - **Likes and suggestions** (`lib/driveTaste.ts`, `/api/drive/taste`, `data/driveTaste/<username>.json`): GET gives
    `{ratings, suggested, wanted, rows, best, due}` (`rows`: `groupsFor` picks up to 15 of the library's narrow groups for this person, a
    like or dislike weighing 3, watching now 2, watched 1, a title those suggest 0.5, over the root of the group's size; below
    zero is left out. `best`: ids that go first in every genre row, best match first. Titles match by shared genres (1) and keywords (3), each times
    how rare it is on the drive (`matches`), counting likes, dislikes and viewing. Clients hide the other narrow groups, and keep the rows as they are until the Drive is opened again), PUT `{id, rating: 1|-1|0}` (allowed for a paired TV, unlike other Drive
    writes; home network only). An id is a file path, a series folder or `wanted:Title (Year)`. `suggested` (on the drive)
    is worked out here from shared genres and keywords, without AI. At most two come from one film series
    (`seriesOf`: by title, or a keyword that names the first film). `wanted` (not on the drive) is one short titles-only
    question to the configured LLM (`feature: "drive"` in AI usage), asked only by `GET ?wait=1` when
    `due`: at least 3 ratings, changed since the last time, at most once a day.
  - **Asking before it starts** (`lib/confirmations.ts`, `data/confirmations.json`, `/api/drive/confirm`): questions a
    person has to agree to before a film or series plays, each with a title, a message in HTML and the words on both
    buttons. Which films a question is for (`when`: ratings, titles, genres, keywords, kinds) is in the file too, which is
    read every time: **a new question needs no code, no deploy and no restart**. The first one is the 18+ question. A yes
    is kept per person and per film or whole series; a no is not kept. The hub turns the HTML into blocks (`toBlocks`), so
    no app handles HTML: a new tag is added there and in all three `Gate`s. A broken file keeps the last good rules.
    The gate wraps the player itself, once per video, so up next and the episode list can't go round it, and it **fails
    closed** (only a 404, an older hub, plays without asking). Web `theatre/Gate.tsx`, Vega `drive/Gate.tsx`, Android
    `ui/theatre/FilmGate.kt`. It is a question, not a lock: the plain Drive screens and `/api/drive/file` don't ask.
  - **Places** (`lib/drivePlaces.ts`, `/api/drive/places`, `data/drivePlaces/<username>.json`): one Continue watching per
    person on both TVs and the web. PUT `{films, series}` sends what a device has and answers with that person's latest
    from every device: the place saved last wins (its `at` time; a time ahead of the hub's clock counts as now). Allowed for a
    paired TV; home network only. Films are `pos:dur:at` by path, series `pos:dur:at:episode path` by folder, in ms.
    Each device also keeps its own copy, for when the hub doesn't answer. It exchanges places when a rows page or series
    opens, before a film asks to resume, on coming back to the app or tab, and at most every 30 s while playing. A place under 30 s is
    kept as 0, never removed, so the other devices hear it was started over. Client side: `placeSync.ts` (Vega app and
    web), `data/DrivePlaces.kt` (Android) and `State/DrivePlaces.swift` (iOS): change them together.
  - **Remove from Continue watching** (a card's hold menu, every app and the web; only on what is in that row): `forget`
    in `library.ts`, `DriveLibrary.kt` and `DriveLibrary.swift` saves a place with **length 0**, `0:0:<now>`, for the film,
    or for the series (its last episode's path at the end) and every episode of it with a place. Length 0 = never played: no
    row, no resume, no Watched ticks. Never delete a place, or another device brings it back. Likes (`driveTaste`) stay.
  - **Watched titles** (`seenAt` in `library.ts`, `DriveLibrary.kt` and `DriveLibrary.swift`: change them together): a film or series this
    person has seen to the end (the last 5 %; a series: its last episode, or every episode) is in **no row but Watch it again** (in the
    middle of each rows page, last seen first), Continue watching while it is watched again, and Search. The hub keeps a finished film's
    place a second time under `seen:<path>` in `films` (`mergePlaces`), so starting it again doesn't make it look new. Nothing takes that back.
  - **Log actions:** `DRIVE_UPLOAD`, `DRIVE_FOLDER`, `DRIVE_RENAME`, `DRIVE_MOVE`,
    `DRIVE_DELETE`, `DRIVE_SHARE`, `DRIVE_UNSHARE`.
  - **UI:** Sleek "Drive" tile + screen (`DriveBrowser`), Nebula dock panel. Off the
    LAN both show "Only available on the home Wi-Fi" (`LanOnly.tsx`) with an "Open
    on home Wi-Fi" link to `<lanUrl>/?drive=<scope>:<path>`; the page route turns it into the
    folder's own address, which is kept through sign-in. The native apps
    (Android phone and TV, iOS, macOS) have their own Drive surfaces, below.
  - **iOS app:** `experiences/ios-app/Chandrabindu/UI/Drive/` (screen, viewer,
    upload tray) on `Hub/DriveClient.swift`, talking only to the probed LAN
    address (`HomeStore.lanBase`). Tile shown when `/api/drive/status` says
    enabled. Video/audio stream through `AVURLAsset` with the Bearer header; PDFs,
    images and text are fetched to a temp file (PDFKit / QuickLook) and deleted on
    close. Uploads: PhotosPicker (originals, as files) + Files, two at a time,
    tray in `HomeStore.driveUploads` so they outlive the screen.
- **Theatre** (`components/theatre/`, the "Theatre" tile in Sleek and the dock in Nebula, `TheatreOverlay.tsx`): the TV
  apps' Drive in the browser, full screen and always dark, for watching only. **Films and series only** (Joy, 2026-12-26: no
  videos of one's own, photos, music or text files, not in its search either); those are in the Drive, behind "All files".
  The TVs too, though they have no "All files": other files open on the web and the phones.
  Same pages, rows and player as the TVs (section 11c, "TV Drive"), so **a change to the TVs' Drive goes here too**.
  - **The rules are the Vega app's own code**, imported as `@tv/*` (`tsconfig.json` -> `experiences/vega-app/src`):
    `drive/library.ts` (rows, search), `series.ts`, `resume.ts`, `scan.ts`, `subtitles.ts` and the MKV reader
    `drive/mkv/`. Only files with no React Native in them can be imported. Change a rule there, never copy it here.
  - **Player** (`Player.tsx`, `panels.tsx`): an MKV goes through the reader into MediaSource (`ManagedMediaSource` on
    iPhones), so it can jump and change sound track; anything else, or an MKV the reader refuses, is given to the browser
    as it is. AC3 / DTS sound plays only in browsers that have it.
  - **Hold the picture** (web, Android phone, iOS; not the TVs): the right half plays at 2x, the left half goes back at
    2x, until let go; then the chosen speed, and paused if it was. No player here plays backwards, so going back is a jump
    at a time, each worked out from the clock and made only once the last has landed.
  - Works with a mouse, touch (hold a card for its menu) or the arrow keys (`keys.ts` `nearest`). Sizes are in `--u`, one
    of the TV's 960 x 540 units; under 720 px the menu goes to the bottom.
  - Places are shared with the TVs (see Places above); the browser's copy is `localStorage` `theatre-film:` / `theatre-series:` + username.
- **TV remote** (`lib/tvs.ts`, `GET /api/tvs`, `POST /api/tvs/[id]/key {key}`, `components/tv/`; Android `SleekTvs.kt`,
  iOS `TvViews.swift`): every TV signed in with a code (`linkedDevices.json`, clients `android-tv` and `vega-tv`) shows in
  the room picked in its own Theatre settings and in the home section "TVs", and opens a remote. The hub sends the key over
  the TV's developer connection with `adb` (`input keyevent` on Android TV, `inputd-cli button_press KEY_X` on Vega, which
  exits 0 even for a bad key, so its reply is read; OK is `KEY_ENTER`, as Vega accepts `KEY_SELECT` and ignores it), so it works whatever app is on screen.
  - A TV's id is its LAN address, always looked up in that list (never an address from the request); only the fixed `KEYS`
    are sent. The room is matched by name. The same TV counts once however many people use it.
  - Any signed-in user; a TV in a locked room is hidden until unlocked; the app lock stops it (423). Only power is logged.
  - Hub setup: Android platform-tools in `~/platform-tools` (or `ADB_PATH`), ADB debugging on in each TV's developer
    options, and "Allow" chosen once on the TV for the hub's key (`~/.android/adbkey`, a secret). The key stays valid
    until the TV forgets it; without it the remote says to choose Allow.
  - **A TV is checked before its remote shows** (`lib/tvSets.ts`, `GET/PUT /api/tvs/[id]/set`, admin; `TvSetPicker`). A stick
    can't pass volume, mute and power on to its set (on Vega, HDMI messages need `com.amazon.hdmi.privilege.cecrawmessage`, for
    Amazon-signed apps only), so the hub sends those to the set itself. An admin picks the set from what the hub finds on the
    network (SSDP), each already checked; it is searched and checked again on saving, never taken from the request. "It is a TV
    by itself" (Android only) leaves those keys to the device. `/api/tvs` gives each TV `set: {state: unchecked|ok|unsupported,
    name, note}`; the apps show the remote only on `ok`, else the note.
  - **Samsung only so far** (Tizen sets with token sign-in): WebSocket on 8002, the TV asks "Allow" once and its token (a
    secret) is saved in `data/tvSets.json`. Power wakes a sleeping set with a wake-on-LAN packet. Another brand needs its test
    in `check` and its own key press in `pressSet`. The choice goes by address, so a stick or set that moves is picked again.
  - The arrows are quarters of one ring round OK. Their boxes overlap, so each is clipped to its triangle, and on Android
    the arrow icon, not the quarter, is what TalkBack sees.
- **Nearby Share** (`lib/shareNames.ts`, `shareSdp.ts`, `sharePresence.ts`,
  `shareRelay.ts`, `shareApi.ts`, `/api/share/*`): send files straight between two
  devices in the house over WebRTC data channels, like AirDrop across every app and
  browser. The hub only introduces the peers (signalling) and, as a slow fallback,
  relays 1 MiB pieces held in memory. **Home network only** (every route calls
  `homeOnly(req)` first, 403 `lanOnly`), no session needed (a session names the
  peer), and it **never depends on the Drive** (no `DRIVE_ROOT`, no `/api/drive/status`).
  Nothing is written to disk and file names are never logged. All state lives in
  one `globalThis.__share` singleton in the Next process.
  - **Routes:** `POST hello {role:"send"|"receive", name?, device?}` ->
    `{peerId, peerToken, name, guest}` (429 `busy` over 64 live peers or 8 from one
    IP); `GET events?peerId&peerToken` (SSE, `: ka` every 20 s, a second stream
    closes the first); `POST signal {peerId, peerToken, to, type, data?}`;
    `POST bye`; `PUT`/`GET relay`. 401 `badPeer` on a wrong peer or token
    (`timingSafeEqual`).
  - **SSE events:** `peers` (every receiver but you, sorted by name, on connect and
    whenever the receiver set changes), `signal {from, type, data}`, `gone {peerId}`.
  - **Signals:** `request` (sender -> receiver only, else 403 `notReceiver`; 409
    `busy` if the receiver, or the sender, is already paired; the hub fills `data`
    with the sender's `{name, device, guest}` so a guest can't pose as someone),
    `accept` / `decline` (receiver -> a sender with a pending request, else 403
    `notPaired`; accepting pairs them and sends every other pending sender
    `decline {reason:"busy"}`), `offer`/`answer`/`ice`/`relay`/`ctl` (paired only),
    `bye` (paired or pending). Data over 65536 bytes or an unknown type -> 400
    `badSignal`; unknown `to` -> 404 `gone`.
  - **Lifetime:** a peer is removed 30 s after its stream closes (a reconnect inside
    30 s keeps it), 30 s after hello if no stream opened, or on `bye`; removal sends
    `gone` to everyone, clears its pairing and requests and drops its relay pieces.
    An unanswered request times out at 60 s (sender gets `decline {reason:"timeout"}`,
    receiver a `bye`). A 5 s sweep does both.
  - **LAN candidate injection:** browsers hide their address behind `.local`
    candidates that native WebRTC can't resolve, so when relaying `offer`/`answer`/
    `ice` the hub adds a copy of each `.local` candidate carrying the sender's
    `X-Real-IP` (home IPv4 only; none in dev). For `ice` the copy is a second signal.
  - **Relay:** only after the pair exchanged a `relay` signal. `PUT` pieces of 1 to
    1048576 bytes in seq order (409 `seq`, 413 `tooBig`), at most 8 queued per file
    (waits 25 s, then 429 `full`), 256 MiB on the whole hub (503 `busy`). Seq, queue
    and total are checked before the body is read, a waiting PUT's length counts
    toward the 256 MiB, one PUT per file at a time (a second gets 429 `full`), and a
    body without Content-Length reserves 1 MiB and is cut off past it. `GET` waits
    25 s (then 204), frees every piece below the asked seq, 410 `gone` after a
    `ctl cancel`/`close`/`received`, `bye` or removal. `peerToken` rides in the
    `events`/`relay` query strings, so it shows in proxy access logs (short-lived).
  - **Guest names:** `cleanGuestName` (NFKC, 1 to 24 letters, marks, digits, spaces,
    `.`, `'`, `-`, a trailing "(guest)" dropped) shown as `<name> (guest)`;
    `foldName` (look-alike Cyrillic/Greek letters, accents, case and punctuation
    ignored) makes a name matching any account 409 `nameTaken`.
  - **Web:** `components/share/`: `shareProtocol.ts` (pure framing, file names, speed;
    unit tested), `shareClient.ts` (a no-React `ShareClient`: hub calls, SSE, one
    `RTCPeerConnection`, `ctl` + `f:<id>` channels with `bufferedAmount` back-pressure,
    10 s switch to the relay), `useNearbyShare.ts` (creates the client inside the
    effect so the dev double mount is safe; `leave()` on unmount, a `pagehide`
    beacon to `/api/share/bye`) and `NearbyShare.tsx`, used by a Sleek home tile
    (`share` screen), a Nebula dock panel and the guest page `app/share/page.tsx`
    (no sign-in redirect; a session, if present, is the account). Guests type a name
    (`GuestName.tsx`, `localStorage["share-guest-name"]`); `nameTaken`/`badName`
    from hello send them back to it. Off the home Wi-Fi it renders `LanOnly` with
    its optional `href` (`<lanUrl>/share`). Browser receivers keep each file in
    memory and save with an `<a download>`; over 2 GiB they ask first.
  - **Android app:** phone only (home tile "Nearby Share", never on the TV),
    `stream-webrtc-android`. `data/ShareProtocol.kt` (pure, tested), `ShareApi.kt`
    (always the probed `repo.lanBase`), `ShareSession.kt` (`repo.share`: one serial
    thread for bookkeeping, received bytes written straight to `cacheDir/share/<id>.part`,
    then copied to Downloads via MediaStore, app Downloads folder on Android 8/9),
    `ShareService.kt` (dataSync foreground service while connected),
    `ui/sleek/SleekShare.kt`. Leaving the screen leaves Nearby Share unless files are going.
  - **iOS app:** `stasel/WebRTC` 159.0.0 (the app's first third-party package, a
    Swift package pinned in `Package.resolved`), `Hub/ShareClient.swift` +
    `State/ShareProtocol.swift` + `State/ShareSession.swift` (`RtcTransport`,
    `RelayTransport`) + `UI/Share/ShareScreen.swift`; talks only to `lanBase`;
    writes to `tmp/share/<id>.part`, a finished file moves to `Documents/Received`
    (visible in Files, `UIFileSharingEnabled`; leaving the screen never deletes it),
    then Save to Files (move elsewhere) or Save to Photos (add-only); a background task, and when it runs out unfinished files fail with
    "iPhone stopped the transfer in the background" and the partner gets `close`.
  - **macOS app:** opens `<lanUrl>/share` in its web window (a Nearby Share row next to Drive; blob downloads save to Downloads).
- **Auto-restore protected controls** (superadmin toggle, default OFF):
  `config.json#autoRestoreProtected` (getter/setter in `lib/config.ts`, toggle
  API `/api/protected/auto-restore` GET/PUT admin-only, UI switch in Settings →
  "Protected controls"). When ON, the **gateway** (`device-gateway/src/protect.js`,
  `ProtectedGuard`) turns a protected control back on the instant it goes off —
  from any source — and logs `PROTECT_RESTORE` to the app's `logs/` (so Insights
  sees it). It watches `config.json` (live toggle, no restart), only acts on
  false→ transitions (restore→true echo can't loop), and has a per-control
  cooldown (2s) + circuit breaker (5 attempts/60s → `PROTECT_GIVEUP`) so it never
  fights a stuck/held-off device forever. **Requires the gateway running**; with
  no gateway the popup is the only signal.
- **Heartbeat** (`/api/heartbeat`, `lib/local.ts#heartbeat`): meant for a cron
  (~every 15 min) to read every device, warming IP/version caches so a human
  opening the dashboard afterwards gets fast reads. Optional `HEARTBEAT_SECRET`
  (header `x-heartbeat-secret` or `?key=`); open if unset. Always returns HTTP
  200 with `{ok,status: ok|degraded|down, reachable,total,durationMs,timestamp,devices}`.
- **Voice mode** (Sleek only, `SleekVoice.tsx`, `lib/voice.ts`, `/api/voice/*`):
  **hands-free speech-to-speech via OpenAI `gpt-realtime` over WebRTC** (NOT
  OpenRouter — Realtime is OpenAI-only). Tap Connect → mic → the browser mints a
  ~120s ephemeral token (`POST /api/voice/session`, which server-side builds the
  session: persona + a compact device/routine **catalog** + the hard "never
  actuate protected controls" rule + tool schemas), does a WebRTC SDP exchange
  with `POST https://api.openai.com/v1/realtime/calls`, and talks over the
  `oai-events` data channel. The model calls tools it maps itself from the
  catalog: `set_controls` → `POST /api/voice/execute`, `get_status` →
  `POST /api/voice/status`, `run_routine` → `POST /api/routines/[id]/run`,
  `remember` → `POST /api/voice/memory` (shared assistant memory — see above).
  The session instructions also include the house name + device count + the
  user's core+personal memory, so voice knows everything the chat agent does.
  Config in Settings → **Voice (Realtime)** (`config.json#openaiRealtime`:
  key/model/voice/enabled; getters in `lib/config.ts`; admin API
  `GET/PUT /api/voice/config`). Default model `gpt-realtime`, voice `marin`.
  - ⚠️ **Protection is enforced server-side, not by the model.**
    `/api/voice/execute` re-validates every action against the catalog and
    **always skips protected controls (for every role)** + locked rooms — the
    model's instruction to avoid protected controls is only the soft first layer.
  - The raw OpenAI key never leaves the server; the browser holds only the
    ephemeral token. Old OpenRouter `/api/voice/transcribe` + `/speak` were
    removed. Live audio can't be tested headlessly (no mic in the Browser pane);
    the WebRTC + tool loop was verified end-to-end by driving the data channel
    with a text message.

---

**Browser tab title:** "Chandrabindu | <page, room, folder or film>", just "Chandrabindu" at home. Client pages call
`usePageTitle` (`components/pageTitle.ts`); pages with a `page.tsx` of their own export `metadata.title`. A new page needs one.

---

## 9. Themes — Classic, Sleek and Nebula

Three UIs, per-device selectable in Settings (Appearance, `ThemeSelect.tsx`).
Persisted in `localStorage["ui-theme"]` per browser, **not** server-side.

- **`components/uiTheme.ts` `readUiTheme()` defaults to `"sleek"`** — Classic
  or Nebula only if explicitly chosen. `app/layout.tsx` inline script stamps
  `document.documentElement.dataset.ui` (and forces `.dark` for Nebula).
  `HomeRoot.tsx` branches: `sleek` → `SleekApp`, `classic` → `Dashboard`,
  `nebula` → `NebulaApp`, loaded with `next/dynamic` so its chunk is only
  fetched on devices that picked it.
- **Classic** (`Dashboard.tsx`, `RoomCard.tsx`, `ControlTile.tsx`, …): the
  original tabbed dashboard.
- **Sleek** (`components/sleek/`): guided, POS-style, big-button, touch-first,
  framer-motion animated. Home = section tiles (Favourites, Rooms, Routines,
  Automations, Insights, **Voice**). `SleekApp.tsx` shows the screen the address
  names (see Addresses below). `useHomeData.ts` is the shared live-data
  hook (rooms, `statusByDevice`, SSE, `sendCommand`, favourites, `protectedOff`).
  - **Phase A (touch) is done.** Phase B (TV remote / d-pad focus nav) and
    Phase C (smartwatch subset) are **deferred** — do not start without explicit
    user confirmation.
- **Start screen** (`components/StartScreen.tsx`, address `/`, every theme): Home Control (`/home`, the theme's own home) or
  Drive (`/theatre`), like the TV apps' first screen. The logo on each theme's home goes back to it. Theatre's "All files"
  opens the full Drive (`/drive`), and Back there returns to Theatre (`back` in `pages.ts`). Classic has no Drive or Theatre,
  so `HomeRoot` shows those two in Sleek.
- **Addresses** (`components/pages.ts`, `app/[[...path]]/page.tsx`): every page has its own URL in all three themes, so a
  refresh stays put and the browser's Back works: `/rooms/<id>`, `/usage`, `/drive/<mine|others|theatre>/<folders>?v=<key of the open file>`,
  `/nearby-share` (`/share` is the public page), `/goodnight`, `/theatre/<page>`, `/theatre/show|play?v=<key>` (`fileKey(path)`: a file's name
  is never in the address; find the file by comparing keys). The
  address is the state: never keep a second copy of "which page". Move with `go` (new step), `swap` (same step: next
  episode, next photo), `up` (one level up) and `leave` (close what was opened); they use `history` directly, which Next
  keeps `usePathname()` in step with, without asking the server. A new page needs an entry in `SECTIONS` or `THEATRE`, or
  it is a 404. Signing in returns to the page asked for (`/login?next=`, checked by `safeNext`).
- **Time format** (Settings > Time format; `profiles/<user>.json#timeFormat`, set through `PUT /api/profile`, sent with
  `/api/rooms`): 12-hour (default) or 24-hour, per person, for the website (`components/clock.ts`: use its functions for
  every time shown) and both TV apps (Vega `src/home/timeFormat.ts`, Android `data/HourClock.kt`). The phone and Mac apps
  follow the device on purpose.
- **Sleek Edit Mode** (`components/sleek/editMode.ts`, `SleekModeToggle.tsx`):
  an **admin-only** Run/Edit mode on **every** Sleek screen: a small floating
  icon bottom-left under the Master button (`SleekModeFab`, rendered in `SleekApp`
  outside the screen switch; Master gets `raised` for admins to make room; amber
  pencil while editing) that opens the `SleekModeToggle` segmented control to its
  right on tap. Remembered per
  device (`localStorage["sleek-edit-mode"]`, read after mount). Run Mode is the
  lightweight control-only surface; Edit Mode reveals the management features
  Sleek otherwise hides. `SleekApp` holds `editMode` and threads it (with
  `isAdmin`) to children; every affordance gates on `isAdmin && editMode`. The
  APIs are already `guard({admin:true})`, so this is purely a UI gate. Features:
  - **Naming/move/protect** — room rename bar + per-device `SleekDeviceEditSheet`
    (rename, move room, relabel controls, toggle protected) in `SleekRoomDetail`.
  - **Room lock admin** — `SleekRoomLockSheet` (lock / set-password / remove).
  - **Routines authoring** — `SleekRoutines` New/Edit/Delete + `SleekRoutineBuilder`.
  - **Automations authoring** — `SleekAutomations` New/Edit/Delete + `SleekAutomationBuilder`
    (IF match all/any → THEN); keeps the existing view + enable/disable.
  - **Shortcuts authoring** - `SleekShortcuts` New/Edit/Duplicate/Export/Delete +
    the same builder with `mode="shortcut"` (Device / All-any group / Time window
    conditions, "Accessible via API" toggle); the card shows the copyable run URL
    (copy falls back to `execCommand` because `navigator.clipboard` needs HTTPS).
  - **Cloud Sync** button in the home header (`POST /api/sync`).
  - **`SleekActionPicker`** is the shared big-button device→control→value picker
    reused by both builders (and the switch-group member picker mirrors it). It
    **excludes protected and super-protected controls** (`f.protected ||
    f.superProtected`), so routines / automations / groups can never act on them
    (defense on top of the engine-side skips). Pass `initial` (+ a remount `key`)
    to open it seeded for editing a row in place.
  - **Duplicate / edit-in-place** (all three builders): each routine / automation
    / switch-group card has a **Duplicate** button (opens the builder pre-filled,
    saved as a NEW record via a `duplicate` flag, name "Copy of …"; create-vs-edit
    keys off `!!initial && !duplicate`, not `initial` truthiness). Inside a builder,
    every condition / action / member row has an **Edit** pencil that pulls it back
    into its composer (button becomes "Update") and **replaces it in place**
    (position preserved); switching the composer kind cancels the in-place edit.
  - ⚠️ **The two builders are MODAL overlays, not nav-stack screens.** A nav-stack
    builder deadlocked `AnimatePresence mode="wait"` (exit never completed). The
    modal pattern (like the sheets) avoids the screen transition entirely — keep
    new full-screen editors as modals.
- **Bluetooth devices:** `lib/store.ts` sets `UiDevice.bluetooth` when the cloud
  name matches `/\b(ble|bluetooth)\b/i`. Both themes show "This is a BT device,
  cannot control from here" instead of controls (can't reach BLE over the LAN).
- **Nebula** (`components/nebula/`): the animated showcase theme, always dark,
  with its **own structure (an orbital deck), not Sleek's nav stack**:
  - **Home = `OrbitScene`:** the `EnergyCore` is the sun and rooms are planets
    (`Planet`, warm when on, rose when locked) on two counter-rotating elliptical
    orbits with depth (planets pass behind the core). Drag/scroll spins it with
    inertia, hover holds it, tap flies in. Phones (<768px) get a planet carousel.
  - **Room = `RoomFocus`:** the planet docks as a readout (hold-to-power-down,
    Edit Mode rename/lock), each device is a constellation of `ControlOrb`s on
    a thread (`.nb-thread`). Orbs: tap toggles; fan levels/modes open a radial
    dial; dimmers a 270° ring dial; long-press/right-click = favourite/edit menu;
    same protected / super-protected / child-lock / offline rules as the tiles.
  - **Everything else = `Dock` → `NebulaPanel`** (holographic window, not a
    page): native Favourites, Routines, Automations (WHEN/IF/THEN chips via
    `panels/describe.ts`), Shortcuts, Switch Groups (all-on/off), Usage. Admins
    in Edit Mode get a **Live / Manage** tab on Routines, Automations, Shortcuts
    and Switch Groups; Manage hosts the shared Sleek editors (no duplicated
    rule-authoring logic). Insights, Voice and screensaver settings are the
    shared components inside panels. Goodnight opens the shared overlay.
  - **`CommandBar` (Cmd/Ctrl+K):** every word must match; jump to a room, run a
    routine/shortcut, open a system, master all-on/off (via `requestMaster`, the
    confirm stays in `NebulaMasterControl`), or flip a switch ("kitchen light
    off"). On phones it also holds sound / settings / sign-out (HUD is slimmer).
  - **Shell (`NebulaApp`):** view `{room, panel}` comes from the address (a
    panel keeps the room it was opened over); fly-in/out scale from the tapped planet;
    Escape closes popover → panel (not in Manage) → room. `Hud` has Run/Edit.
  - **Effects:** `NebulaBackground` (WebGL fbm nebula + stars; reacts to
    `energy` = share on, the pointer, `fx.ts` pulses and warps; half resolution,
    adaptive, paused when hidden, still frame under reduced motion), `NebulaBoot`
    (once per tab session, z-[85]), `CursorAura`, `ScrambleText`, WebAudio UI
    sound (`localStorage["nebula-sound"]`) and haptics.
  - **Gotchas:** popovers, confirms and Sleek sheets opened from Nebula are
    **portalled to `document.body`** (Framer transforms/filters on ancestors
    would trap `fixed` children); the panel keeps its blur on a background layer
    and no resting transform for the same reason. Don't put Tailwind translate
    classes on a `motion.*` element that Framer also transforms (Framer's inline
    transform wins); centre it with a wrapper or Framer `x`/`y`.
  - Shared with Sleek: `sleek/nav.ts` (`houseStats`, `isCountable`, `greeting`),
    `sleek/masterApi.ts`, `SleekRoomList` (`roomIcon`, `roomOnCount`), `labels.ts`.
    New Sleek features need a Nebula surface too (a dock panel or the room view).
- **Backgrounds** (`app/globals.css`, `body::before`): theme-specific,
  `html[data-ui="classic"]` → `/background/classic.jpg`, `sleek` →
  `/background/sleek.jpg`, both falling back to `/background.jpg` (a missing
  image 404s → transparent layer → lower layer shows). ⚠️ `public/background/sleek.jpg`
  is currently MISSING (it was accidentally overwritten and lost; falls back to
  `background.jpg` until re-added).

---

## 10. Telegram bot (`telegram-bot/`)

Standalone grammY bot (tsx/ESM), controls the house via the app's REST API +
Bearer token. Guided menus: rooms → switchboards → switches, plus natural
language routed through the app's existing OpenRouter LLM. Auth via the **generic
pairing-code** flow (§6) — designed to be reusable for TV/POS clients, not
Telegram-specific. Config via env (`TELEGRAM_BOT_TOKEN`, app base URL, shared
secret). See `telegram-bot/README.md`.

---

## 11. Mobile app (`mobile-app/`)

Thin Expo Android WebView wrapper. On launch it GETs `/api/metadata`, checks
`name === "Chandrabindu Smart Home"`, then loads the hub in a WebView (else a
"can't find your home server" error). Config in `mobile-app/config.ts`
(`BASE_URL`, `EXPECTED_NAME`). `EXPECTED_NAME` must match `app/api/metadata/route.ts`.

## 11b. macOS menu bar app (`experiences/macos-app/`)

Native Swift package (SwiftUI views in an AppKit `NSStatusItem` + `NSPopover`,
macOS 14+), built into `build/Chandrabindu.app` by `scripts/build-app.sh`
(`--install` copies to `/Applications`, where the macOS app launcher lists it). Designed for minimal time and clicks:
the status item shows the number of switches on, **⌃⌥H** (Carbon hotkey, no
Accessibility permission) opens the panel with search focused (Return toggles
the highlighted control or runs a routine), favourites and routines are one
click, rooms expand inline with a one-click room-off, master all-off/on needs a
confirm click. A **Drive** row (shown when `/api/drive/status` says enabled) opens `<lanUrl>/?drive=mine:` in that same window: `lanUrl` and `hubId` come from `/api/metadata`, the LAN address is probed with no token and a 2 s timeout and used only if the hubId matches (cleared on every re-probe, sign-out and hub change), the token cookie is set for the LAN host, and off the home Wi-Fi the row says "Only available on the home Wi-Fi". A **Nearby Share** row (always shown when signed in, same LAN probe via `AppState.refreshLan()`, which Drive also reads as `lanBase`) opens `<lanUrl>/share` in the same window; it is the web page, so files are held in memory until the transfer is done, the 2 GB warning applies and closing the window stops a transfer (received files save to Downloads: `DownloadPolicy` turns `download` links, blob links included, into downloads). Anything heavier opens the full web app in a `WKWebView` window,
signed in by handing the panel's token over as the `shc_session` cookie.

- Auth: `POST /api/auth/login` returns `token` for native clients; it is sent as
  `Authorization: Bearer` and kept in the login Keychain. Cookies stay enabled
  because room unlocks live in the `shc_unlocks` cookie.
- Live state: consumes `/api/events` (SSE); on 204 (no gateway) it polls
  `/api/devices/[id]/status` only while the panel is open (20s), 4 at a time.
- Reachability: `GET /api/metadata` must answer with the expected `name`,
  else a friendly "Can't reach your home" (or "That isn't your home hub") screen;
  re-checks on network change (`NWPathMonitor`), wake, and every 20s.
- Mirrors web rules client-side (`AppState.block`): app lock, setup gate,
  protected = admin-only + confirm, super-protected = "Always on", child lock as
  a per-panel pill (admin), locked rooms ask for the password. The hub still
  enforces all of it.
- `Info.plist` allows plain HTTP to the LAN (ATS) and declares
  `NSLocalNetworkUsageDescription` (macOS asks before LAN access).
- Verify UI without screen-recording permission via `--snapshot out.png`
  (renders the panel offscreen; see the README for flags).

## 11c. Android app (`experiences/android-app/`)

Native Kotlin + Jetpack Compose (Material 3) app, minSdk 26 / target 36, built
into a signed release APK by `scripts/build-apk.sh` (-> `build/Chandrabindu.apk`).
The release keystore is generated on first build into the gitignored `keystore/`
(random password in `keystore/keystore.properties`): **back it up**, or updates
need an uninstall. Same API contract and rules as the Mac app (Bearer token from
`/api/auth/login`, `/api/events` SSE with polling fallback, `/api/metadata`
reachability, client-side blocks for app lock / setup gate / protected /
super-protected / child lock / locked rooms). Surfaces that work without opening
the app:
- **Device Controls** (`controls/HomeControlsService.kt`, Android 11+): structure =
  house, zone = room; protected, super-protected, `child_lock`, locked rooms and
  Bluetooth are left out; fan levels as a stepped range.
- **Quick Settings tiles** (`tiles/Tiles.kt`): "All off" (confirm dialog) + three
  tiles bound to favourites.
- **Glance widget** (`widget/HomeWidget.kt`): "N on" + one-tap favourites, "Away"
  when unreachable (refreshes on network change, the 30-min system update, or tap).
- **In-app screens are a native Compose copy of the web's Sleek mobile view**
  (`ui/sleek/`): light/dark with the web's colours (dark = monochrome), a
  remembered sun/moon toggle, the hub's `/background/sleek.jpg` (fallback
  `/background.jpg`) + `/logo.png` as backdrop/logo, the same nav stack, home
  section grid, room switcher, SleekControlTile-style tiles, Master on/off FAB,
  protected popup, app-lock overlay and setup gate. Icons come from `Lucide.kt`,
  generated from the repo's lucide-react glyphs. Native Favourites, Rooms, room
  detail, Routines, Automations, Shortcuts, Switch Groups, Usage, Insights and
  the AI assistant chat, plus Nearby Share (phone only: WebRTC straight to the other
  device, relay through the hub as a fallback, received files saved to Downloads,
  a foreground service while connected; see §8); Screensaver, Voice and admin
  Edit Mode authoring are intentionally not in the Android app (web only). The gear opens the app's own
  settings (hub address, theme, tile bindings, account). Keep it visually in
  step with `components/sleek/` when the web UI changes.
- **Phone: Home Control or Drive** (`ui/PhoneApp.kt`, `data/Phone.kt`): each launch asks, as on the TV; tiles, the widget,
  shortcuts and notifications go straight to Home Control. Drive is Theatre as on the web's narrow screen
  (`ui/theatre/`: films and series only, plus "All files", the Drive screen). `ui/theatre/` also holds what the TV shares: loading
  the library (`Theatre.kt`), cards, the player's engine (`Film.kt`) and the question before a film (`FilmGate.kt`).
- **Settings** shows groups first and one group's panels at a time (`data/SettingsGroups.kt`, tested so that no panel is
  left out); linking a device is at the top.
- **Several people on one TV** (both TV apps alike; Android `ui/tv/TvPeople.kt`, Vega `src/session/WhoScreen.tsx`,
  `ProfileScreen.tsx`, `me.tsx`): "Who's watching?" each time the app opens and after 30 minutes away. Each person signs in once
  with their own code and stays signed in; signing out touches only the one watching. After every sign-in the TV asks for a
  name, then an avatar (`/api/profile`, pictures in `public/avatars`, made with `scripts/make-avatar.py`, sources in its
  `CREDITS.md`); both change later in Settings. The TV shows that name, never the username. **No password sign-in on a TV.**
- **Home-screen tile:** an Android Fire TV squeezes the icon of an app that isn't from the Appstore into a square, in the
  middle of a grey (#5a5a5a) 16:9 tile, and never reads its banner. So the TV's icon (`mipmap-television-xhdpi/ic_launcher.png`)
  is see-through: a white logo with the name under it, on that grey. Phones keep the square one, the splash uses `ic_splash`,
  other Android TVs show `tv_banner`. It keeps the old picture after an update: clear the Appstore's cache, uninstall with
  `-k`, wait, install. Vega's is `assets/image/tile.png` (16:9) in `manifest.toml`.
- **TV layout** (`ui/tv/`, Fire TV / Android TV, `data/Tv.kt`): after sign-in a launcher
  asks Home Control or Drive (`TvSides`; Drive only when `/api/drive/status` is enabled,
  asked every launch). Home Control = rail + content (`TvHomeControl`), Drive = full-screen
  `TvDrive`; its menu ends with Home Control, and Back from a side's top level returns to the launcher.
- **TV Drive** (both TV apps alike): always dark, for watching only. A menu at the left edge (Search, Home, Films, Series,
  only those with something in them; **no videos of one's own, photos, music or documents**) and one page beside it. Back: page -> Home -> menu ->
  launcher. Home = the focused title over its picture and one row of posters at a time: Continue watching, Recently
  added, You might like, Worth adding to the drive, Series, one row per genre or group (the narrow ones that suit this person first, then the widest last), More films. Films and Series are the same
  screen with their own rows (`pageRows`: Continue watching, Recently added, You might like, All films / All series, genres), all without what was watched, which is in Watch it again.
  The shade over the picture keeps the words readable on a white picture: check any change to it on one. **Never show folder names.**
  Holding Select (or Menu) on a film, series or episode opens Play / Like / Dislike. The pause screen has Like / Dislike under
  the description too (Up reaches them; pressing the chosen one again takes it back; an episode's goes to its series). Search looks through titles, episodes,
  genres, keywords, years and earlier AI searches (`found`) on the TV itself; "Search with AI" asks the hub (Drive section). **Films holds only what the library's `films` lists; any
  other video that is no episode shows nowhere** (not in Search either), so a new film shows once the library lists it. With no readable library, all of them stay in Films.
- **TV series** (`data/Series.kt`, `ui/tv/TvSeries.kt`, TV only): episodes on the drive
  group into one series card, from the library's `series` (missing files skipped) or else from S01E02 / s1e2 /
  1x02 names (2+ videos; a "Season N" folder counts toward its parent). The series screen has Resume / Play, Like / Dislike
  and the seasons on the left and one list of every episode on the right: a season scrolls the list,
  the list moves the season along. The player's up next runs across seasons.
  Progress (last episode + position, 95% = finished) is kept in the TV's `tv-series`
  SharedPreferences keyed by hub id + username + series folder, and films' places in `tv-films` keyed by
  hub id + username + path; both are shared through the hub (`data/DrivePlaces.kt`, see Places under Drive). The old `drive-resume` (by path only) moves to whoever opens Drive first.
- **TV player** (`ui/tv/TvPlayer.kt`, `TvPlayerParts.kt`, `TvPlayerPanels.kt`; rules in `data/DrivePlayback.kt`,
  `TvScan`, `TvLights.kt`): same screens, keys and timings as the Vega player (section 11e). Focus sits on one
  box over the film; a button row, panel or question takes it and `back()` gives it back one step at a time.
  A dead decoder is restarted up to three times a minute (`Trouble.mends`), and only once the film should be
  playing.
`data/HomeRepository.kt` holds all state; live updates are reference-counted
(app, controls panel, open tiles) and stop 15s after nothing is visible. Token +
cookie jar are encrypted with an Android Keystore AES-GCM wrapper
(`data/Storage.kt`). Cleartext HTTP to the LAN is allowed via
`res/xml/network_security_config.xml`.

---

## 11d. iOS app: start screen, Theatre and Settings (`experiences/ios-app/`)

The rest of the app is in its README.
- **Home Control or Drive** (`UI/Launch/StartView.swift`, `State/AppRouter.swift`): each launch asks, as on the TV. Drive is
  Theatre (`UI/Theatre/`, `State/TheatreStore.swift`; films and series only, plus "All files", the Drive screen).
- **Player** (`Player/`): MP4 through AVPlayer. It can't open MKV, so `Mkv*.swift` reads the file from the hub in slices and hands
  its frames to the system's decoders; nothing is converted. DTS, TrueHD, Opus and FLAC sound plays silently, with a note.
- **Settings** shows groups first, then one group's panels (`State/SettingsMap.swift`, tested so that no panel is left out);
  linking a device is at the top.
- `Model/DriveLibrary`, `DriveSeries`, `DriveTitles` and `DriveSubtitles` are copies of the Vega app's `src/drive/`: change both.

## 11e. Vega TV app (`experiences/vega-app/`)

For Fire TV sticks on Vega OS (Fire TV Stick 4K Select), which can't run the Android APK. React Native
for Vega: RN 0.83.0, React 19.2.0, `react-native-kepler` ~4.0.0, w3cmedia 2.3.4-rn-83, Vega's
AsyncStorage, TypeScript, jest; no other runtime dependency. Package `com.chandrabindu.tv`.
`scripts/build-vega.sh --test | --sim | --device <ip>`; the stick's package is
`build/armv7-release/chandrabindu_armv7.vpkg`. Installing, signing in, the remote's keys and
the Drive pages are in its README.

**The Vega app and the Android TV app get the same features and feel.** A change to one goes into the
other; most files here name the Kotlin file they were ported from.

- **Layout:** `src/api` (hub client, SSE, storage), `src/session` (address, pairing code, who is
  watching, name and avatar), `src/shell` (launcher), `src/home` (Home Control, overlays, screensaver), `src/drive`,
  `src/tv/keys.ts` (remote keys, idle time, the wake gate), `src/ui`.
- **Shared code:** `src/shared.ts` is the only door to the web app: `lib/onCount.ts`,
  `lib/scheduleRules.ts`, `components/sleek/labels.ts` and types from `lib/types.ts`. **A change there
  reaches the TV**, so run its tests too.
- **`manifest.toml`:** seven player services must all be listed (one missing = player error 3), plus
  `com.amazon.inputmethod.service`, or text fields never open the keyboard. `cleartext`
  `allowed-domains = ["*"]` because the hub's address can change and the list is fixed at build time;
  without it the player blocks plain HTTP without an error.
- **Access:** a TV paired with a code always has standard access, whoever made the code (the hub's rule).
  So the admin parts (protected switches, Unlock, the protected-off alert) never show on a TV signed in with one. The token is
  sent as `Authorization: Bearer`; the player gets it through `setSrcWithCustomHeaders`.
- **Live state:** `/api/events` is read from an `XMLHttpRequest` (`src/api/sse.ts`), because `fetch`
  buffers a stream on Vega. 60 s of silence reopens it. A 204 (no gateway) means polling every 20 s and
  asking for the stream again once a minute; when it is back the house is read again.
- **Whose address is it:** after a stream break or any time in the background, `/api/metadata` (no token) must
  answer with the same `hubId` before an API call or the stream sends the token again (`doubtHub` in
  `src/api/hub.ts`). No answer = an unreachable hub, still signed in. Another hub = that hub's own sign-in.
  Films, songs and pictures don't wait for this check. Vega stops an app's timers in the background and may
  run them all on return, before the app hears it is back, so never count on a timer firing while away.
- **Drive** talks only to `lanUrl`, and only after the hub there answers with the same `hubId`.
  Recently added mixes films and series (30, a series as new as its newest episode). Season 0
  is "Specials", sorted last, `Special N` in titles. Continue watching mixes films and series, last watched first.
- **Drive code** (`src/drive/`): `library.ts` (parsing, rows, search, what a card says; pure, tested), `useDrive.ts` (loading,
  likes), `DriveScreen` (shell), `SideMenu`, `Home` + `Rows`, `Grid`, `Search`, `CardMenu`, `SeriesScreen`, `art.ts` (pictures).
  Descriptions also show in the player's Episodes panel and on the pause screen.
- **Rows of cards (`src/drive/Rows.tsx`):** only the row in focus and the one on each side are drawn, the rest are empty boxes
  of the same height; each row remembers its last card. A stick has 1 GB for everything: with all 35 rows drawn Vega closed the
  app ("AppNotResponding"). Pass rows functions through the `latest` ref, or every redraw of the page redraws every card.
  Crash records: `vega device copy-logs -d <ip> -a SYSTEM_TOMBSTONE/acr --dir <folder>`.
- **Focus on Vega:** a focus group forgets a card that got the focus back by itself, so rows call `setDestinations` on every
  focus. Right from the side menu is sent back in code (`lastInPage`): nothing is at the same height as most names. Android does the same in `TvMenu`
  (`beside`), as its rows start behind the menu; a row then takes the focus back on its last card.
- **Player** (`src/drive/VideoPlayer.tsx`):
  - The video is drawn **behind** the app, so everything above it must be transparent while it plays.
  - An unsupported codec gives **no error event** (4K HEVC and AC3 stop at about 0.5 s). `playability.ts`
    warns from the file name and stops a film whose picture hasn't moved for 10 s.
  - The remote's Play/Pause key is handled by the system's media session. Don't toggle on it in JS too.
  - A jump can be refused silently by the plain player. The place guard notices, the bar shows a note and a
    place the film didn't reach is never saved.
  - **MKV is fed in pieces** (`src/drive/mkv/`). Amazon's MKV reader refuses every jump over HTTP, so `mkv.ts` reads
    the file with Range requests, `fmp4.ts` rewraps the frames as fragmented MP4 (never a piece of a single
    frame: the end of the film would hang) and `feed.ts` keeps about 30 s ahead in a `MediaSource`. A jump is
    reading on from another keyframe. Inside text subtitles and the choice of sound come from the same reader.
    What it can't read (AV1, no seek index) goes to the plain player, which plays without jumps.
  - Once a film has played, a stall or error asks the hub (`knock`) before saying why: never blame the format.
  - **Player look:** background #0B0B0F, accent #4C94FF, focus ring #38BDF8, safe area 48/27 on 960x540; the same numbers
    in Compose dp. Buttons always carry words.
  - **Lights** (`src/home/lights.ts`): this TV's room (`tv-room:<hubId>`, Android `TvRoomPref`), favourites elsewhere,
    routines. Never protected, super-protected, `child_lock`, Bluetooth or locked-room controls.
- **Hold rules** (`src/drive/scan.ts`): a held key repeats "down" about every 40 ms, so nothing may count
  downs to measure a hold. Only the first down and the up count, and a 50 ms timer measures in between. Up
  before 500 ms = a 10 s jump. Longer = scan: the film pauses and the marker runs at 2x, 3x (after 2 s) and
  4x (after 5 s), scaled to the film's length, stopping 3 s short of the end. Nothing jumps until Select;
  Back returns, a tap moves the marker 10 s.
- **Memory:** the TV closes an app in the background when memory is low. Use the hub's resized copies
  (`/api/drive/thumb`, `size=backdrop` for the large picture) with the original file only as a fallback, keep
  lists windowed, and never hold more than two pictures in the screensaver.
- **Screensaver** (`src/home/Screensaver.tsx`): idle time and photos come from `/api/screensaver`; on/off
  and, once picked in Settings, the TV's own idle and photo times are per TV (`src/home/saverTimes.ts`;
  Android TV: `ScreensaverPref`). A code-paired TV can't change the house's times. It holds the focus while up, and the wake gate swallows the whole key press that wakes it. The
  system keyboard's keys never reach the app, so **use `Field` for every text input**: its changes count as
  use. A screen that must not be covered calls `useKeepAwake`. A list whose rows can leave uses
  `useKeepFocus`, so waking lands on a real row.
- **Storage keys:** `server`, `servers`, `session:hub:<hubId>` (each hub has its own session),
  `theme`, `screensaver-on`, `screensaver-idle`, `screensaver-photo`, `drive-subs`, `drive-cue-size`, `tv-room:<hubId>`,
  `drive-resume:<hubId>|<user>|<path>`,
  `tv-series:<hubId>|<user>|<series id>` (the folder, or `folder|name` for loose episodes). Reinstalling
  clears them all; places come back from the hub.
- **Tests:** jest in `test/`. Try All off, unlocking, schedules and protected switches only against a sandbox
  hub, never the house. On the virtual device pass `-d`/`-s` to every `vega` command.

---

## 11f. Game Nights (`/games`, `/play`)

Games the household plays together, on the home Wi-Fi only, like the Drive (`homeOnly` first in every games route, `LanOnly` on `/games`
away from home): a TV or desktop is the screen (`/games`, signed in),
phones on the home Wi-Fi join by QR in a plain browser (`/play`, no account, no app, no
HTTPS). Built to grow: the room is shared, each game adds only its rules and screens.
- **The hub does the work.** `lib/games/room.ts` (`Room`, one for the house, in memory
  on `globalThis`) holds people, selfies, clocks, pausing, who sits out and the running
  game. Each screen gets its own small picture of the state over SSE
  (`/api/games/events`, `?as=host` for the TV), sent only when it changes. Secrets are only
  ever in the `phone()` view of the player who may see them.
- **A code for each game.** Picking a game makes a new 4-digit code (in the QR as
  `/play?c=`, or typed). Quitting, or picking another game, lets everyone out, deletes the
  selfies and ends the code; "Play again" and "Add players" keep it. The phone remembers its
  own name and selfie, so joining again is a scan and a tap.
- **When a game stops,** each phone says what happened (`Phone.tsx`): over, closed on
  the TV ("Oops, the game has closed", scan the new code), taken off the list, TV gone quiet
  (game held after 8 s, everyone let out 20 s later), hub out of reach. A `beat` event every
  10 s lets a screen notice a hub that lost its power; the TV's page answers each one
  (`host {do:"here"}`), so a laptop that slept is noticed too (25 s without an answer).
- **Someone leaves mid-game:** the room tells the game (`by: "gone"`) and it plays on, unless fewer are left than
  the catalogue's `keep` (default `min`): then the room ends it itself and the shell says who left and how many it
  needs, on every screen (`short`), with "Let more people join". A phone asked to confirm Leave says so first (`endsIt`).
- **Way out:** the shell draws Quit / Back in the TV's top right corner (`gn-quit`, above y 40,
  right of x 1170: games keep it free) and Leave on a player's phone (top right, above y 30).
- **TV apps draw it themselves** (no web view, which froze on the Fire TV): the hub runs the very same pages without a browser, one
  thread per TV (`lib/tvScreens/worker.ts`), works out where everything goes and streams a list of boxes, pictures and lines of
  letters (`/api/games/screen`, `?sid=`; pictures and sounds it made: `/api/games/made/<name>`). Each app has one small drawer for
  all games (`experiences/vega-app/src/games/`, `ui/tv/games/`), moves the focus itself and plays the sounds. **So a new game's web
  pages are also its TV app pages, with no app update.** Read `lib/tvScreens/README.md` before touching it.
  - On the Fire TV every new `data-track` is a whole thing made anew. What is steered live (Hit the note: new movement 12 times
    a second) uses `data-lead` (one number that moves) and `data-way` (where a thing is for that number) instead, sent only to apps
    that ask with `&can=lead`; `experiences/vega-app/src/games/leads.ts` runs them. The Android TV app draws tracks cheaply.
  - `lib/tvScreens` knows the css the games use today, not all css. `tests/tvScreens.test.mjs` opens every game's lobby and first
    page the way a TV gets them; still look at a new game on a TV app. A new font needs `scripts/tv-screens/fonts.py` **and** new
    builds of the Fire TV app, which can't load fonts while it runs (until then the hub sends those letters as pictures).
  - What moves every frame, or needs a browser, has a second file for the TV apps: `X.tv.tsx` beside `X.tsx`.
  - `npm run build` also builds `.next/tv-screens` (`postbuild`); under `next dev` run `node scripts/tv-screens/build.mjs` by hand.
    `GAMES_SILENT=1` on the hub keeps every TV app quiet, for trying things out at night.
- **Phones may use the app:** the join page has "Open in the app" (`lib/games/appLink.ts`, `chandrabindu://play?hub=&c=`; Android gets an
  `intent:` link that comes back to the page when the app isn't there). The apps show the same page in a web view of its own, without
  the app's sign-in, and only for a hub on the home network.
- **One game loaded at a time.** `lib/games/catalog.ts` is the only thing the shelf knows
  about a game. Rules (`lib/games/<id>.ts`) load through `LOAD` in `lib/games/hub.ts`,
  screens (`components/games/<id>/Tv.tsx`, `Phone.tsx`) through `components/games/shelf.tsx`.
  Never import a game from the shared files (`tests/gameRoutes.test.mjs` checks). Opening a
  second game reloads the page so the first one's code goes.
- **Sound:** every game has sounds of its own, played on the TV or desktop page only (phones stay quiet). No sound is
  a file: `components/games/<id>/sounds.ts` lists the notes (`Sounds` in `notes.ts`: join, start, win, a `kit` of
  named sounds, and `tick` for how many of the last seconds are heard), and `on(view, was, now)` says what is heard
  when the TV's picture changes. `sound.ts` plays them (`useGameSounds` in `Host.tsx`), and gives the memory back when
  the game is held, left or muted. "Sound" on the shelf and "Turn sound off" in the quit sheet are remembered per device
  (`localStorage["games-sound"]`) and also stop Tambola's voice. A new game needs a `sounds.ts` and a line in `SOUNDS`
  in `shelf.tsx`; `tests/sounds.test.mjs` plays every game and fails for one without sounds, or one that listens for
  something the TV is never sent.
- **Music:** every game has a light-hearted tune of its own (`public/games/music/<id>.m4a`, titles in `components/games/music.ts`), by
  Kevin MacLeod, CC BY 4.0: his name must stay in the quit sheet and `CREDITS.txt`. `useGameMusic` streams it on the TV only,
  fuller in the lobby, soft in the game, silent while held. `music(v)` in a game's `sounds.ts` lowers it while people talk, or
  silences it (singing in Antakshari, the hunt in the woods). "Music" beside "Sound" turns off the tune alone (`localStorage["games-music"]`).
  A new game needs a tune and a credit; the test checks.
- **Adding a game:** a `catalog.ts` entry, rules implementing `Game` (`lib/games/engine.ts`)
  with a test, the two screens in the game's own look, its `mood`s for the filters, a small picture in `public/games/covers/`, colours and a scene in `shelf.tsx` (the scene fills the choosing page while the game is highlighted), a line in both
  loaders, and pictures as small WebP in `public/games/<id>/` (credits in `CREDITS.txt`).
- **Look:** shiny vinyl toys, between childhood cartoon and real, on bright saturated
  backdrops (`--rays` and `--dots` in `games.css`, or a toy scene). No photographs,
  no brown wood, no grey. Each game keeps its own colours and fonts.
- **Choosing page with many games:** the boxes are a grid that scrolls down: six in a row on a TV, more on a wide screen, fewer in a small window. A box draws its picture only while it is on screen or within
  one screen of it (`Art` in `shelf.tsx`), so the number of games doesn't add to a TV's memory. That picture is `public/games/covers/<id>.webp`
  (200 px). The scene behind changes only once the arrows have rested (0.6 s; at once under a mouse, which means a computer), and the focused box gets a ring, never a size change: drawing is what a TV is slow at.
- **Search** is a page of its own (`Find` in `Host.tsx`): the shelf isn't drawn meanwhile. It also finds a game by what it is good for ("party").
- **Filters** are one row of chips on the shelf, never a form. `offers()` (`catalog.ts`) picks what to show next: only tags that leave some games and take some
  away, no two that come to the same, the most telling first, changed after every pick. It knows the hour (Party night comes first after 19:00)
  and what was never played, from `data/gamePlays.json` (`room.ts` adds a line at each start; sent to the TV only on the shelf). "Surprise us" goes to a
  game not played yet, then to the longest ago. How many are playing is not a chip but a menu beside Search (`HEADS`, sheet `heads` in `Host.tsx`): "3+ players" shows
  the games three can play, and each line says how many games that leaves. A new game only needs its `mood`s; loud games for adults get `party`.
- **Any screen shape:** pages are drawn on 1280x720 but must fill every window. `--bx`/`--by`
  (`games.css`) are the room left at the sides and above/below; a page's background runs into it by
  itself, `gn-bleed` is for full-screen layers and `gn-low` for bottom strips. Never write a bare
  `inset: 0` or `left: 0; right: 0` for something painted. Check laptop, 4:3, ultrawide and phone.
- **Lights guardrail** (`lib/games/lights.ts`): a game can only call `ctx.blink()`. Whatever
  it asks, one switch changes at most once a second and at most half as often as loop
  protection allows, across games. Only plain light switches in the one room the host lent
  (default none); never protected, super-protected, mains, `child_lock`, Bluetooth or
  locked rooms. They go back to how they were.
- **Guests:** `join`, `act`, `photo` and the phone's `events` are `homeOnly`; the
  `gn_player` cookie is a key to this game's room and nothing else. Selfies are shrunk on
  the phone, kept in memory only, and gone when the game is left.
- **Light on old devices:** no blur, no full-screen conic gradient (`--rays` is a picture: the Fire TV froze on it), no framer-motion, no house background (`data-ui="games"`
  is stamped in `app/layout.tsx`), textures pre-made. The TV page is one 1280x720 drawing
  scaled to the screen; `useRemote.ts` moves the focus with the arrow keys.
- **What a game may use from the room** (`Ctx`, `Act`, `Game` in `lib/games/engine.ts`):
  one clock (`after`), `finish()`, `keep()`/`record()` (house record), `drop(photo)` (photos
  sent in a tap live in memory until the game drops them or ends), `blink()`; acts `gone`,
  `come` (only games with `late` in the catalog take people in mid-game) and `back` (a pause
  ended, `ms` long); `start(ctx, last, how)` gets the last game (scores) and
  the lobby's choice (`how`: one or three goes in Stack the tower, `level` in most); `feed()` is an append-only list
  sent as only what a screen hasn't had (the lines of a drawing).
- **Typed guesses** are judged on the hub by `lib/games/words.ts` (`judge` -> yes / close /
  no: forgives articles, plurals and close spelling). Phones only hear "so close".
- **Shared screen pieces:** `components/games/Front.tsx` (join card, who has joined, facts,
  how-to cards, start and end buttons, score lines, buzz) and `Parts.tsx` (face, clock, QR).
  Keep them light: they are in every game's download.
- **What a game may ask for** in its catalogue entry: `late` (join while it is played: Stack the tower), `photos`
  (players send photos: Photo hunt), `keep` (Tambola goes on with 2). Below `keep` the room ends the game itself.
- **House record** (Stack the tower, Six hitter, Cut in half, Make the number, Hit the note): `data/gameRecords.json`. With `data/gameUsed.json` and `data/gamePlays.json` it is all Game Nights saves.
- **Never the same game twice, and good enough for adults.** A game must not be solvable from memory after a few rounds, and must
  not be only for children. Every new game needs an answer to both:
  - **Relaxed / Tricky** (`LevelPick` + `useLevel` in `Front.tsx`, remembered per screen, Tricky unless chosen otherwise): the lobby
    sends `how.level`, the rules read it with `levelOf(how, last)`. Each game's css gives `.gg-btn.pick[aria-pressed="true"]` its look.
  - **`fresh(ctx, all, n, name)`** (`engine.ts`) deals things this house hasn't had yet, then the ones longest ago. Use it for
    every list of words, pictures or prompts.
  - What Tricky adds: *bomb* harder rules and all seven puzzles; *liar* pairs of words that are nearly the same; *draw* two of the three words are ideas or sayings, worth
    2 more; *photo* a twist per round; *tambola* five prizes drawn from nine besides the full house (`tambolaPrizes.ts`, read
    by hub and phones); *mind* each may have one answer about their number turned round (`lie`), so nothing is refused as ruled out
    and the lies are told only at the end. Stack the tower has no level: from the eighth floor its speed and side vary.
  - **Defuse the bomb** (`bombManual.ts`): each bomb gets a few of seven puzzles (wires, pictures, lamp, maze, button, words, colours) and a
    manual written for it alone, so nothing learnt by heart helps. Each bomb beaten makes the next harder. An expert's phone gets only its own
    pages, and the manual never goes to the TV.
- **Tests:** `tests/gameKit.mjs` (`kit`) plays a game's rules without the room.
- **The games** (rules agreed with the household; each file starts with its own):
  - *Secret word spy* (`liar`; it replaced Find the liar and kept its id. Everyone has the same word but one, whose word is close to it, `liarWords.ts` `PAIRS`, and
    nobody knows who that is), *Tambola* (`tambola`, the TV calls the numbers; claims
    are checked on the hub), *Ludo* (`ludo`, full rules, the hub moves for someone who
    doesn't, and makes the move itself when there is only one; the phone shows the TV's own board, `Board.tsx`, to tap on), *Stack the tower* (`tower`, one player at a time on the phone, high score wins,
    latecomers welcome; the hub works out where the block was at the moment of the tap),
    *Draw and guess* (`draw`), *Defuse the bomb* (`bomb`, one has the bomb and the cutters, the others
    the manual), *Photo hunt* (`photo`, photos shrunk on the phone and voted on),
    *Too close* (`close`; its pictures are the only photographs in Game Nights, since they are the puzzle; its category is said for 4 s before
    each picture and stays up, apart from the hints; the ten pictures of a game are of ten different categories; the first right answer gets one
    point extra), *Mind range* (`mind`), *Uno* (`uno`), *Six hitter* (`six`), *Cut in half* (`half`), *Make the number* (`number`), *Hit the note* (`sing`).
  - Too close's pictures: `lib/games/closePhotos.ts` + `public/games/close/p/<n>-<0..3>.webp`
    (the pieces) and `<n>.webp` (the whole). Numbers on purpose, so an address never gives
    the answer away. Add new ones at the end of the list, with a `cat`, only pictures that are free to use,
    with a line in `CREDITS.txt`; `tests/close.test.mjs` checks files, hints and clashes. A slip in the typing counts, but never a word that
    is another picture's answer ("monkey" for "money": `verdict()`).
- **Mind range** (`mind`): exactly two. Each hides a number (1 to 100, 1,000 or 10,000, chosen on the TV) and they guess
  each other's in turns, told only higher or lower; the first to find it wins at once. A guess already ruled out is refused.
  Nobody at the phone: 90 s to hide (then the hub picks), 60 s a guess (then the turn passes). Who starts goes back and forth,
  rounds won add up while the room lasts, and `numbers` is in a view only at the end.
- **Uno** (`uno`): 2 to 10, 108 cards, a card is two letters (`g7`, `rs`, `w`, `wf`: see `DECK`). Standard rules, no stacking; a Wild
  draw four only when nothing of the colour is held (checked on the hub, so no challenge). 30 s a turn, then one is drawn and the turn
  passes. "Uno" is pressed with two cards left on your turn, or late until someone presses Catch or the next player acts (`open`). Who
  leaves puts their cards back in the pile. Penalties (+2, +4, caught) are dealt by the hub one card at a time (step `take`, queue `owed`), and `drew`
  counts every drawn card, so the TV flies one from the pile and plays a sound for each. Only counts are public; `hand` and `can` are in that player's own `phone` view. The cards are
  SVG (`uno/Cards.tsx`), each colour with its own mark. The phone page never scrolls, only the hand in it.
- **Good for one person too:** *Six hitter*, *Cut in half* and *Make the number* start with one phone, take people in while they are
  played, and keep a house record, so someone alone has something to beat.
- **Hit the note** (`sing`): a ball flies down a street through the holes of planks; singing higher into the phone lifts it, quickest to the
  end wins. One at a time. `pitch.ts` turns the microphone into one number (half tones) about 12 times a second, and only that is sent;
  `lib/games/sing.ts#fly` moves the ball on the hub. "do" is F (`DO = 65`), any octave counts, `FITS` half tones either side still fit,
  a miss bounces back. No note names on any screen (Joy's wish) and no tuned sounds while someone sings.
  - **`mic` in the catalogue:** a browser lends the microphone only to https, so this game's code opens `https://<hub>/play` (`secure()`;
    nginx on the hub serves 443 with its own certificate, so each phone warns once). Opened over http, `/play` explains that and links
    across. The `gn_player` cookie is never `Secure`, or later games over http couldn't replace it.
  - `Ground.tsx` is the street in perspective, 80 degrees round: `seen()` says where a plank or road mark is for a place of the ball, for the
    web and (`Ground.tv.tsx`) as tracks. Each plank is two pictures, its far half behind the ball and its near half in front.
    `street.webp` is drawn in page units round the middle of the page (`50% 50% / 2560px`), so it must not be stretched or moved on its own.
- **Six hitter** (`six`): cricket from behind the stumps, in the manner of the old browser cricket games: batting only, one press a ball
  (left, straight, right on the phone; arrow keys on a laptop). `WORTH` gives the runs: how well timed (`WINDOWS`) by how well the side suits
  the ball's line. Missing a straight one is bowled. Two lengths: twelve overs and ten wickets shared by everyone, a new batter each over (default), or
  one over each. The hub picks the ball and its times (`Ball.t0`) and judges by its own clock, less `lag`: how late the TV shows the ball, learnt
  from the presses. The right press is `LEAD` ms before the ball arrives, the time the bat needs, so the picture always has the whole stroke.
  Nothing is a drawing per pose: `six/Batter.ts` holds joints in metres at a few moments of each stroke and works out the rest, `space.ts` is the camera (also
  used to draw `ground.webp`), `flight.ts#where` places everything for a moment of the clock, `Ground.tv.tsx` turns that into tracks.
  The wicket breaks only once the hub has said bowled (`Hit.sure`): a late press may still be a hit, so until then a straight ball hangs just before the stumps.
- **Cut in half** (`half`): one straight cut across a piece of food, weighed by area on the hub (`halfShapes.ts`: shapes are made up
  each round, some with holes). Tricky adds thirds, quarters, two at once and one from memory.
- **Make the number** (`number`): a target and up to six numbers, each used once at most, whole numbers only. The target is worked out
  from the numbers (`makePuzzle`), so there is always an answer, shown at the end. Phones send steps, never a result; the hub works them out (`numberMath.ts`).
  Tricky adds a rule per round (`TWISTS`).
- **What's missing?** (`missing`): eight trays of toys, a cloth, and one change (gone, new, swapped, another colour, two moved, two gone).
  The kind of change and the answer stay on the hub until their step, and scores are added only when the answer shows. The toys are
  `missingToys.ts` + `public/games/missing/`; a new one needs both. A toy that hardly changes with its colour is `mono`. The TV fetches every toy on
  its first page, or a late picture would give the new toy away.
  The question names the toy, never the trick alone, and says it again in plain words below (`ASKS`, `HELPS` in `components/games/missing/words.ts`).
- **Antakshari** (`antakshari`): two teams, five rounds (the chain, a word, a theme, humming, a race to the buzzer). Nothing listens and no song is
  stored: the other team votes on its phones whether a song counts. Cards (`antaCards.ts`) are single dictionary words and themes, never a line of a song.
  Both use the pages of the party games below, without 18+ cards.
- **Something in the woods** (`woods`): five nights, one secret ghost. Everybody taps a place (campers hide, ghosts look), then the fire goes out and the TV walks
  through the looks with footsteps, by `t0` and `pace`, which the sounds use too. A camper found runs once, then is a ghost; half the camp caught ends it (all of it
  made the camp win three times in four). `SIZES` (places at the start and at the end) and `LOOKS` keep it near even from 4 to 12 people, and `tests/woods.test.mjs` plays
  500 games at each size: change one, run that. Who the ghost is stays in its own `phone` view until the end.
- **The party games** (tag Party night; words, wit and acting, hardly any typing): *Don't say it* (`say`), *Act it out* (`mime`), *Bad translator* (`lost`), *Alibi* (`alibi`),
  *Defend the impossible* (`plead`), *Who am I?* (`who`), *Fake it* (`fib`, three or more), *Truth or dare* (`dare`),
  *Fill in the blank* (`blank`), *Worst advice* (`advice`). `lib/games/party.ts` holds what they share: scores and the
  forfeit whoever comes last pays, chosen in the lobby (nothing, a sip, water, a silly dare; nobody pays when all are level). `components/games/party.tsx` + `party.css` are their
  first page, lobby, end page and phone pieces, so a new one is its rules, its cards and a `Stage`. `lib/games/cards.ts` + `Cards.tsx` are the rules and screens Don't say it and Act it out share,
  `lib/games/deck.ts` + `Deck.tsx` those of Fill in the blank (one judge a round; decks Mild for children too, Spicy for grown-up families, Wild 18+) and Worst advice (everyone votes; you may write one).
  - Every step has a clock and a button on the TV, so a game goes on when someone puts their phone down.
  - What is secret stays out of the views: a card is only in its holder's (and the listener's) `phone` view, your own name in Who am I? never reaches your phone, and the TV
    doesn't say when an Alibi word was used.
  - The cards are `lib/games/<id>Cards.ts`; `tests/gameParty.test.mjs` checks them. Bad translator's films only say how they begin (no spoilers); Fake it only has facts that are certain;
    a truth or a dare never asks for touching, undressing, drinking, or ringing or messaging someone outside the room.
- **18+** (`adult: true` in the catalog, also a filter on the shelf): every party game and Secret word spy has it as a last choice in the lobby, with its own cards (`ADULT` in
  `<id>Cards.ts`). The room holds the switch (`Room.adult`, host action `adult`, lobby only, off again for every new game and never remembered) and tells the game (`how.adult`), whatever
  the start button says. A phone shows and does nothing in such a game until its owner has said they are 18 or older (`asks`, tap `grown`); the game can't start before everyone in it has.
  It is their word: nothing proves an age. While it is on, everything is red on the TV and on phones: `.gn-adult` in `games.css`, and only there, so a new game gets it by itself.
  These cards are about sex and flirting in words only: nobody under age, no real person, nothing without consent, no jokes about anyone's faith, caste or body.

## 12. Environment variables

| Var | Used by | Purpose |
|-----|---------|---------|
| `OPENROUTER_API_KEY` | app | LLM chat, insights, voice STT/TTS (also settable in-app) |
| `GATEWAY_URL` | app | Enables routing device I/O through the gateway. **Unset = direct path.** |
| `GATEWAY_SECRET` | app + gateway | Shared secret for gateway HTTP/SSE |
| `GATEWAY_PORT` / `GATEWAY_HOST` | gateway | Default 4000 / 127.0.0.1 |
| `HOMEKIT_PORT` | gateway | Apple Home bridge (HAP) port, default 51826, bound on the LAN |
| `HEARTBEAT_SECRET` | app | Optional heartbeat auth |
| `ADB_PATH` | app | Optional. `adb` for the TV remote; else `~/platform-tools/adb`, else `adb` on the PATH |
| `DRIVE_ROOT` | app | Folder of the Home Drive (the mounted external disk). **Unset = Drive off.** |
| `HUB_LAN_URL` | app | Optional. Address of the hub on the home Wi-Fi shown in "Open on home Wi-Fi" links; else `http://<first LAN IPv4>` |
| `LAN_SUBNETS` | app | Optional comma-separated CIDR list that counts as home (e.g. `192.168.68.0/24`); else the hub's own interface subnets |
| OpenAI Realtime key/model/voice | app | Voice mode — set in Settings → Voice, stored in `config.json#openaiRealtime` (no env var) |
| `TELEGRAM_BOT_TOKEN`, … | bot | See `telegram-bot/README.md` |

There is no required `.env` for the base app — onboarding writes `config.json`.

---

## 13. Build / run

```bash
npm install && npm run dev      # web app (http://localhost:3000)
npm run build                   # production build — must be EXIT 0
```
- `device-gateway/`: `npm start` (run as a service on the hub; set `GATEWAY_URL`
  in the app's env to use it).
- `telegram-bot/`: `npm start`.
- On the hub the app runs `next start -H 127.0.0.1` (pm2 args `start -- -H 127.0.0.1`),
  reachable only through nginx. The Drive home check trusts nginx's `X-Real-IP`,
  so nothing may reach :3000 directly, and nginx must overwrite the header in the
  location that proxies to the app (`proxy_set_header X-Real-IP $remote_addr;`,
  already set on the hub, keep it). Check: from outside the home network (e.g. over
  Tailscale), `curl -H 'X-Real-IP: 192.168.1.5' <hub>/api/drive/list` must return
  403 `lanOnly`.
- Nearby Share on the hub: the nginx location for `/api/share/` needs
  `proxy_request_buffering off; proxy_buffering off; client_body_buffer_size 1m;`
  so relay pieces are never spooled to disk (and the SSE stream isn't held back).
  Presence is in memory, so the hub must run **one** Next process (not pm2 cluster
  mode). Check from off the LAN: `curl -XPOST -H 'X-Real-IP: 192.168.1.5'
  <tailscale address>/api/share/hello` must return 403 `lanOnly`.
- `.claude/launch.json` has `autoPort: true` — the dev preview auto-picks a free
  port (the user runs another project, `qsr_commerce`, on 3000; **do not kill it**).

Verify with the Browser MCP preview tools, not by asking the user to check.

---

## 14. Gotchas & lessons (read before editing)

- **Never chain an existence check with an overwrite in one shell command.** A
  `ls … && mkdir -p … && cp …` once clobbered a user-supplied (untracked, thus
  unrecoverable) `public/background/sleek.jpg`. Check and act in separate steps;
  never `cp`/`mv` over a path you didn't create.
- **`data/` is gitignored and holds secrets + live state.** Don't commit it,
  don't dump keys/hashes into logs or messages.
- **Save state files with `writeSafe`** (`lib/writeSafe.ts`, and
  `device-gateway/src/writeSafe.js`), never `writeFileSync` over the live file: a
  full disk would leave it empty. `config.json` missing means "not set up"; a file
  that can't be read or parsed must throw, or anyone could onboard the hub again.
  Drive uploads leave 5 GB free, since films and settings share a disk.
- **The app starts with `UV_THREADPOOL_SIZE=32`** (`npm start`). Node's default of 4
  file threads means four stuck disk reads block every other file read.
- **No `backdrop-blur` on anything that repeats on a page** (tiles, cards, buttons,
  fields): the photo behind is already blurred and old phones stutter. Only sticky
  bars, sheets, menus and overlays blur. Pictures in `public/` are sized for the
  screen; the full-size logo is `experiences/macos-app/Resources/logo.png`.
- **A page open across a deploy asks for chunks that are gone**: `app/error.tsx`
  reloads it once by itself.
- **Route files may only export handlers + config.** A `route.ts` exporting a
  non-handler const (e.g. `APP_METADATA`) breaks `next build`. Make it
  module-local. (`app/api/metadata/route.ts` learned this.)
- **Optimistic toggles:** keep state updaters pure and read live values from a
  `ref` (see `liveRef`/`favouritesRef` in `useHomeData.ts`) — a side-effect in a
  `setState` updater or a stale `useCallback` closure sends the wrong value.
- **Cookie `secure` flag** must derive from the actual request protocol, not
  `NODE_ENV` — the hub often serves plain HTTP on the LAN.
- **"Unreachable" is usually the network, not the code.** On this LAN only ~1
  of 6 devices reliably UDP-broadcasts to the dev machine; the hub sees them all.
  Don't chase a code bug when a device is simply not answering.
- **Don't run `next dev` and `next build` at once** — concurrent runs produce
  spurious prerender errors (`/404`, `/500` "Html imported outside _document").
  A clean build with no dev server passes.
- **After changing app code, redeploy the app on the hub** for changes to take
  effect there.
- **Sticky headers need `overflow-x-clip`, not `overflow-x-hidden`, on their
  ancestors.** `hidden` makes the wrapper a scroll container, so `sticky`
  silently stops working (both theme shells use `clip` for this reason).
- **Never give `<html>` a background.** The body background must propagate to
  the page canvas; otherwise it paints over `z-index:-1/-2` layers (the
  `body::before` photo, Nebula's WebGL sky).
- **Effects must survive React's dev double-mount** (mount, cleanup, mount).
  Don't set a "done once" flag and keep its timers in the same effect, and
  don't call `WEBGL_lose_context` in cleanup: the canvas hands the dead context
  back on remount.
