// Reads data/wattage.json (written by the gateway's WattageLearner), saves an
// admin's manual wattage into it, and builds the per-switch cost for a range.

import fs from "fs";
import path from "path";
import { getModel } from "./store";
import { aggregateUsage, readLevelHistory } from "./history";
import { energyReport, getTariff } from "./energy";
import { isFanLevel } from "./onCount";
import { isChildLock } from "./panelLock";
import { estimates, levelDurations, switchCostReport, type CostControl, type WattageFile } from "./switchCost";

const FILE = path.join(process.cwd(), "data", "wattage.json");

function readFile(): WattageFile {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8")) ?? {};
  } catch {
    return {};
  }
}

export const getEstimates = () => estimates(readFile());

/** Set (watts) or clear (null) an admin's own figure for a control or a fan speed. */
export function setManualWattage(key: string, watts: number | null): void {
  // Read just before writing: the gateway adds readings to the same file.
  const data = readFile();
  const manual = { ...(data.manual ?? {}) };
  if (watts === null) delete manual[key];
  else manual[key] = watts;
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify({ ...data, manual }));
}

/** Per-switch units and cost over [from, to], plus "Other" from the mains plug's units. */
export async function switchCost(from: number, to: number) {
  const [{ rooms }, energy] = await Promise.all([getModel(), energyReport(Date.now(), { from, to })]);
  const onTimes = aggregateUsage(from, to);
  const fanTimes = levelDurations(readLevelHistory(from, to), from, to);
  const controls: CostControl[] = [];
  for (const room of rooms) {
    for (const d of room.devices) {
      if (d.bluetooth || d.mains) continue;
      for (const f of d.functions) {
        const key = `${d.id}::${f.code}`;
        const base = { roomId: room.id, roomName: room.name, deviceId: d.id, deviceName: d.name, code: f.code, name: f.name };
        if (f.type === "Boolean" && !isChildLock(f.code)) controls.push({ ...base, onMs: onTimes.get(key)?.onMs ?? 0 });
        else if (isFanLevel(f)) {
          const levels = fanTimes.get(key) ?? {};
          controls.push({ ...base, onMs: Object.values(levels).reduce((a, b) => a + b, 0), levels });
        }
      }
    }
  }
  const range = energy?.range;
  const tariff = energy?.tariff ?? getTariff();
  // Energy plus tax per unit; the fixed charge doesn't depend on what is switched on.
  const rate = range && range.units > 0 ? (range.bill.energy + range.bill.tax) / range.units : (tariff.slabs[0]?.rate ?? 0) * (1 + tariff.taxPct / 100);
  const measured = energy?.isMains && range ? range.units : null;
  return { from, to, ...switchCostReport(controls, getEstimates(), rate, measured) };
}
