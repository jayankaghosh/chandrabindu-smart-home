# Two-factor sign-in with an authenticator app: design

## Intent

The owner wants a second step at sign-in using an authenticator app, switched on
or off by the super admin. When it is on it is mandatory for every user, on the
web, the iOS app and the Android app.

## Goals

- Settings > Security (super admin only): "Require an authenticator app",
  default off. On means every password sign-in also needs a 6-digit code.
- Standard TOTP (RFC 6238: SHA-1, 30 s, 6 digits) so any authenticator works
  (Google, Microsoft, 1Password, Apple Passwords).
- Someone without an authenticator set up gets the setup step at sign-in: QR,
  the key as text, an "Add to authenticator" `otpauth://` button on phones, then
  one code to confirm.
- Turning it on asks the super admin to set up their own authenticator first, so
  they can't lock themselves out.
- Turning it on signs everyone out (sessions last a year), except the super
  admin's current session, which is re-issued.
- 10 one-time backup codes per person, shown once at setup; each works once in
  place of a code. The super admin can reset any user's authenticator (Settings >
  Users); that user is signed out and sets it up again at the next sign-in.
- Codes are asked only at password sign-in; sessions stay as long as today.

## Non-goals

- SMS or email codes, passkeys, "remember this device".
- Optional per-user 2FA while the house setting is off.
- Regenerating backup codes without a reset (a reset does it).

## Anti-goals

- Any cloud dependency or new npm package: the hub checks codes itself.
- Locking the super admin out: turning it on is refused until their own
  authenticator is confirmed, and backup codes exist.
- Signing anyone out on deploy: tokens issued before this change stay valid
  while the setting is off.

## Constraints

- No test runner in the web app: pure logic gets `node --test` tests in
  `tests/*.test.mjs` (Node 24 strips TypeScript; `.mjs` keeps them out of the
  Next type check).
- `lib/config.ts` and `components/Settings.tsx` hold the owner's uncommitted
  work: only this change's lines are staged.
- Not affected: pairing codes (the Telegram bot; a signed-in user mints them),
  the shortcut token, Apple Home, the heartbeat. Turning the setting on does end
  the bot's session (it holds a session token), so it needs pairing again.

## Approaches

- **A. TOTP in the hub with Node `crypto` (picked).** Small, local-first, no
  dependency; the same flow serves web and native clients.
- B. A library (otplib/speakeasy): a dependency for ~60 lines of code.
- C. An external identity provider: needs the internet to sign in; against the
  local-first design.

## Design (builder's calls)

**Storage (`config.json`).** `twoFactor: {required: boolean}`; `sessionEpoch`
(number, bumped to sign everyone out); per identity (top level for the super
admin, each `users[]` entry for users) `totp: {secret, confirmedAt, lastStep,
backupCodes: sha256[]}`.

**Credential stamp.** Today `cs = sha256(passwordHash)[:16]`. It becomes
`sha256(passwordHash + "|" + sessionEpoch + "|" + totp.secret)` but only adds the
parts that exist, so stamps are unchanged until 2FA is used. Bumping the epoch or
resetting someone's authenticator therefore ends their sessions through the
existing check.

**Sign-in.** `POST /api/auth/login` with the password:
- setting off: unchanged (session + token).
- on, authenticator set up: `200 {twoFactor: "verify", challenge}`.
- on, none yet: `200 {twoFactor: "setup", challenge, secret, otpauthUrl, qr}`
  (`qr` a PNG data URL from the existing `qrcode` package).

`challenge` is a signed, 5-minute token `{sub, role, cs, kind, secret?}` (HMAC
with the session secret, like sessions); nothing is stored until a code checks
out. `POST /api/auth/2fa {challenge, code}` checks the code (or a backup code
when verifying), stores the secret and backup codes on setup, and returns what
login returns today plus `backupCodes` after setup. Failed codes share the login
rate limit. A code step can't be used twice (`lastStep`).

**Managing.** `GET /api/auth/2fa/settings` -> `{required, enrolled}` (any
session). `POST /api/auth/2fa/enroll` (any session) -> a setup challenge for the
signed-in person, finished with `POST /api/auth/2fa` (which re-issues their
session). `PUT /api/auth/2fa/settings {required}` (admin): turning on needs the
admin enrolled (else 409 `needsSetup`), bumps the epoch and re-issues the
admin's session. `DELETE /api/users/[username]/2fa` (admin) resets a user.

**Clients.** Web `LoginForm` gets the code step and the setup step (QR, key,
code, then the backup codes with "I've saved them"); Settings gets a Security
section and Users a "Reset authenticator" action. iOS and Android get the same
two steps natively, with an "Add to authenticator" `otpauth://` button, a
one-time-code field, and the same Security setting for the admin.

## Left to the builder

Exact copy, layout, and the order the clients are built in (hub and web, then
iOS, then Android after its parity work lands).
