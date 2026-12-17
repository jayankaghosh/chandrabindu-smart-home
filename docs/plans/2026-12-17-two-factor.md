# Two-factor sign-in Implementation Plan

**Goal:** Authenticator-app codes at sign-in, required for everyone when the super admin turns it on, on web, iOS and Android.

**Architecture:** TOTP and signed challenges live in the hub (`lib/totp.ts`, `lib/twoFactor.ts`); `lib/config.ts` stores secrets and folds them into the credential stamp; login returns a challenge instead of a session when a code is needed, finished by `POST /api/auth/2fa`. Clients add a code step and a setup step.

**Tech Stack:** Next 14 route handlers, Node `crypto`, `qrcode` (already a dependency), SwiftUI, Compose.

**Spec:** docs/specs/2026-12-17-two-factor-design.md

## Global Constraints

- No new npm packages. No cloud calls.
- Stage only this change's lines in `lib/config.ts` and `components/Settings.tsx` (the owner's uncommitted work stays unstaged).
- Credential stamps unchanged for anyone without 2FA and with no epoch.
- Never print secrets, codes or tokens in logs.

## Review Focus

- A stale challenge (over 5 minutes, or the password changed since) must be refused.
- The same 6-digit code used twice in its 30 s window must fail the second time.
- A backup code works exactly once.
- Turning the setting on must keep the admin signed in on the device that did it, and sign out every other session.
- Old native app versions get a clear error, not a crash, when a code is needed.

---

### Task 1: TOTP and backup codes (`lib/totp.ts`)

- Test `tests/totp.test.mjs` (`node --test tests/`): RFC 6238 SHA-1 vectors (secret `12345678901234567890`, T=59 -> `94287082` truncated to 8 digits; our 6-digit form `287082`), base32 round trip, `verify` accepts the previous and next step and refuses two steps away, `otpauthUrl` shape, backup codes are 10 unique `xxxx-xxxx`.
- `generateSecret(): string`, `codeAt(secret, step, digits=6)`, `verify(secret, code, nowMs, lastStep?) -> step | null`, `otpauthUrl(issuer, account, secret)`, `newBackupCodes() -> {codes, hashes}`, `hashBackup(code)`.

### Task 2: Storage, stamp and challenges

- `lib/config.ts`: `twoFactor`, `sessionEpoch`, `totp` on identities; `getTwoFactorRequired/setTwoFactorRequired`, `getTotp(username, role)`, `setTotp(...)`, `clearTotp(username)`, `bumpSessionEpoch()`, `useTotpStep`, `useBackupCode`; stamp folds in epoch and secret only when present.
- `lib/twoFactor.ts`: `createChallenge`, `readChallenge` (signature, expiry, stamp), `issueSession(res, req, identity)` shared with login.
- Test (`tests/challenge.test.mjs`): challenge round trip, tampering and expiry refused (pure helpers take the secret as a parameter).

### Task 3: Routes

- `POST /api/auth/login` returns the challenge when required; `POST /api/auth/2fa`; `GET/PUT /api/auth/2fa/settings`; `POST /api/auth/2fa/enroll`; `DELETE /api/users/[username]/2fa`.
- Verified with curl against the sandbox hub (copy of the app on port 3157): off -> session; on -> setup -> backup codes -> verify -> reuse refused -> backup code once -> enable signs others out.

### Task 4: Web UI

- `LoginForm` code + setup steps; `components/TwoFactorSettings.tsx` in Settings (Security); "Reset authenticator" in `UsersManager`. `next build` exits 0. Checked in the browser against the sandbox hub.

### Task 5: iOS

- Login handles `twoFactor`; setup screen (QR from the hub, key, "Add to authenticator", one-time-code field, backup codes); Settings > Security for the admin; Users reset. XCTest for decoding and the flow with `StubProtocol`. Installed through iPhone Sync / `--device`.

### Task 6: Android (after its parity build lands)

- Same steps in Compose; JVM tests; APK.
