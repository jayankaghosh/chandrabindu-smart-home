// On-demand house data for the chat and voice assistants: fetched only when a
// question needs it, so it never rides along in every prompt.
import { mainsReport } from "./mains";
import { energyReport, hubDowntime, voltageEvents } from "./energy";
import { switchCost } from "./wattage";
import { historyText, switchesText, type DataRequest } from "./homeDataText";

export async function fetchHomeData(req: DataRequest, now = Date.now()): Promise<string> {
  const from = now - req.hours * 3600_000;
  try {
    if (req.topic === "power_now") {
      return (await mainsReport()) ?? "No mains plug is set up, so whether the house is on grid or battery isn't known.";
    }
    if (req.topic === "power_history") {
      return historyText(await energyReport(now, { from, to: now }), voltageEvents(from, now), hubDowntime(from, now), req.hours);
    }
    return switchesText(await switchCost(from, now), req.hours);
  } catch (e) {
    return `Couldn't read ${req.topic}: ${(e as Error).message}`;
  }
}
