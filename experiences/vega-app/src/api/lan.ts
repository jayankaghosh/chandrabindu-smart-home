import {normalizeAddress, probe} from './hub';

/** The hub's LAN URL, only when the host that answered there is verifiably our hub. */
export function pickLan(
  ourHubId: string | undefined,
  meta: {hubId?: string; lanUrl?: string} | null,
  lanMeta: {hubId?: string} | null,
): string | null {
  if (!ourHubId || !meta?.lanUrl || !lanMeta) return null;
  return lanMeta.hubId === ourHubId && meta.hubId === ourHubId ? normalizeAddress(meta.lanUrl) : null;
}

export async function probeLan(base: string, ourHubId?: string): Promise<string | null> {
  const meta = await probe(base);
  if (!meta?.lanUrl) return null;
  return pickLan(ourHubId, meta, await probe(normalizeAddress(meta.lanUrl), 2000));
}
