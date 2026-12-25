// One-time switch schedules (data/schedules.json): "turn this off in 1 h".
// Anyone signed in may add or cancel one. A 5s loop in the app process runs
// each due schedule through setCommandLocal and removes it. Mirrors the
// lib/switchGroups.ts store style.

import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { Schedule } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const PATH = path.join(DATA_DIR, "schedules.json");
const TICK_MS = 5_000;
/** Missed while the hub was off: still run if at most this late, else drop. */
const LATE_MS = 10 * 60_000;

function read(): Schedule[] {
  try {
    const list = JSON.parse(fs.readFileSync(PATH, "utf8"))?.schedules;
    return Array.isArray(list) ? list.filter((x) => x && typeof x.id === "string" && typeof x.runAt === "number") : [];
  } catch {
    return [];
  }
}

function write(list: Schedule[]): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(PATH, JSON.stringify({ schedules: list }, null, 2), "utf8");
}

/** Pending schedules, soonest first. */
export function listSchedules(): Schedule[] {
  return read().sort((a, b) => a.runAt - b.runAt);
}

/** Store an already-validated schedule. */
export function addSchedule(input: Omit<Schedule, "id" | "createdAt">, now = Date.now()): Schedule {
  const s: Schedule = { id: `sch-${crypto.randomBytes(6).toString("hex")}`, ...input, createdAt: now };
  write([...read(), s]);
  return s;
}

export function cancelSchedule(id: string): boolean {
  const list = read();
  const rest = list.filter((s) => s.id !== id);
  if (rest.length === list.length) return false;
  write(rest);
  return true;
}

interface RunDeps {
  run: (s: Schedule) => Promise<void>;
  log: (event: "failed" | "dropped", s: Schedule, error?: Error) => void;
}

/** Run every due schedule once. Each is removed from disk first, so a restart never repeats one. */
export async function runDueSchedules(deps: RunDeps, now = Date.now()): Promise<void> {
  const list = read();
  const due = list.filter((s) => s.runAt <= now);
  if (due.length === 0) return;
  write(list.filter((s) => s.runAt > now));
  for (const s of due) {
    if (now - s.runAt > LATE_MS) {
      deps.log("dropped", s);
      continue;
    }
    try {
      await deps.run(s);
    } catch (err) {
      deps.log("failed", s, err as Error);
    }
  }
}

/** Start the single 5s schedule loop. Safe to call more than once. */
export function startScheduleRunner(): void {
  const g = globalThis as any;
  if (g.__shcScheduleRunner) return;
  g.__shcScheduleRunner = true;
  let busy = false;
  const tick = async () => {
    if (busy) return; // a slow device can take longer than one tick
    busy = true;
    try {
      await runDueSchedules(await liveDeps());
    } catch {
      /* next tick tries again */
    } finally {
      busy = false;
    }
  };
  // The gateway needs a moment to reach the panels, and a schedule that fails isn't tried again.
  setTimeout(() => setInterval(() => void tick(), TICK_MS), 20_000);
}

// Loaded lazily so the tests can import this file with plain Node.
async function liveDeps(): Promise<RunDeps> {
  const [{ setCommandLocal }, { getCatalogDevice, getDeviceRoomName }, { logAction }, { isControlProtected }] =
    await Promise.all([import("./local"), import("./store"), import("./logger"), import("./config")]);
  const describe = async (s: Schedule) => {
    const device = await getCatalogDevice(s.deviceId);
    return {
      device,
      details: {
        user: s.createdBy,
        source: "Schedule",
        room: await getDeviceRoomName(s.deviceId),
        device: device?.cloudName ?? s.deviceId,
        control: device?.functions.find((f) => f.code === s.code)?.name ?? s.code,
        code: s.code,
        value: s.value,
      },
    };
  };
  return {
    run: async (s) => {
      const { device, details } = await describe(s);
      if (!device) throw new Error("That device is no longer in the catalog");
      // It may have been protected after the schedule was made.
      if (isControlProtected(s.deviceId, s.code)) throw new Error("That control is protected now");
      const ok = await setCommandLocal(device, [{ code: s.code, value: s.value }]);
      logAction("COMMAND", { ...details, ok });
    },
    log: async (event, s, error) => {
      const { details } = await describe(s);
      if (event === "dropped") logAction("SCHEDULE_DROPPED", { ...details, runAt: new Date(s.runAt).toISOString() });
      else if (error?.name === "AppLockedError") logAction("SCHEDULE_SKIPPED", { ...details, reason: "app locked" });
      else logAction("COMMAND_FAILED", { ...details, error: error?.message });
    },
  };
}
