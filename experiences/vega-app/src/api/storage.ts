import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage';

export const get = (key: string) => AsyncStorage.getItem(key);
export const set = (key: string, value: string) => AsyncStorage.setItem(key, value);
export const remove = (key: string) => AsyncStorage.removeItem(key);

/** Every entry whose key starts with `prefix`, keyed by the rest of the key. */
export async function entries(prefix: string): Promise<Record<string, string>> {
  const keys = (await AsyncStorage.getAllKeys()).filter(k => k.startsWith(prefix));
  const out: Record<string, string> = {};
  // Vega's multiGet throws on an empty key list.
  if (!keys.length) return out;
  for (const [k, v] of await AsyncStorage.multiGet(keys)) if (v != null) out[k.slice(prefix.length)] = v;
  return out;
}

const part = (s: string | undefined) => s ?? '';
export const sessionKey = (hubId?: string) => `session:hub:${part(hubId)}`;
export const resumeKey = (hubId: string | undefined, user: string | undefined, path: string | undefined) =>
  `drive-resume:${part(hubId)}|${part(user)}|${part(path)}`;
export const seriesKey = (hubId: string | undefined, user: string | undefined, seriesId: string | undefined) =>
  `tv-series:${part(hubId)}|${part(user)}|${part(seriesId)}`;
