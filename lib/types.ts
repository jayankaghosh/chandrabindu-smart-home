// Shared types for the dashboard <-> backend contract.

export interface TuyaCreds {
  accessId: string;
  accessSecret: string;
  baseUrl: string;
}

/** A controllable function (action) of a device, with its local dp id. */
export interface CatalogFunction {
  code: string;
  /** Tuya local datapoint id used by tuyapi (e.g. 101). */
  dpId: number;
  /** "Boolean" | "Enum" | "Integer" | "String". */
  type: string;
  /** Display label — your custom name from the app, else the code. */
  name: string;
  range?: string[];
  min?: number;
  max?: number;
  step?: number;
  /** Tuya integer scale: real value = raw / 10^scale. */
  scale?: number;
  unit?: string;
}

/** A device as captured from the last cloud sync (held locally). */
export interface CatalogDevice {
  id: string;
  /** Local key for tuyapi LAN control (secret — stays on disk only). */
  key: string;
  /** Detected/assumed local protocol version, e.g. "3.4". */
  version: string;
  category: string;
  cloudName: string;
  cloudRoomId?: string;
  /** Known LAN IP (from a scan or manual entry) — skips UDP discovery. */
  ip?: string;
  /** Last-known online flag from the cloud at sync time. */
  online: boolean;
  /** True for devices added by hand (not from a cloud sync). */
  manual?: boolean;
  functions: CatalogFunction[];
}

export interface CatalogRoom {
  id: string;
  name: string;
}

export interface Catalog {
  syncedAt: number;
  rooms: CatalogRoom[];
  devices: CatalogDevice[];
}

/** Local-only edits that survive a re-sync. */
export interface Overrides {
  /** deviceId -> roomId */
  deviceRoom: Record<string, string>;
  /** deviceId -> custom display name */
  deviceName: Record<string, string>;
  /** roomId -> custom room name */
  roomName: Record<string, string>;
  /** deviceId -> { control code -> custom label } */
  controlName: Record<string, Record<string, string>>;
  /** Locally-created rooms not present in the cloud. */
  extraRooms: CatalogRoom[];
}

// ── Shapes sent to the browser ──────────────────────────────────────────────

export interface UiDevice {
  id: string;
  name: string;
  category: string;
  online: boolean;
  roomId: string;
  /** True for Bluetooth-only devices, which can't be controlled over the LAN. */
  bluetooth?: boolean;
  /** A one-outlet smart plug: shown as one plug card, not a panel of switches. */
  plug?: boolean;
  /** The chosen mains power plug. */
  mains?: boolean;
  functions: DeviceFunction[];
}

export interface Room {
  id: string;
  name: string;
  devices: UiDevice[];
  /** True if an admin has set a password lock on this room. */
  locked?: boolean;
  /** True if this room is accessible to the current session (not locked, or unlocked). */
  unlocked?: boolean;
}

/** Function shape exposed to the UI (no dp id / key). */
export interface DeviceFunction {
  code: string;
  name: string;
  type: string;
  range?: string[];
  min?: number;
  max?: number;
  step?: number;
  scale?: number;
  unit?: string;
  /** Admin-marked critical control — never auto-toggled, control restricted. */
  protected?: boolean;
  /** The single "super-protected" lifeline switch (powers the router / LAN).
   *  Cannot be turned off by anyone; shown but locked in the UI. */
  superProtected?: boolean;
}

/**
 * The single lifeline switch that powers the internet, router and hub. Turning
 * it off kills the whole system. It is either a specific smart control, or a
 * flag that the main switch is a dumb (non-smart) switch that cannot be managed
 * here. When unset (null), the app refuses to operate until an admin sets it.
 */
export type SuperProtected = { deviceId: string; code: string } | { none: true };

export interface DeviceStatus {
  code: string;
  value: unknown;
}

export interface CommandRequest {
  code: string;
  value: unknown;
}

// ── Routines (scenes) ───────────────────────────────────────────────────────
export interface RoutineAction {
  deviceId: string;
  code: string;
  value: unknown;
  /** Wait this many milliseconds before running this action (default 0). */
  delayMs?: number;
}

export interface Routine {
  id: string;
  name: string;
  actions: RoutineAction[];
}

/** A routine action with resolved display labels, for the UI. */
export interface EnrichedRoutineAction extends RoutineAction {
  roomName: string;
  deviceName: string;
  controlName: string;
  type?: string;
  valueLabel: string;
}

export interface EnrichedRoutine {
  id: string;
  name: string;
  actions: EnrichedRoutineAction[];
}

// ── Insights ────────────────────────────────────────────────────────────────
export interface InsightSection {
  /** Icon keyword: activity | device | room | clock | alert | suggestion | energy | info */
  icon: string;
  title: string;
  bullets: string[];
}

/** A concrete action the user can one-click turn into a routine. */
export interface RecommendedAction {
  deviceId: string;
  code: string;
  value: unknown;
  deviceName: string;
  controlName: string;
  valueLabel: string;
}

export interface RecommendedRoutine {
  name: string;
  description?: string;
  actions: RecommendedAction[];
}

export interface InsightReport {
  headline: string;
  sections: InsightSection[];
  /** Actionable routine suggestions, validated against the catalog. */
  recommendedRoutines?: RecommendedRoutine[];
}

// ── Automations (event-driven rules) ─────────────────────────────────────────
// Device-state conditions are evaluated by the device gateway on each real-time
// state change (edge-triggered). Time-of-day and sun conditions are *triggers*
// evaluated by the app's 30s scheduler (lib/automationScheduler.ts); an
// automation with any trigger is owned solely by the scheduler, which reads a
// rule as "WHEN a trigger fires, IF the device guards pass, THEN run actions".

/** A device control equals a value — a guard (the "IF"). */
export interface DeviceCondition {
  type?: "device";
  deviceId: string;
  code: string;
  value: unknown; // boolean for switches, string for fan/enum, number for integer
}

/** Fires once a day at a wall-clock time — a trigger (the "WHEN"). */
export interface TimeCondition {
  type: "time";
  time: string; // "HH:MM", 24-hour, local hub time
}

/** Fires at sunrise/sunset (± offset minutes) — a trigger (the "WHEN"). */
export interface SunCondition {
  type: "sun";
  event: "sunrise" | "sunset";
  offsetMin?: number; // negative = before, positive = after
}

export type AutomationCondition = DeviceCondition | TimeCondition | SunCondition;

/** True for the trigger condition types owned by the app scheduler. */
export function isTriggerCondition(c: AutomationCondition): c is TimeCondition | SunCondition {
  return c.type === "time" || c.type === "sun";
}

/** One THEN action: set a device control to a value. */
export interface DeviceAction {
  type?: "device";
  deviceId: string;
  code: string;
  value: unknown;
}

/** One THEN action: run a saved routine (its actions run in order). */
export interface RunRoutineAction {
  type: "routine";
  routineId: string;
}

export type AutomationAction = DeviceAction | RunRoutineAction;

/** True for the run-routine automation action type. */
export function isRoutineAction(a: AutomationAction): a is RunRoutineAction {
  return (a as RunRoutineAction).type === "routine";
}

// ── Switch groups ────────────────────────────────────────────────────────────
// A named set of Boolean switches kept in sync by the gateway: when any member
// toggles, the rest are driven to the same on/off value.

export interface SwitchGroupMember {
  deviceId: string;
  code: string;
}

/** A one-time "turn this on/off in N minutes" for one control (data/schedules.json). */
export interface Schedule {
  id: string;
  deviceId: string;
  code: string;
  value: boolean | string;
  /** Epoch ms when it should run. */
  runAt: number;
  createdAt: number;
  createdBy: string;
}

export interface SwitchGroup {
  id: string;
  name: string;
  members: SwitchGroupMember[];
}

export interface Automation {
  id: string;
  name: string;
  enabled: boolean;
  /** "all" = every condition must match (AND); "any" = at least one (OR). */
  match: "all" | "any";
  conditions: AutomationCondition[];
  actions: AutomationAction[];
}

// ── Shortcuts (manually triggered IF/THEN) ───────────────────────────────────
// Like an automation, but nothing listens: a shortcut runs only when triggered
// (a button in the UI, or its token-protected URL when API access is on). On a
// run the IF is checked against live state; if it holds, the THEN runs.

/** "All lights / all switches in the house or a room are off" (or any is on). */
export interface GroupCondition {
  type: "group";
  /** "house" or a room id. */
  scope: string;
  /** lights = light-named switches + dimmers; switches = every plain on/off switch. */
  kind: "lights" | "switches";
  state: "allOff" | "anyOn";
}

/** A point in the day: a clock time, or sunrise/sunset ± minutes. */
export type WindowPoint =
  | { kind: "time"; time: string } // "HH:MM"
  | { kind: "sun"; event: "sunrise" | "sunset"; offsetMin?: number };

/** True while the current time is between `from` and `to` (may wrap midnight). */
export interface TimeWindowCondition {
  type: "window";
  from: WindowPoint;
  to: WindowPoint;
}

export type ShortcutCondition = DeviceCondition | GroupCondition | TimeWindowCondition;

export interface Shortcut {
  id: string;
  name: string;
  /** "all" = every condition must hold (AND); "any" = at least one (OR). No conditions = always. */
  match: "all" | "any";
  conditions: ShortcutCondition[];
  actions: AutomationAction[];
  /** When true, it can also be run via /api/shortcuts/<id>/run?shortcut_token=… */
  apiEnabled: boolean;
}
