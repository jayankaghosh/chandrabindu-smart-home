import { getMains } from "./config";
import { getCatalogDevice } from "./store";
import { getStatusLocal } from "./local";
import { describeMains } from "./powerReadings";

/** The assistants' line on the mains supply right now, or null when no mains plug is chosen. */
export async function mainsReport(): Promise<string | null> {
  const mains = getMains();
  const meta = mains ? await getCatalogDevice(mains.deviceId) : null;
  if (!meta) return null;
  let values: Record<string, unknown> | null = null;
  try {
    values = Object.fromEntries((await getStatusLocal(meta)).map((s) => [s.code, s.value]));
  } catch {
    values = null; // unreachable: the grid is out
  }
  return describeMains(meta.cloudName, meta.functions, values);
}
