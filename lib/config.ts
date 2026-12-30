// App configuration store (data/config.json), set up during onboarding.
// Holds the hashed admin password, an auto-generated session secret, and the
// optional Tuya cloud credentials. Synchronous fs with an in-memory cache —
// these values are read on most requests.

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { writeSafe } from "./writeSafe.ts";
import type { SuperProtected, TuyaCreds } from "./types";
import type { Tariff } from "./energyMath";

const DATA_DIR = path.join(process.cwd(), "data");
const CONFIG_PATH = path.join(DATA_DIR, "config.json");

export const DEFAULT_INSIGHTS_MODEL = "qwen/qwen3-coder:free";
export const DEFAULT_HOUSE_NAME = "Home";
export const DEFAULT_REALTIME_MODEL = "gpt-realtime-2.1";
export const DEFAULT_REALTIME_VOICE = "marin";
export const DEFAULT_REALTIME_IDLE_SEC = 10; // 0 = never auto-end on silence

// The onboarding password is the superadmin. Superadmin signs in with this
// reserved username; it can never be used for a standard user.
export const SUPERADMIN_USERNAME = "admin";

export type Role = "admin" | "user";

/** A user added by an admin: standard (read + execute) or admin (everything). */
interface StoredUser {
  username: string;
  passwordHash: string;
  passwordSalt: string;
  createdAt: number;
  /** Missing means a standard user (accounts made before roles existed). */
  role?: Role;
  totp?: TotpRecord;
  /** Turned off by an admin: can't sign in, and every sign-in of theirs is refused. All they saved stays. */
  disabled?: true;
}

/** Someone's authenticator app: the shared secret, the last code step used, backup code hashes. */
interface TotpRecord {
  secret: string;
  confirmedAt: number;
  lastStep?: number;
  backupCodes: string[];
}

/** A password lock an admin has placed on a room (scrypt-hashed). */
interface RoomLock {
  hash: string;
  salt: string;
  updatedAt: number;
}

interface AppConfig {
  passwordHash: string;
  passwordSalt: string;
  sessionSecret: string;
  houseName?: string;
  /** Users added by an admin. Superadmin is the top-level password. */
  users?: StoredUser[];
  /** Names of removed users whose Home Drive folder stays private (admin only). */
  driveRetired?: string[];
  /** Whose folder in the Home Drive has another name than their username: {"admin": "Joy"} (usernames in lower case). */
  driveFolders?: Record<string, string>;
  /** The super admin's authenticator app. */
  totp?: TotpRecord;
  /** When required, every password sign-in also needs an authenticator code. */
  twoFactor?: { required: boolean };
  /** Bumped to end every session at once (part of each credential stamp). */
  sessionEpoch?: number;
  /** Per-room password locks, keyed by roomId. */
  roomLocks?: Record<string, RoomLock>;
  /** Protected controls (critical — should stay on): deviceId -> control codes. */
  protectedControls?: Record<string, string[]>;
  /**
   * The single lifeline switch that powers the internet / router / hub. Either a
   * specific smart control, or `{none:true}` when the main switch is not smart.
   * Unset means the app is not fully configured and refuses to operate.
   */
  superProtected?: SuperProtected;
  /**
   * The mains power plug: an energy-monitoring plug on a grid-only socket. Its
   * readings are the house's mains supply; unreachable means the grid is out.
   * Its switch stays on like the lifeline, except the superadmin may switch it off. null/unset = none.
   */
  mains?: { deviceId: string; code: string } | null;
  /** Electricity tariff for the bill estimate (Settings > Electricity tariff). */
  tariff?: Tariff;
  /**
   * When true, the gateway turns a protected control back ON the moment it goes
   * off (physically, from SmartLife, anywhere). Superadmin toggle; default off.
   */
  autoRestoreProtected?: boolean;
  tuya?: TuyaCreds;
  openrouter?: { apiKey: string; model: string; enabled?: boolean };
  /** Which LLM the AI features use. `openrouter` (default) or a `local` model
   *  served by Ollama on the hub. The on/off switch stays `openrouter.enabled`. */
  ai?: { provider: "openrouter" | "local"; local?: { baseUrl: string; model: string } };
  /** OpenAI key + settings for the Realtime (speech-to-speech) voice mode. */
  openaiRealtime?: { apiKey: string; model?: string; voice?: string; enabled?: boolean; idleTimeoutSec?: number };
  /** House location for sunrise/sunset automation triggers. */
  location?: { lat: number; lng: number };
  /**
   * App-wide safety lock. Tripped by the gateway's LoopGuard when a switch
   * toggles too fast (runaway loop). While true, all actuation is refused until
   * an admin unlocks. `lockInfo` records which switch tripped it and when.
   */
  locked?: boolean;
  lockInfo?: { at: number; reason?: string; deviceId?: string; code?: string };
  /** Loop-guard thresholds: trip the lock if one switch toggles more than
   *  `maxToggles` times within `windowSec` seconds. Defaults 20 / 20. */
  loopGuard?: { maxToggles: number; windowSec: number };
  /** Mains voltage alerts, read live by the gateway. Defaults in DEFAULT_POWER_QUALITY. */
  powerQuality?: PowerQuality;
  /** Idle screensaver: after `idleSec` of no input, show a clock + these images,
   *  advancing to the next image every `imageSec`. */
  screensaver?: { enabled: boolean; idleSec: number; imageSec?: number; images: string[] };
  /** Apple Home (HomeKit) bridge, run by the device gateway. Off by default. */
  homekit?: { enabled: boolean };
  /** Secret for running API-enabled shortcuts via ?shortcut_token=… (unset = off). */
  shortcutToken?: string;
  /** Goodnight round: the room order to walk through, and rooms left out. */
  goodnight?: { order: string[]; skip: string[] };
}

/** Public (no secret) view of a user, for the settings UI. */
export interface PublicUser {
  username: string;
  createdAt: number;
  role: Role;
  /** Has an authenticator app set up. */
  twoFactor: boolean;
  disabled: boolean;
}

/** Result of a successful credential check. */
export interface AuthResult {
  username: string;
  role: Role;
  /** The password is right, but the account is turned off: don't sign them in. */
  disabled?: true;
}

// Always read fresh from disk. An in-memory cache risks one process/hot-reload
// overwriting the file with stale data and dropping fields (it once wiped the
// OpenRouter key). The file is tiny, so reading per request is fine.
function read(): AppConfig | null {
  let text: string;
  try {
    text = fs.readFileSync(CONFIG_PATH, "utf8");
  } catch (e) {
    // Only a missing file means "not set up". Anything else must fail: treating it as a new
    // hub would let whoever opens the app next choose the admin password.
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
  return JSON.parse(text) as AppConfig;
}

function write(config: AppConfig): void {
  writeSafe(CONFIG_PATH, JSON.stringify(config, null, 2), 0o600);
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

/** Constant-time check of a password against a stored salt+hash. */
function verifyHash(password: string, salt: string, expectedHex: string): boolean {
  const candidate = Buffer.from(hashPassword(password, salt), "hex");
  const expected = Buffer.from(expectedHex, "hex");
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function isOnboarded(): boolean {
  return Boolean(read()?.passwordHash);
}

/** Set (or reset) the admin password; generates a session secret if absent. */
export function setPassword(password: string): void {
  const existing = read();
  const salt = crypto.randomBytes(16).toString("hex");
  const config: AppConfig = {
    passwordHash: hashPassword(password, salt),
    passwordSalt: salt,
    sessionSecret:
      existing?.sessionSecret ?? crypto.randomBytes(48).toString("hex"),
    houseName: existing?.houseName,
    totp: existing?.totp,
    twoFactor: existing?.twoFactor,
    sessionEpoch: existing?.sessionEpoch,
    users: existing?.users,
    roomLocks: existing?.roomLocks,
    protectedControls: existing?.protectedControls,
    superProtected: existing?.superProtected,
    mains: existing?.mains,
    tariff: existing?.tariff,
    autoRestoreProtected: existing?.autoRestoreProtected,
    tuya: existing?.tuya,
    openrouter: existing?.openrouter,
    openaiRealtime: existing?.openaiRealtime,
    location: existing?.location,
    locked: existing?.locked,
    lockInfo: existing?.lockInfo,
    loopGuard: existing?.loopGuard,
    powerQuality: existing?.powerQuality,
    screensaver: existing?.screensaver,
    homekit: existing?.homekit,
    shortcutToken: existing?.shortcutToken,
    goodnight: existing?.goodnight,
    ai: existing?.ai,
  };
  write(config);
}

export function getHouseName(): string {
  return read()?.houseName?.trim() || DEFAULT_HOUSE_NAME;
}

export function setHouseName(name: string): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  write({ ...config, houseName: name.trim() || DEFAULT_HOUSE_NAME });
}

/** House location (lat/lng) for sunrise/sunset automation triggers, or null. */
export function getLatLng(): { lat: number; lng: number } | null {
  const loc = read()?.location;
  if (!loc || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lng)) return null;
  return { lat: loc.lat, lng: loc.lng };
}

/** Set or clear the house location. Pass null to clear. */
export function setLatLng(loc: { lat: number; lng: number } | null): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  if (loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lng)) {
    write({ ...config, location: { lat: loc.lat, lng: loc.lng } });
  } else {
    const { location: _drop, ...rest } = config;
    write(rest);
  }
}

/** Verify the superadmin (onboarding) password. */
export function verifyPassword(password: string): boolean {
  const config = read();
  if (!config) return false;
  return verifyHash(password, config.passwordSalt, config.passwordHash);
}

// ── Users ────────────────────────────────────────────────────────────────────

/**
 * Check a username + password against the superadmin and the user list.
 * Returns the matched identity + role, or null if the credentials are wrong.
 */
export function authenticate(username: string, password: string): AuthResult | null {
  const config = read();
  if (!config) return null;
  const name = username.trim();

  // Superadmin: the onboarding password, signed in as the reserved username.
  if (name.toLowerCase() === SUPERADMIN_USERNAME) {
    return verifyHash(password, config.passwordSalt, config.passwordHash)
      ? { username: SUPERADMIN_USERNAME, role: "admin" }
      : null;
  }

  const user = (config.users ?? []).find(
    (u) => u.username.toLowerCase() === name.toLowerCase(),
  );
  if (!user) return null;
  return verifyHash(password, user.passwordSalt, user.passwordHash)
    ? { username: user.username, role: user.role === "admin" ? "admin" : "user", ...(user.disabled ? { disabled: true as const } : {}) }
    : null;
}

/**
 * Who a session belongs to right now: the account's current role (read live, so a
 * role change applies on the next request without signing anyone out) and its
 * credential stamp, or null if the account no longer exists or is turned off. The stamp is a
 * non-reversible fingerprint of the password hash, plus the session epoch and the
 * authenticator secret when those exist; it is embedded in the session token and
 * re-checked on every request, so changing the password, resetting someone's
 * authenticator or bumping the epoch ends the matching sessions. Accounts without
 * either keep exactly the stamp they had before.
 */
export function currentIdentity(username: string): { username: string; role: Role; stamp: string } | null {
  const config = read();
  if (!config) return null;
  const name = username.toLowerCase();
  let identity: { username: string; role: Role; hash: string; totp?: TotpRecord } | null = null;
  if (name === SUPERADMIN_USERNAME) {
    identity = { username: SUPERADMIN_USERNAME, role: "admin", hash: config.passwordHash, totp: config.totp };
  } else {
    const user = (config.users ?? []).find((u) => u.username.toLowerCase() === name);
    if (user && !user.disabled) identity = { username: user.username, role: user.role === "admin" ? "admin" : "user", hash: user.passwordHash, totp: user.totp };
  }
  if (!identity?.hash) return null;
  const parts = [identity.hash];
  if (config.sessionEpoch) parts.push(String(config.sessionEpoch));
  if (identity.totp) parts.push(identity.totp.secret);
  const stamp = crypto.createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 16);
  return { username: identity.username, role: identity.role, stamp };
}

export function listUsers(): PublicUser[] {
  return (read()?.users ?? [])
    .map((u) => ({
      username: u.username,
      createdAt: u.createdAt,
      role: (u.role === "admin" ? "admin" : "user") as Role,
      twoFactor: Boolean(u.totp),
      disabled: u.disabled === true,
    }))
    .sort((a, b) => a.username.localeCompare(b.username));
}

const USERNAME_RE = /^[a-zA-Z0-9._-]{2,32}$/;

/** Create a user (standard unless `role` says admin). Throws with a user-facing message on bad input. */
export function addUser(username: string, password: string, role: Role = "user"): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  const name = username.trim();
  if (!USERNAME_RE.test(name)) {
    throw new Error(
      "Username must be 2–32 characters: letters, numbers, dot, dash or underscore",
    );
  }
  if (name.toLowerCase() === SUPERADMIN_USERNAME || name.toLowerCase() === "house") {
    throw new Error(`"${name}" is reserved`);
  }
  if (password.length < 6) {
    throw new Error("Password must be at least 6 characters");
  }
  const users = config.users ?? [];
  if (users.some((u) => u.username.toLowerCase() === name.toLowerCase())) {
    throw new Error("That username already exists");
  }
  if (Object.entries(config.driveFolders ?? {}).some(([who, f]) => who !== name.toLowerCase() && f.toLowerCase() === name.toLowerCase())) {
    throw new Error("Someone's Drive folder already has that name");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  users.push({
    username: name,
    passwordHash: hashPassword(password, salt),
    passwordSalt: salt,
    createdAt: Date.now(),
    ...(role === "admin" ? { role } : {}),
  });
  // The name comes back with its old Drive folder (shares were dropped on removal).
  const driveRetired = (config.driveRetired ?? []).filter((n) => n.toLowerCase() !== name.toLowerCase());
  write({ ...config, users, driveRetired });
}

/** Refuses changes to the super admin, and to yourself. */
function checkTarget(username: string, by: string | undefined, self: string): void {
  if (username.trim().toLowerCase() === SUPERADMIN_USERNAME) {
    throw new Error("The super admin account can't be changed here");
  }
  if (by && by.toLowerCase() === username.trim().toLowerCase()) throw new Error(self);
}

/** Remove a user by username (`by`: who is asking). No-op if they don't exist. */
export function removeUser(username: string, by?: string): void {
  checkTarget(username, by, "You can't delete yourself");
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  const users = (config.users ?? []).filter(
    (u) => u.username.toLowerCase() !== username.trim().toLowerCase(),
  );
  const gone = (config.users ?? []).find((u) => !users.includes(u));
  // Their Drive folder stays theirs (private, admin only) instead of turning into a house folder.
  const driveRetired = gone ? [...(config.driveRetired ?? []), gone.username] : config.driveRetired;
  write({ ...config, users, ...(driveRetired ? { driveRetired } : {}) });
}

/** The name of this person's folder in the Home Drive. */
export const driveFolder = (username: string): string => read()?.driveFolders?.[username.toLowerCase()] ?? username;

/** Removed users whose Drive folders stay private. */
export function getDriveRetired(): string[] {
  return read()?.driveRetired ?? [];
}

/** Reset an existing user's password. */
export function setUserPassword(username: string, password: string): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  if (password.length < 6) {
    throw new Error("Password must be at least 6 characters");
  }
  const users = config.users ?? [];
  const user = users.find(
    (u) => u.username.toLowerCase() === username.trim().toLowerCase(),
  );
  if (!user) throw new Error("User not found");
  const salt = crypto.randomBytes(16).toString("hex");
  user.passwordSalt = salt;
  user.passwordHash = hashPassword(password, salt);
  write({ ...config, users });
}

/** Make a user standard or admin (`by`: who is asking; not yourself, not the super admin). */
export function setUserRole(username: string, role: Role, by?: string): void {
  checkTarget(username, by, "You can't change your own role");
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  const users = config.users ?? [];
  const user = users.find((u) => u.username.toLowerCase() === username.trim().toLowerCase());
  if (!user) throw new Error("User not found");
  if (role === "admin") user.role = "admin";
  else delete user.role;
  write({ ...config, users });
}

/** Turn a user off or on again (`by`: who is asking; not yourself, not the super admin). */
export function setUserDisabled(username: string, disabled: boolean, by?: string): void {
  checkTarget(username, by, "You can't turn yourself off");
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  const users = config.users ?? [];
  const user = users.find((u) => u.username.toLowerCase() === username.trim().toLowerCase());
  if (!user) throw new Error("User not found");
  if (disabled) user.disabled = true;
  else delete user.disabled;
  write({ ...config, users });
}

// ── Two-factor sign-in ───────────────────────────────────────────────────────

export function getTwoFactorRequired(): boolean {
  return read()?.twoFactor?.required === true;
}

export function setTwoFactorRequired(required: boolean): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  write({ ...config, twoFactor: { required } });
}

/** Ends every session (each stamp includes the epoch). */
export function bumpSessionEpoch(): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  write({ ...config, sessionEpoch: (config.sessionEpoch ?? 0) + 1 });
}

/** Runs `change` on someone's authenticator slot and saves; returns its result. */
function withTotp<T>(username: string, change: (holder: { totp?: TotpRecord }) => T): T {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  const name = username.toLowerCase();
  const holder: { totp?: TotpRecord } | undefined =
    name === SUPERADMIN_USERNAME ? config : (config.users ?? []).find((u) => u.username.toLowerCase() === name);
  if (!holder) throw new Error("User not found");
  const result = change(holder);
  if (!holder.totp) delete holder.totp;
  write(config);
  return result;
}

/** Someone's authenticator, without the secret's backup hashes. Null when not set up. */
export function getTotp(username: string): { secret: string; lastStep?: number; backupLeft: number } | null {
  const config = read();
  const name = username.toLowerCase();
  const totp = name === SUPERADMIN_USERNAME
    ? config?.totp
    : config?.users?.find((u) => u.username.toLowerCase() === name)?.totp;
  return totp ? { secret: totp.secret, lastStep: totp.lastStep, backupLeft: totp.backupCodes.length } : null;
}

/** Saves a confirmed authenticator (replacing any old one) and its backup code hashes. */
export function setTotp(username: string, secret: string, backupHashes: string[]): void {
  withTotp(username, (h) => { h.totp = { secret, confirmedAt: Date.now(), backupCodes: backupHashes }; });
}

/** Removes someone's authenticator; they set it up again at the next sign-in. */
export function clearTotp(username: string): void {
  withTotp(username, (h) => { h.totp = undefined; });
}

/** An admin resetting someone else's authenticator (not yours, not the super admin's). */
export function resetTotp(username: string, by: string): void {
  checkTarget(username, by, "Set up a new authenticator from Settings > Security instead");
  clearTotp(username);
}

/** Remembers the code step just used, so it can't be used again. */
export function useTotpStep(username: string, step: number): void {
  withTotp(username, (h) => { if (h.totp) h.totp.lastStep = step; });
}

/** Uses up a backup code by its hash. True when it was valid (and is now spent). */
export function useBackupCode(username: string, hash: string): boolean {
  return withTotp(username, (h) => {
    const i = h.totp?.backupCodes.indexOf(hash) ?? -1;
    if (i < 0 || !h.totp) return false;
    h.totp.backupCodes.splice(i, 1);
    return true;
  });
}

// ── Room locks ───────────────────────────────────────────────────────────────

export function isRoomLocked(roomId: string): boolean {
  return Boolean(read()?.roomLocks?.[roomId]);
}

/** Room ids that currently have a password lock. */
export function listLockedRoomIds(): string[] {
  return Object.keys(read()?.roomLocks ?? {});
}

/** Set or change a room's lock password (admin). Min 4 chars. */
export function setRoomLock(roomId: string, password: string): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  if (password.length < 4) {
    throw new Error("Room password must be at least 4 characters");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const roomLocks = { ...(config.roomLocks ?? {}) };
  roomLocks[roomId] = {
    hash: hashPassword(password, salt),
    salt,
    updatedAt: Date.now(),
  };
  write({ ...config, roomLocks });
}

/** Remove a room's lock entirely (admin). */
export function removeRoomLock(roomId: string): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  if (!config.roomLocks?.[roomId]) return;
  const roomLocks = { ...config.roomLocks };
  delete roomLocks[roomId];
  write({ ...config, roomLocks });
}

export function verifyRoomPassword(roomId: string, password: string): boolean {
  const lock = read()?.roomLocks?.[roomId];
  if (!lock) return false;
  return verifyHash(password, lock.salt, lock.hash);
}

/**
 * Fingerprint of a room lock's current hash, or null if the room isn't locked.
 * Embedded in a session's unlock token so changing the room password (new hash)
 * invalidates everyone's unlock.
 */
export function getRoomLockStamp(roomId: string): string | null {
  const lock = read()?.roomLocks?.[roomId];
  if (!lock) return null;
  return crypto.createHash("sha256").update(lock.hash).digest("hex").slice(0, 16);
}

// ── Protected controls ──────────────────────────────────────────────────────

export function isControlProtected(deviceId: string, code: string): boolean {
  return (read()?.protectedControls?.[deviceId] ?? []).includes(code);
}

/** Protected control codes for one device. */
export function protectedControlsFor(deviceId: string): string[] {
  return read()?.protectedControls?.[deviceId] ?? [];
}

/** Flat list of every protected control across all devices. */
export function listProtectedControls(): { deviceId: string; code: string }[] {
  const map = read()?.protectedControls ?? {};
  const out: { deviceId: string; code: string }[] = [];
  for (const [deviceId, codes] of Object.entries(map)) {
    for (const code of codes) out.push({ deviceId, code });
  }
  return out;
}

// ── Super-protected switch (the lifeline that powers internet / router) ──────

/** The configured lifeline switch, or null when it has not been set yet. */
export function getSuperProtected(): SuperProtected | null {
  const sp = read()?.superProtected;
  if (!sp) return null;
  if ((sp as { none?: boolean }).none === true) return { none: true };
  const s = sp as { deviceId?: string; code?: string };
  if (s.deviceId && s.code) return { deviceId: s.deviceId, code: s.code };
  return null;
}

/** True once an admin has either chosen a switch or declared it non-smart. */
export function isSuperProtectedConfigured(): boolean {
  return getSuperProtected() !== null;
}

/** True if this control stays on: the lifeline switch or the mains plug's switch (see isMainsControl). */
export function isSuperProtectedControl(deviceId: string, code: string): boolean {
  const sp = getSuperProtected();
  const mains = getMains();
  return (
    Boolean(sp && "deviceId" in sp && sp.deviceId === deviceId && sp.code === code) ||
    Boolean(mains && mains.deviceId === deviceId && mains.code === code)
  );
}

// ── Electricity tariff ─────────────────────────────────────────────────────

/** The saved tariff, if an admin has set one (lib/energy.ts fills in the defaults). */
export function getSavedTariff(): Partial<Tariff> | undefined {
  return read()?.tariff;
}

export function setTariff(t: Tariff): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  write({ ...config, tariff: t });
}

// ── Mains power plug ───────────────────────────────────────────────────────

/** True if this control is the mains plug's switch. */
export function isMainsControl(deviceId: string, code: string): boolean {
  const m = getMains();
  return Boolean(m && m.deviceId === deviceId && m.code === code);
}

/** The chosen mains power plug's switch, or null when none is set. */
export function getMains(): { deviceId: string; code: string } | null {
  const m = read()?.mains;
  return m && m.deviceId && m.code ? { deviceId: m.deviceId, code: m.code } : null;
}

/**
 * Choose (or clear, with null) the mains power plug. Like the lifeline, the
 * switch also joins the protected set; clearing leaves it protected.
 */
export function setMains(value: { deviceId: string; code: string } | null): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  if (!value) {
    write({ ...config, mains: null });
    return;
  }
  const map = { ...(config.protectedControls ?? {}) };
  map[value.deviceId] = [...new Set([...(map[value.deviceId] ?? []), value.code])];
  write({ ...config, mains: { deviceId: value.deviceId, code: value.code }, protectedControls: map });
}

/**
 * Set the lifeline switch. A device selection is also added to the protected set
 * so it inherits all protected behaviour (excluded from counts, never actuated
 * by automations, skipped by master-off, popup when off). `{none:true}` records
 * that the main switch is not smart and simply satisfies the setup gate.
 */
export function setSuperProtected(value: SuperProtected): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  if ("none" in value) {
    write({ ...config, superProtected: { none: true } });
    return;
  }
  const map = { ...(config.protectedControls ?? {}) };
  const set = new Set(map[value.deviceId] ?? []);
  set.add(value.code);
  map[value.deviceId] = [...set];
  write({
    ...config,
    superProtected: { deviceId: value.deviceId, code: value.code },
    protectedControls: map,
  });
}

/** Whether the gateway auto-restores protected controls when they go off. */
export function getAutoRestoreProtected(): boolean {
  return read()?.autoRestoreProtected === true;
}

/** Enable/disable auto-restore of protected controls (superadmin). */
export function setAutoRestoreProtected(enabled: boolean): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  write({ ...config, autoRestoreProtected: enabled });
}

// ── App-wide safety lock (loop-protection kill switch) ───────────────────────

/** Is the app currently LOCKED (all actuation refused)? */
export function isAppLocked(): boolean {
  return read()?.locked === true;
}

/** The lock reason/metadata, or null when unlocked. */
export function getLockInfo(): AppConfig["lockInfo"] | null {
  const cfg = read();
  return cfg?.locked ? cfg.lockInfo ?? { at: Date.now() } : null;
}

/** Set or clear the app lock. Passing false clears the lock and its info. */
export function setAppLocked(locked: boolean, info?: AppConfig["lockInfo"]): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  if (locked) write({ ...config, locked: true, lockInfo: info ?? { at: Date.now() } });
  else {
    const { locked: _l, lockInfo: _i, ...rest } = config;
    write(rest);
  }
}

export const DEFAULT_LOOP_MAX_TOGGLES = 20;
export const DEFAULT_LOOP_WINDOW_SEC = 20;

/** Loop-guard thresholds (with defaults). */
export function getLoopGuard(): { maxToggles: number; windowSec: number } {
  const lg = read()?.loopGuard;
  const maxToggles = Number.isFinite(lg?.maxToggles) && (lg?.maxToggles ?? 0) > 0 ? lg!.maxToggles : DEFAULT_LOOP_MAX_TOGGLES;
  const windowSec = Number.isFinite(lg?.windowSec) && (lg?.windowSec ?? 0) > 0 ? lg!.windowSec : DEFAULT_LOOP_WINDOW_SEC;
  return { maxToggles, windowSec };
}

/** Update loop-guard thresholds (superadmin); clamps to sane ranges. */
export function setLoopGuard(maxToggles: number, windowSec: number): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  const clamped = {
    maxToggles: Math.max(2, Math.min(1000, Math.round(maxToggles))),
    windowSec: Math.max(2, Math.min(3600, Math.round(windowSec))),
  };
  write({ ...config, loopGuard: clamped });
}

// ── Power quality ────────────────────────────────────────────────────────────

/** Low below lowV or high above highV for minSec seconds; a sag is a sudden drop of sagV. */
export type PowerQuality = { lowV: number; highV: number; minSec: number; sagV: number };
export const DEFAULT_POWER_QUALITY: PowerQuality = { lowV: 200, highV: 250, minSec: 10, sagV: 20 };

export function getPowerQuality(): PowerQuality {
  return { ...DEFAULT_POWER_QUALITY, ...(read()?.powerQuality ?? {}) };
}

/** Save voltage thresholds (the API validates them first). */
export function setPowerQuality(pq: PowerQuality): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  write({ ...config, powerQuality: pq });
}

// ── Apple Home (HomeKit) bridge ──────────────────────────────────────────────

/** Whether the gateway should publish the Apple Home bridge. */
export function isHomekitEnabled(): boolean {
  return read()?.homekit?.enabled === true;
}

/** Turn the Apple Home bridge on/off (superadmin). The gateway watches config.json. */
export function setHomekitEnabled(enabled: boolean): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  write({ ...config, homekit: { enabled } });
}

// ── Shortcut API token ───────────────────────────────────────────────────────

/** The token API-enabled shortcuts accept in ?shortcut_token=…, or null if unset. */
export function getShortcutToken(): string | null {
  const t = read()?.shortcutToken;
  return typeof t === "string" && t.length >= 16 ? t : null;
}

/** Make a new random token (old shortcut URLs stop working). Returns it. */
export function regenerateShortcutToken(): string {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  const token = crypto.randomBytes(24).toString("base64url");
  write({ ...config, shortcutToken: token });
  return token;
}

/** Remove the token, which turns off running shortcuts by URL entirely. */
export function clearShortcutToken(): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  const { shortcutToken: _drop, ...rest } = config;
  write(rest);
}

/** Constant-time check of a presented token. */
export function verifyShortcutToken(presented: string): boolean {
  const expected = getShortcutToken();
  if (!expected || !presented) return false;
  const a = Buffer.from(presented);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ── Goodnight round ──────────────────────────────────────────────────────────

/** Room order for the Goodnight round, plus rooms left out of it. */
export function getGoodnight(): { order: string[]; skip: string[] } {
  const g = read()?.goodnight;
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  return { order: ids(g?.order), skip: ids(g?.skip) };
}

export function setGoodnight(order: string[], skip: string[]): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  write({ ...config, goodnight: { order: [...new Set(order)], skip: [...new Set(skip)] } });
}

// ── Screensaver ──────────────────────────────────────────────────────────────

export const DEFAULT_SCREENSAVER_IDLE_SEC = 120;
export const DEFAULT_SCREENSAVER_IMAGE_SEC = 12;

/** Screensaver settings (with defaults). `images` are stored file ids. */
export function getScreensaver(): { enabled: boolean; idleSec: number; imageSec: number; images: string[] } {
  const s = read()?.screensaver;
  return {
    enabled: s?.enabled === true,
    idleSec: Number.isFinite(s?.idleSec) && (s?.idleSec ?? 0) >= 10 ? s!.idleSec : DEFAULT_SCREENSAVER_IDLE_SEC,
    imageSec: Number.isFinite(s?.imageSec) && (s?.imageSec ?? 0) >= 2 ? s!.imageSec! : DEFAULT_SCREENSAVER_IMAGE_SEC,
    images: Array.isArray(s?.images) ? s!.images : [],
  };
}

/** Update the enabled flag / idle seconds / seconds-per-image (superadmin). */
export function setScreensaver(patch: { enabled?: boolean; idleSec?: number; imageSec?: number }): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  const cur = getScreensaver();
  write({
    ...config,
    screensaver: {
      enabled: typeof patch.enabled === "boolean" ? patch.enabled : cur.enabled,
      idleSec:
        typeof patch.idleSec === "number" && Number.isFinite(patch.idleSec)
          ? Math.max(10, Math.min(3600, Math.round(patch.idleSec)))
          : cur.idleSec,
      imageSec:
        typeof patch.imageSec === "number" && Number.isFinite(patch.imageSec)
          ? Math.max(2, Math.min(600, Math.round(patch.imageSec)))
          : cur.imageSec,
      images: cur.images,
    },
  });
}

/** Add/remove a screensaver image id (superadmin). */
export function updateScreensaverImages(mutate: (ids: string[]) => string[]): string[] {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  const cur = getScreensaver();
  const images = mutate([...cur.images]);
  write({ ...config, screensaver: { enabled: cur.enabled, idleSec: cur.idleSec, imageSec: cur.imageSec, images } });
  return images;
}

/** Mark or unmark a single control as protected (admin). */
export function setControlProtected(
  deviceId: string,
  code: string,
  isProtected: boolean,
): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  const map = { ...(config.protectedControls ?? {}) };
  const set = new Set(map[deviceId] ?? []);
  if (isProtected) set.add(code);
  else set.delete(code);
  if (set.size) map[deviceId] = [...set];
  else delete map[deviceId];
  write({ ...config, protectedControls: map });
}

export function getSessionSecret(): string {
  const secret = read()?.sessionSecret;
  if (!secret) throw new Error("App is not onboarded yet");
  return secret;
}

export function getTuyaCreds(): TuyaCreds | null {
  return read()?.tuya ?? null;
}

export function setTuyaCreds(creds: TuyaCreds): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  write({ ...config, tuya: creds });
}

export const DEFAULT_LOCAL_LLM_URL = "http://127.0.0.1:11434";
export const DEFAULT_LOCAL_LLM_MODEL = "qwen3:1.7b";

export type AiProvider = "openrouter" | "local";

/** The LLM every AI feature talks to, or null when AI is off / not set up. */
export type LlmConfig =
  | { provider: "openrouter"; apiKey: string; model: string }
  | { provider: "local"; baseUrl: string; model: string };

function localLlm(config: AppConfig | null): { baseUrl: string; model: string } {
  const l = config?.ai?.local;
  return { baseUrl: l?.baseUrl || DEFAULT_LOCAL_LLM_URL, model: l?.model || DEFAULT_LOCAL_LLM_MODEL };
}

/**
 * The configured LLM for all AI features (Insights, the Assistant). Returns null
 * when AI features are switched off, or OpenRouter is chosen without a key, so
 * every AI consumer is turned off by the same check.
 */
export function getLlm(): LlmConfig | null {
  const config = read();
  if (config?.openrouter?.enabled === false) return null;
  if (config?.ai?.provider === "local") return { provider: "local", ...localLlm(config) };
  const o = config?.openrouter;
  if (!o?.apiKey) return null;
  return { provider: "openrouter", apiKey: o.apiKey, model: o.model || DEFAULT_INSIGHTS_MODEL };
}

/** True if AI features are usable (on, and the chosen provider is set up). */
export function isAiEnabled(): boolean {
  return getLlm() !== null;
}

/** Non-secret view for the settings UI. */
export function getAiStatus(): {
  provider: AiProvider;
  hasKey: boolean;
  /** The chosen provider has what it needs (a key for OpenRouter; always for local). */
  configured: boolean;
  enabled: boolean;
  available: boolean;
  /** Model the AI features use right now. */
  model: string;
  openrouterModel: string;
  local: { baseUrl: string; model: string };
} {
  const config = read();
  const o = config?.openrouter;
  const provider: AiProvider = config?.ai?.provider === "local" ? "local" : "openrouter";
  const hasKey = Boolean(o?.apiKey);
  const enabled = o?.enabled !== false; // default on
  const local = localLlm(config);
  const configured = provider === "local" || hasKey;
  const openrouterModel = o?.model || DEFAULT_INSIGHTS_MODEL;
  return {
    provider,
    hasKey,
    configured,
    enabled,
    available: configured && enabled,
    model: provider === "local" ? local.model : openrouterModel,
    openrouterModel,
    local,
  };
}

/** Choose the LLM provider and/or set the local model server + model. */
export function setAiProvider(opts: { provider?: AiProvider; localBaseUrl?: string; localModel?: string }): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  const prev = localLlm(config);
  write({
    ...config,
    ai: {
      provider: opts.provider ?? (config.ai?.provider === "local" ? "local" : "openrouter"),
      local: {
        baseUrl: (opts.localBaseUrl && opts.localBaseUrl.trim().replace(/\/+$/, "")) || prev.baseUrl,
        model: (opts.localModel && opts.localModel.trim()) || prev.model,
      },
    },
  });
}

export function setOpenRouter(opts: {
  apiKey?: string;
  model?: string;
  enabled?: boolean;
}): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  const prev = config.openrouter ?? { apiKey: "", model: DEFAULT_INSIGHTS_MODEL };
  write({
    ...config,
    openrouter: {
      // empty/undefined apiKey keeps the existing one
      apiKey: opts.apiKey ? opts.apiKey.trim() : prev.apiKey,
      model: (opts.model && opts.model.trim()) || prev.model || DEFAULT_INSIGHTS_MODEL,
      enabled: opts.enabled !== undefined ? opts.enabled : prev.enabled,
    },
  });
}

// ── Realtime voice (OpenAI) ──────────────────────────────────────────────────

/**
 * OpenAI shuts down gpt-realtime and gpt-realtime-mini (and their dated
 * snapshots) on 20 Jan 2027; a saved choice of either moves to its 2.1
 * replacement, at the same price. Any other model name is kept as typed.
 */
export function upgradeRealtimeModel(model: string | undefined): string {
  const m = (model ?? "").trim();
  if (!m) return DEFAULT_REALTIME_MODEL;
  if (m === "gpt-realtime-mini" || /^gpt-realtime-mini-\d{4}-\d{2}-\d{2}$/.test(m)) return "gpt-realtime-2.1-mini";
  if (m === "gpt-realtime" || /^gpt-realtime-\d{4}-\d{2}-\d{2}$/.test(m)) return DEFAULT_REALTIME_MODEL;
  return m;
}


/**
 * OpenAI key + model/voice for the Realtime voice mode. Returns null when there
 * is no key OR the admin disabled it — so the voice feature turns off cleanly.
 */
export function getOpenaiRealtime(): { apiKey: string; model: string; voice: string; idleTimeoutSec: number } | null {
  const o = read()?.openaiRealtime;
  if (!o?.apiKey || o.enabled === false) return null;
  return {
    apiKey: o.apiKey,
    model: upgradeRealtimeModel(o.model),
    voice: o.voice || DEFAULT_REALTIME_VOICE,
    idleTimeoutSec: typeof o.idleTimeoutSec === "number" ? o.idleTimeoutSec : DEFAULT_REALTIME_IDLE_SEC,
  };
}

/** The saved OpenAI key, even while voice mode is switched off (for voice samples). */
export function getRealtimeApiKey(): string | null {
  return read()?.openaiRealtime?.apiKey || null;
}

/** True if Realtime voice is usable (key present AND enabled). */
export function isRealtimeVoiceEnabled(): boolean {
  const o = read()?.openaiRealtime;
  return Boolean(o?.apiKey) && o?.enabled !== false;
}

/** Non-secret view for the settings UI. */
export function getRealtimeVoiceStatus(): {
  hasKey: boolean;
  enabled: boolean;
  available: boolean;
  model: string;
  voice: string;
  idleTimeoutSec: number;
} {
  const o = read()?.openaiRealtime;
  const hasKey = Boolean(o?.apiKey);
  const enabled = o?.enabled !== false; // default on
  return {
    hasKey,
    enabled,
    available: hasKey && enabled,
    model: upgradeRealtimeModel(o?.model),
    voice: o?.voice || DEFAULT_REALTIME_VOICE,
    idleTimeoutSec: typeof o?.idleTimeoutSec === "number" ? o.idleTimeoutSec : DEFAULT_REALTIME_IDLE_SEC,
  };
}

export function setOpenaiRealtime(opts: {
  apiKey?: string;
  model?: string;
  voice?: string;
  enabled?: boolean;
  idleTimeoutSec?: number;
}): void {
  const config = read();
  if (!config) throw new Error("App is not onboarded yet");
  const prev = config.openaiRealtime ?? { apiKey: "" };
  // 0 = end after each reply; N>0 = end after N seconds of silence. Clamp sane.
  const idle =
    typeof opts.idleTimeoutSec === "number" && Number.isFinite(opts.idleTimeoutSec)
      ? Math.max(0, Math.min(3600, Math.round(opts.idleTimeoutSec)))
      : prev.idleTimeoutSec;
  write({
    ...config,
    openaiRealtime: {
      // empty/undefined apiKey keeps the existing one
      apiKey: opts.apiKey ? opts.apiKey.trim() : prev.apiKey,
      model: upgradeRealtimeModel((opts.model && opts.model.trim()) || prev.model),
      voice: (opts.voice && opts.voice.trim()) || prev.voice || DEFAULT_REALTIME_VOICE,
      enabled: opts.enabled !== undefined ? opts.enabled : prev.enabled,
      idleTimeoutSec: idle,
    },
  });
}

/** Non-secret view of credentials for the settings UI. */
export function getCredsStatus(): { hasCreds: boolean; accessId?: string; baseUrl?: string } {
  const t = read()?.tuya;
  if (!t) return { hasCreds: false };
  return { hasCreds: true, accessId: t.accessId, baseUrl: t.baseUrl };
}
