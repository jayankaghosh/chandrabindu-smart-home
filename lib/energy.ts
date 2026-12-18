import fs from "fs";
import path from "path";
import { getMains, getSavedTariff } from "./config";
import { readCatalog } from "./store";
import { DEFAULT_TARIFF, rangeReport, summarize, type EnergyWindow, type Tariff } from "./energyMath";

export function getTariff(): Tariff {
  return { ...DEFAULT_TARIFF, ...(getSavedTariff() ?? {}) };
}

const DIR = path.join(process.cwd(), "data", "energy");

// The gateway's 10-minute energy windows since `from` (files are per UTC month).
function readWindows(from: number): EnergyWindow[] {
  const out: EnergyWindow[] = [];
  let files: string[] = [];
  try {
    files = fs.readdirSync(DIR).filter((f) => /^\d{4}-\d{2}\.jsonl$/.test(f));
  } catch {
    return out;
  }
  const first = new Date(from).toISOString().slice(0, 7);
  for (const f of files.filter((f) => f.slice(0, 7) >= first)) {
    for (const line of fs.readFileSync(path.join(DIR, f), "utf8").split("\n")) {
      if (!line) continue;
      try {
        const w = JSON.parse(line) as EnergyWindow;
        if (w.at >= from) out.push(w);
      } catch {
        /* skip a torn line */
      }
    }
  }
  return out;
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
    range: range ? rangeReport(windows, device.id, range.from, range.to, tariff) : null,
  };
}
