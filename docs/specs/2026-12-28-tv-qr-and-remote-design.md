# QR sign-in for TVs, and a TV remote

Two separate changes, in this order.

## 1. QR sign-in

**Why:** typing a 6-digit code with a TV remote is slow. Scan instead.

- The TV's sign-in screen asks the hub for a link request (`POST /api/pairing/request`) and draws its QR next to the code box.
  The QR is a web address, `<hub>/link/<id>`, so the camera of any phone opens it.
- That page opens the app (`chandrabindu://link/<id>`), or approves right there for a browser that is signed in.
- In the apps, "Link a device" offers "Generate pairing code" and "Scan a QR".
- The phone names the TV and its address and asks; approving is `POST /api/pairing/approve`.
- The TV polls with a secret that is **not** in the QR. Once approved, the poll answers with an ordinary pairing code, so the TV
  signs in exactly as if the code had been typed: standard access, one use, the same limits.
- A request lasts 5 minutes, then the TV shows a new QR. A hub without this (older) just shows no QR.
- A paired device can't approve another one.

Other ways: the token itself in the QR (anyone who photographs the screen is in), or the phone showing a QR to the TV (TVs have no camera).

## 2. TV remote

**Why:** a TV belongs to a room like a switch does, and should be found and controlled there.

- TVs come from the linked devices (kind, model, room, address), one entry per TV however many people use it.
- Rooms show their TVs; a new "TVs" section lists all. Both open one remote: arrows, OK, Back, Home, play/pause, rewind, forward,
  volume, mute, power.
- `GET /api/tvs`, `POST /api/tvs/[id]/key {key}`: signed-in people only, a fixed list of keys, never free text to the TV. TVs in a locked room
  stay hidden until it is unlocked. The app lock stops them too.
- The hub presses keys over the TV's developer connection (adb): `input keyevent` on Android TV, `inputd-cli` on Vega.

Other way: through our own TV app, which works only while it is open and can't change volume or power.

**Uncertain until tried on the real TVs:** volume, mute and power (they depend on the TV set obeying the stick over HDMI), and power on
(the stick has to stay reachable asleep).
