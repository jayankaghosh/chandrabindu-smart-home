import fs from "fs";
import path from "path";
import { getMains, getSavedTariff } from "./config";
import { readCatalog } from "./store";
import { DEFAULT_TARIFF, hubDowntimeIn, rangeReport, summarize, type EnergyWindow, type HubOutage, type PowerEvent, type Tariff } from "./energyMath";

export function getTariff(): Tariff {
  return { ...DEFAULT_TARIFF, ...(getSavedTariff() ?? {}) };
}

const DIR = path.join(process.cwd(), "data", "energy");

// Lines of the gateway's monthly files (`prefix`YYYY-MM.jsonl, per UTC month) at or after `from`.
function readLines<T extends { at: number }>(prefix: string, from: number): T[] {
  const out: T[] = [];
  let files: string[] = [];
  try {
    const name = new RegExp(`^${prefix}\\d{4}-\\d{2}\\.jsonl$`);
    files = fs.readdirSync(DIR).filter((f) => name.test(f));
  } catch {
    return out;
  }
  const first = prefix + new Date(from).toISOString().slice(0, 7);
  for (const f of files.filter((f) => f.slice(0, first.length) >= first)) {
    for (const line of fs.readFileSync(path.join(DIR, f), "utf8").split("\n")) {
      if (!line) continue;
      try {
        const x = JSON.parse(line) as T;
        if (x.at >= from) out.push(x);
      } catch {
        /* skip a torn line */
      }
    }
  }
  return out;
}
// 10-minute energy windows, and the power plugs' drop/return events.
const readWindows = (from: number) => readLines<EnergyWindow>("", from);
const readEvents = (from: number) => readLines<PowerEvent>("power-", from);

/** When the hub machine itself was down in a range (the gateway's data/hub/downtime.jsonl), newest first. */
export function hubDowntime(from: number, to: number) {
  const list: HubOutage[] = [];
  try {
    for (const line of fs.readFileSync(path.join(process.cwd(), "data", "hub", "downtime.jsonl"), "utf8").split("\n")) {
      if (!line) continue;
      try {
        list.push(JSON.parse(line) as HubOutage);
      } catch {
        /* skip a torn line */
      }
    }
  } catch {
    /* nothing recorded yet */
  }
  return hubDowntimeIn(list, from, to);
}

/** Energy report for the mains plug (else the first power-monitoring plug), or null. */
/** `range` (ms) adds the units and cost between two times. */
export async function energyReport(now = Date.now(), range?: { from: number; to: number }) {
  const catalog = await readCatalog();
  const metered = (catalog?.devices ?? []).filter((d) => d.functions.some((f) => f.code === "cur_power"));
  const mainsId = getMains()?.deviceId;
  const device = metered.find((d) => d.id === mainsId) ?? metered[0];
  if (!device) return null;
  const windows = readWindows(Math.min(now - 62 * 86_400_000, range?.from ?? now));
  const tariff = getTariff();
  const mine = windows.filter((w) => w.id === device.id);
  return {
    deviceId: device.id,
    isMains: device.id === mainsId,
    recordingSince: mine.length ? Math.min(...mine.map((w) => w.at)) : null,
    tariff,
    ...summarize(windows, device.id, now, tariff),
    // Events from a week earlier, so a cut already going at the start of the range is found.
    range: range ? rangeReport(windows, device.id, range.from, range.to, tariff, readEvents(range.from - 7 * 86_400_000)) : null,
  };
}
