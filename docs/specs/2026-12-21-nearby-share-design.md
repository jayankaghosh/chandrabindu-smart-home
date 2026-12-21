# Nearby Share: design

Send files straight from one device in the house to another, like AirDrop but across
every phone, laptop and browser. Guests can use it from a browser without an account.

This was "Part 2" of `2026-12-21-files-and-sharing-design.md`. It is now a **separate
feature**, not part of Home Drive: its own home tile, its own routes under `/api/share/*`,
its own components, and it works whether or not the Drive is set up (no `DRIVE_ROOT`).
It reuses the Drive's "home network only" foundation (described in that document and
already built): `lib/lanNet.ts`, `lib/lanGuard.ts` `homeOnly()`, `/api/net`, the
`lanUrl` in `/api/metadata`, and the LAN-address probing the native apps already do
(iOS `HomeStore.lanBase`, Android `repo.lanBase`, the Mac's LAN probe).

## Who and where

- Signed-in users (named from their account) in every app, and guests on the web at
  **`/share`** (no sign-in; they type a name, remembered in the browser).
- Home network only, for guests as well. Off the home Wi-Fi every surface says
  "Only available on the home Wi-Fi" (web adds "Open on home Wi-Fi", linking to `<lanUrl>/share`).
- Surfaces: web (a Sleek home tile "Nearby Share", subtitle "Send files to a device"; a
  Nebula dock panel; the guest page `/share`), Android phone (not the TV), iOS, macOS.

## How it works for the user

1. Open Nearby Share and pick **Send** or **Receive**.
2. Receivers appear live on every sender's screen, with name and device type.
3. A sender taps a receiver. The receiver sees "<name> wants to send you files" with
   Accept or Decline.
4. Once accepted, the connection stays open. The sender picks files, photos, videos, audio
   or documents (several at once) and can keep adding more while earlier files are still
   going. Each file shows progress and speed on both sides.
5. Either side can close the connection. Closing mid-file cancels the files that hadn't
   finished; finished files are kept.

A receiver talks to one sender at a time. A second sender is told the receiver is busy.

## Transport

- Files go **directly between the two devices** over WebRTC data channels. The hub only
  introduces them (signalling) and never sees the file bytes when a direct link works.
- **Signalling on the hub:** an in-memory presence and message service.
  - `POST /api/share/hello` registers a peer and returns `{peerId, peerToken}`.
  - `GET /api/share/events` (SSE) carries the live receiver list, requests, and SDP and
    ICE messages for this peer.
  - `POST /api/share/signal` relays a message to another peer.
  - Peers drop out 30 s after their stream closes.
  - Signed-in users are named from their session. Guest names are shown with "(guest)"
    and can't match an account name (case, accents, punctuation and common look-alike
    letters are ignored when comparing).
- **ICE:** host candidates only, no STUN or TURN, so nothing leaves the house. Browsers
  hide their LAN IP behind `.local` names that native WebRTC often can't resolve, so the
  hub adds a host candidate with the peer's real LAN address (from `X-Real-IP`) when it
  relays an offer, answer or ICE candidate. Still signalling only.
- **Data-channel protocol:** one ordered, reliable control channel (file offer, accept,
  done, received, cancel, close) and one channel per file for the bytes, in 64 KiB
  messages with `bufferedAmount` back-pressure, so several files flow at once and new ones
  can be added any time.
- **Receiving:** written straight to disk as it arrives in the apps (a temp file, then
  saved: iOS Files or, for photos and videos, the Photos library; Android Downloads;
  Mac Downloads). Browsers on the plain-`http` LAN address can't stream to disk, so they
  keep each file in memory and save it when done; a browser receiver is warned before a
  file over 2 GB.
- **Fallback:** if no direct connection forms within 10 s, the two peers relay through the
  hub (`/api/share/relay`, in 1 MiB pieces held in memory only until delivered) and the UI
  says "Sending through the hub (slower)".
- **Background:** Android keeps the transfer alive with a foreground service. iPhone gets a
  background task (roughly 30 s); long transfers need the app open and the screen says so.
- **Libraries:** the browser's built-in WebRTC; Android `io.getstream:stream-webrtc-android`;
  iOS the prebuilt WebRTC Swift package `stasel/WebRTC`. This is the iOS app's first
  third-party package, accepted by the user for this feature.

## macOS: the web page in the app's window (decided at planning)

The Mac app already opens the Drive as the web app in a `WKWebView` window on the LAN
address, with the session cookie handed over, an open panel for file pickers and
`WKDownload` saving to Downloads. Nearby Share on the Mac opens `<lanUrl>/share` in that
same window instead of a native WebRTC client. `WKWebView` has WebRTC data channels on
macOS 14, and blob downloads become `WKDownload`s once the window answers
`navigationAction.shouldPerformDownload` with `.download`.

Cost, accepted: a Mac receiver holds each file in memory until done (the browser's 2 GB
warning applies), the transfer stops if the window is closed, and the screen is the web
one rather than native. It saves a WebRTC package in the Mac app and a fourth copy of the
transfer engine.

## Goals, non-goals, anti-goals

- **Goals:** everything above, consistent across web (Sleek, Nebula, `/share`), Android
  phone, iOS and macOS, in the Sleek look.
- **Non-goals:** Nearby Share on the TV, sending to someone off the home network,
  keeping a history of transfers, resuming a broken transfer, sending to several
  receivers at once, logging file names.
- **Anti-goals:**
  - Share endpoints answering away from the home network.
  - File bytes passing through the hub when a direct link works, or ever written to the
    hub's disk.
  - A guest posing as a household member.
  - Depending on the Drive being enabled.

## Constraints

- No database, no files on the hub: presence, pairings and relay pieces live in memory in
  the single Next process.
- nginx: `client_max_body_size 100m` stays; the share location needs request buffering off
  so relay pieces are never spooled to disk.
- Repo rules: route files export only handlers; destructive tests on the sandbox hub,
  never the house.

## Left to the builder

- Screen layouts (follow Sleek); exact icons.
- Tests: hub logic (presence, pairing, guest names, candidate injection, relay queue) with
  node tests; per-platform unit tests for the transfer protocol framing; end-to-end with
  two browsers on a dev hub.
