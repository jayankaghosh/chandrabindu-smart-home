// In-process automation scheduler (app side). Runs every 30s and fires
// automations that have a *trigger* condition (time-of-day or sun). Device-only
// automations are left to the gateway RuleEngine, which the gateway skips for
// any rule containing a trigger — so a rule fires from exactly one evaluator.
//
// A rule reads as: WHEN a trigger is due (once/day), IF the device guards pass
// (per match all/any), THEN run the actions. Actions actuate via setCommandLocal
// and skip protected controls (matching the gateway's fire()).

import fs from "fs";
import path from "path";
import { listAutomations } from "./automations";
import { isControlProtected } from "./config";
import { getStatusLocal, setCommandLocal } from "./local";
import { getCatalogDevice } from "./store";
import { getSunTimes } from "./sunTimes";
import { localDate, retryFailed, runDueAutomations } from "./automationTriggers";
import { isTriggerCondition, isRoutineAction, type Automation, type DeviceAction, type DeviceCondition } from "./types";
import { runRoutineActions } from "./runRoutine";
import { logAction } from "./logger";

const TICK_MS = 30_000;
/** Give the gateway time to reach the panels after a restart. */
const SETTLE_MS = 20_000;

const AUTOMATIONS_PATH = path.join(process.cwd(), "data", "automations.json");
const FIRED_PATH = path.join(process.cwd(), "data", "automationFired.json");

// key `${automationId}#${trigger}` -> local YYYY-MM-DD it last fired.
// Persisted so a server restart within a trigger's grace window doesn't re-fire.
const firedOn = new Map<string, string>();

function loadFired(): void {
  try {
    const obj = JSON.parse(fs.readFileSync(FIRED_PATH, "utf8"));
    for (const [k, v] of Object.entries(obj)) if (typeof v === "string") firedOn.set(k, v);
  } catch {
    /* no file yet */
  }
}

function saveFired(): void {
  try {
    const today = localDate();
    // Drop stale entries so the file doesn't grow unbounded.
    for (const [k, v] of firedOn) if (v !== today) firedOn.delete(k);
    fs.mkdirSync(path.dirname(FIRED_PATH), { recursive: true });
    fs.writeFileSync(FIRED_PATH, JSON.stringify(Object.fromEntries(firedOn)), "utf8");
  } catch {
    /* best-effort */
  }
}

/** Does a device guard hold for these live values? (Shared with lib/shortcuts.ts.) */
export function guardMet(cond: DeviceCondition, values: Record<string, unknown>): boolean {
  const cur = values[cond.code];
  if (cur === undefined) return false;
  // Booleans: accept true/"true"/"on"/1 as "on".
  if (typeof cur === "boolean") {
    const want = cond.value === true || cond.value === "true" || cond.value === "on" || cond.value === 1;
    return cur === want;
  }
  return String(cur) === String(cond.value);
}

async function guardsPass(guards: DeviceCondition[], match: "all" | "any"): Promise<boolean> {
  if (guards.length === 0) return true;
  const results: boolean[] = [];
  // Read each distinct guard device once.
  const byDevice = new Map<string, DeviceCondition[]>();
  for (const g of guards) {
    const arr = byDevice.get(g.deviceId) ?? [];
    arr.push(g);
    byDevice.set(g.deviceId, arr);
  }
  for (const [deviceId, conds] of byDevice) {
    const meta = await getCatalogDevice(deviceId);
    let values: Record<string, unknown> = {};
    if (meta) {
      try {
        const status = await getStatusLocal(meta);
        for (const s of status) values[s.code] = s.value;
      } catch {
        values = {};
      }
    }
    for (const c of conds) results.push(guardMet(c, values));
  }
  return match === "any" ? results.some(Boolean) : results.every(Boolean);
}

async function fire(automation: Automation): Promise<void> {
  const failed: DeviceAction[] = [];
  let ran = 0;
  let skippedProtected = 0;
  const send = async (action: DeviceAction) => {
    const meta = await getCatalogDevice(action.deviceId);
    if (!meta) return;
    await setCommandLocal(meta, [{ code: action.code, value: action.value }]);
    ran++;
  };
  for (const action of automation.actions) {
    if (isRoutineAction(action)) {
      try {
        failed.push(...(await runRoutineActions(action.routineId)).failedActions);
        ran++;
      } catch {
        /* a failed routine shouldn't stop the rest */
      }
      continue;
    }
    if (isControlProtected(action.deviceId, action.code)) {
      skippedProtected++;
      continue;
    }
    await send(action).catch(() => failed.push(action));
  }
  const gaveUp = await retryFailed(failed, send);
  logAction("AUTOMATION_RUN", { id: automation.id, name: automation.name, ran, failed: gaveUp.length, skippedProtected, via: "scheduler" });
}

async function runTick(startup = false): Promise<void> {
  const autos = listAutomations().filter((a) => a.enabled && a.conditions.some(isTriggerCondition));
  if (autos.length === 0) return;
  const needSun = autos.some((a) => a.conditions.some((c) => c.type === "sun"));
  const sun = needSun ? await getSunTimes() : null;
  const savedAt = fs.statSync(AUTOMATIONS_PATH).mtimeMs;
  await runDueAutomations({ autos, sun, now: new Date(), fired: firedOn, startup, savedAt, save: saveFired, guardsPass, fire });
}

/** Start the single 30s scheduler loop. Safe to call more than once. */
export function startAutomationScheduler(): void {
  const g = globalThis as any;
  if (g.__shcAutomationScheduler) return;
  g.__shcAutomationScheduler = true;
  loadFired();
  setTimeout(() => void runTick(true).catch(() => {}), SETTLE_MS);
  setInterval(() => void runTick().catch(() => {}), TICK_MS);
  logAction("AUTOMATION_SCHEDULER_START", {});
}
