# Chandrabindu for macOS (menu bar app)

A native menu bar client for the Chandrabindu hub. It lives in the top bar and is
built for **speed**: the glance, the open and the toggle should each cost as
little as possible.

| Task | Cost |
|------|------|
| See how many switches are on | 0 clicks (the count sits next to the icon) |
| See that the mains is out | 0 clicks (an amber bolt next to the count) |
| Open the panel | 1 click, or **⌃⌥H** from any app |
| Toggle a switch / fan level by keyboard | ⌃⌥H, type a few letters, **Return** |
| Toggle a favourite / run a routine | 1 click |
| Turn a whole room off | 1 click (power button on the room row) |
| Everything off / on | 2 clicks (click, then confirm) |

## What's in the panel

- **Mains power** (when the house has a mains plug): a bolt in the header with a
  status dot (green on grid, amber when the grid is out or the plug is switched
  off, grey while checking) and the live watts and volts. Click it for the
  readings (power, current, voltage, refreshed every second while open). The
  superadmin (the `admin` account) gets **Turn off** (asks once, in the web
  app's words) and **Turn on**; everyone else sees who can switch it. An amber
  line "Mains out · on inverter since …" shows only while the grid is out (about
  5 seconds after the power goes: the hub drops the plug after 5 s without an
  answer) or the plug is switched off. The mains plug isn't listed in its room, the count, search,
  favourites or room-off.
- **Search** (focused the moment the panel opens): matches rooms, panels,
  controls and routines. ↑/↓ move, Return toggles a switch, steps a fan, flips a
  dimmer, or runs a routine.
- **Favourites**: your starred controls as one-click tiles (right-click any
  control to add or remove).
- **Routines**: one-click chips with the result shown inline.
- **Rooms**: expand inline (no page changes), with switches, fan levels as
  one-click segments and dimmer sliders. A smart plug is one control named
  after the plug, with its live watts where it measures them. Each panel shows its **physical button
  lock** (admins can toggle it).
- **Drive** (when the hub has it on): opens the hub's Drive in the full app
  window, with uploads (several files at once), downloads and inline video. Files
  only travel over the home LAN: the app asks the hub for its LAN address, checks
  that it answers as the same hub (no token sent), and loads Drive from there. Away
  from home the row reads "Only available on the home Wi-Fi".
- **Nearby Share**: opens the hub's `/share` page in the full app window, over the
  same LAN address as Drive (away from home the row reads "Only available on the
  home Wi-Fi"). It is the web page: files are held in memory until the transfer is
  done, the 2 GB warning applies, and closing the window stops a transfer. Received
  files save into Downloads (the window turns `download` links, including blob
  links, into downloads).
- **Automations**: enable or disable (admin).
- **All off / All on**, with a confirm click.
- **Open the full app** (window icon): the complete web app in a native window,
  already signed in, for builders, switch groups, usage with cost, insights,
  screensaver, voice and settings (electricity tariff and the mains plug too). File uploads, downloads (backups) and confirm dialogs work.

The app follows the same rules as the web UI and the hub enforces them anyway:
protected controls are admin-only (with a confirm click), the main network
switch (the one that powers the internet and the hub) is shown as "Always on", locked rooms ask for their password,
and the app lock and the setup gate pause all control.

Updates are **live** when the hub runs the device gateway (SSE). Without it the
panel reads device states when you open it and every 20 seconds while it's open
(and, with a mains plug, reads just that plug every 20 seconds while it's closed).

## Power cut notifications

With a mains plug, the app posts **Power cut** when the mains goes out and
**Power is back** when it returns (macOS asks once to allow notifications). They
come from the app's own live connection, which runs the whole time the app sits
in the menu bar, so they need the app running but no push service. The first
state seen after launch is the starting point, so starting the Mac during a cut
doesn't announce it as new. Clicking one opens the panel.

## Away from home

The hub is only reachable on the home LAN. When it can't be reached the panel
says so plainly ("Can't reach your home") instead of erroring, the menu bar icon
dims, and the app reconnects by itself when the network changes or the Mac
wakes. If something else answers at the address, it says that isn't your hub.

## Build and install

Requires macOS 14+ and the Xcode command line tools.

```bash
cd experiences/macos-app
scripts/build-app.sh            # -> build/Chandrabindu.app
scripts/build-app.sh --install  # also copies it to /Applications and opens it
```

The first launch asks to **find devices on your local network**: allow it, or
the app can't talk to the hub. Sign in with your web app account. Turn on
**Open at login** in the panel's settings to keep it in the menu bar.

Settings (gear icon): hub address (default `http://192.168.68.68`), open at
login, sign out.

### Notes

- When the hub requires an authenticator app, sign-in asks for the 6-digit code
  (or a backup code) after the password; someone without one sets it up from the
  QR code, and the backup codes are shown once. Your role is refreshed from the
  hub on every load, so a role change needs no new sign-in.
- The session token is stored in the login **Keychain**. Builds are ad-hoc
  signed unless `CODESIGN_IDENTITY` is set, so after a rebuild macOS may ask once
  to let the new build read it ("Always Allow").
- `--snapshot <file.png>` renders the panel offscreen and quits (used to check
  the UI without screen recording). Extra flags: `--delay`, `--appearance
  light|dark`, `--expand <room>`, `--query <text>`, `--settings`, and
  `--mains` (mains readings open), and `-serverURL <url>` to point at another
  hub for that run.

## Tests

```bash
swift test   # mains state and grace, power cut alerts, plugs, mains filtering, superadmin switch-off
```

## Code map

| File | Role |
|------|------|
| `AppDelegate.swift` | Entry point, status item, popover, ⌃⌥H hotkey, full-app window, snapshot mode |
| `AppState.swift` | All state + actions: reachability, sign-in, loading, live events, polling fallback, commands |
| `HubClient.swift` | REST (Bearer token) + the `/api/events` SSE stream |
| `Models.swift` / `Controls.swift` | Hub types and control semantics (mirror `lib/types.ts`, `labels.ts`, `icons.ts`, `panelLock.ts`) |
| `Power.swift` | Plug readings, the mains state, power cut alerts (mirror `lib/powerReadings.ts`, `SleekReadings.tsx`) |
| `FullAppWindow.swift` | WKWebView window with the session cookie, downloads, file pickers, dialogs |
| `Views/` | Panel, home sections, control rows, mains header and readings, unreachable / sign-in / settings screens |
