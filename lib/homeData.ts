// On-demand house data for the chat and voice assistants: fetched only when a
// question needs it, so it never rides along in every prompt.
import { mainsReport } from "./mains";
import { energyReport, hubDowntime, voltageEvents } from "./energy";
import { switchCost } from "./wattage";
import { historyText, switchesText, whatsOnText, type DataRequest } from "./homeDataText";
import { getCatalogDevice, getModel } from "./store";
import { getStatusLocal } from "./local";
import { offlineDevices, whatsOn } from "./onCount";

/** Reads every reachable panel live (the gateway cache when it runs) and lists what is on. */
async function whatsOnNow(): Promise<string> {
  const { rooms } = await getModel();
  const status: Record<string, { reachable: boolean; values: Record<string, unknown> }> = {};
  await Promise.all(
    rooms.flatMap((r) => r.devices).filter((d) => !d.bluetooth).map(async (d) => {
      try {
        const meta = await getCatalogDevice(d.id);
        if (!meta) throw new Error("not in catalog");
        status[d.id] = { reachable: true, values: Object.fromEntries((await getStatusLocal(meta)).map((s) => [s.code, s.value])) };
      } catch {
        status[d.id] = { reachable: false, values: {} };
      }
    }),
  );
  return whatsOnText(whatsOn(rooms, status), offlineDevices(rooms, status));
}

export async function fetchHomeData(req: DataRequest, now = Date.now()): Promise<string> {
  const from = now - req.hours * 3600_000;
  try {
    if (req.topic === "power_now") {
      return (await mainsReport()) ?? "No mains plug is set up, so whether the house is on grid or battery isn't known.";
    }
    if (req.topic === "whats_on") return await whatsOnNow();
    if (req.topic === "power_history") {
      return historyText(await energyReport(now, { from, to: now }), voltageEvents(from, now), hubDowntime(from, now), req.hours);
    }
    return switchesText(await switchCost(from, now), req.hours);
  } catch (e) {
    return `Couldn't read ${req.topic}: ${(e as Error).message}`;
  }
}
