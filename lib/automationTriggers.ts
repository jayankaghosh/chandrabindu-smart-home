// When a time or sun automation is due, and running each one once. No server
// imports, so the tests load it with plain Node; lib/automationScheduler.ts
// supplies the devices, files and clock.

import type { Automation, AutomationCondition, DeviceCondition } from "./types";
import type { SunTimes } from "./sunTimes";

/** A trigger stays due this long, so an IF that doesn't hold yet is checked a few more times. */
const GRACE_MIN = 5;
/** Missed while the hub was restarting: still run if at most this late. */
const CATCH_UP_MIN = 30;
const RETRIES = 4;

interface Clock {
  now: Date;
  sun: SunTimes | null;
  /** Trigger key -> the local YYYY-MM-DD it last ran. */
  fired: Map<string, string>;
  /** The first check after the server started. */
  startup: boolean;
  /** Epoch ms the automations were last saved. */
  savedAt: number;
}

interface TickDeps extends Clock {
  autos: Automation[];
  save: () => void;
  guardsPass: (guards: DeviceCondition[], match: "all" | "any") => Promise<boolean>;
  fire: (a: Automation) => Promise<void>;
}

export function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Target minute-of-day for a trigger, or null if it isn't one or can't be resolved today. */
function triggerTarget(cond: AutomationCondition, sun: SunTimes | null): number | null {
  if (cond.type === "time") return hhmmToMinutes(cond.time);
  if (cond.type !== "sun" || !sun) return null;
  const base = hhmmToMinutes(cond.event === "sunrise" ? sun.sunrise : sun.sunset);
  return Math.max(0, Math.min(1439, base + (cond.offsetMin ?? 0)));
}

// Named after what it waits for, so a trigger moved to a later time can still run that day.
function triggerKey(id: string, c: AutomationCondition): string {
  return c.type === "time" ? `${id}#${c.time}` : c.type === "sun" ? `${id}#${c.event}${c.offsetMin ?? 0}` : id;
}

/** Keys of the rule's triggers that are due now and haven't run today. */
export function dueTriggers(a: Automation, { now, sun, fired, startup, savedAt }: Clock): string[] {
  const minute = now.getHours() * 60 + now.getMinutes();
  // An IF is about the moment itself, so a rule that has one isn't run long after it.
  const catchUp = startup && a.conditions.every((c) => c.type === "time" || c.type === "sun");
  const keys: string[] = [];
  for (const c of a.conditions) {
    const target = triggerTarget(c, sun);
    if (target == null) continue;
    const late = minute - target;
    const targetMs = new Date(now).setHours(0, target, 0, 0);
    const due = late >= 0 && (late <= GRACE_MIN || (catchUp && late <= CATCH_UP_MIN && savedAt <= targetMs));
    const key = triggerKey(a.id, c);
    if (due && fired.get(key) !== localDate(now)) keys.push(key);
  }
  return keys;
}

/** Run every rule that is due, once. Checks may overlap: a rule can take longer than the gap between them. */
export async function runDueAutomations(deps: TickDeps): Promise<void> {
  for (const a of deps.autos) {
    if (dueTriggers(a, deps).length === 0) continue;
    const guards = a.conditions.filter((c): c is DeviceCondition => c.type !== "time" && c.type !== "sun");
    if (!(await deps.guardsPass(guards, a.match))) continue;
    const keys = dueTriggers(a, deps); // again: another check may have run it while the IF was being read
    if (keys.length === 0) continue;
    for (const key of keys) deps.fired.set(key, localDate(deps.now));
    deps.save();
    await deps.fire(a);
  }
}

/** Try the ones that failed again, a few times: right after a restart a panel may not be connected yet. Returns those that never worked. */
export async function retryFailed<T>(
  failed: T[],
  run: (item: T) => Promise<unknown>,
  wait: () => Promise<unknown> = () => new Promise((r) => setTimeout(r, 30_000)),
): Promise<T[]> {
  for (let i = 0; i < RETRIES && failed.length; i++) {
    await wait();
    const still: T[] = [];
    for (const item of failed) await run(item).catch(() => still.push(item));
    failed = still;
  }
  return failed;
}
