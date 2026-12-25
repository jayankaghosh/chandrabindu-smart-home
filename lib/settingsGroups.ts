// Settings page groups. No runtime imports, so node tests can load it.

export type SettingsGroupId = "account" | "home" | "power" | "safety" | "assistant" | "connections" | "devices";

export type SettingsGroup = { id: SettingsGroupId; label: string; blurb: string; adminOnly: boolean };

export const SETTINGS_GROUPS: SettingsGroup[] = [
  { id: "account", label: "Account", blurb: "Password, two-step sign-in, theme, time format, linked devices", adminOnly: false },
  { id: "home", label: "Home", blurb: "Name, location, goodnight round, users", adminOnly: true },
  { id: "power", label: "Power & energy", blurb: "Main switch, mains, tariff, power quality", adminOnly: true },
  { id: "safety", label: "Safety", blurb: "Protected controls, loop protection", adminOnly: true },
  { id: "assistant", label: "Assistant & voice", blurb: "AI features, voice, usage", adminOnly: true },
  { id: "connections", label: "Connections", blurb: "Apple Home, Shortcut API, device gateway", adminOnly: true },
  { id: "devices", label: "Devices & data", blurb: "Sync, scan, add devices, Tuya keys, backup", adminOnly: true },
];

export function visibleGroups(isAdmin: boolean): SettingsGroup[] {
  return SETTINGS_GROUPS.filter((g) => isAdmin || !g.adminOnly);
}

/** The group named by a URL hash, or null when it is unknown or not open to this user. */
export function groupFromHash(hash: string, isAdmin: boolean): SettingsGroupId | null {
  const id = hash.replace(/^#/, "");
  return visibleGroups(isAdmin).find((g) => g.id === id)?.id ?? null;
}

/** True when every word of the query appears in the section's title, group or keywords. */
export function sectionMatches(query: string, s: { title: string; group: string; keywords?: string }): boolean {
  const hay = `${s.title} ${s.group} ${s.keywords ?? ""}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

export type SettingsSection = { title: string; group: SettingsGroupId; keywords?: string };

/** Every Settings card, in the order it shows inside its group. Titles match the page's Section titles. */
export const SETTINGS_SECTIONS: SettingsSection[] = [
  { title: "Change password", group: "account", keywords: "login" },
  { title: "Sign-in security", group: "account", keywords: "two-factor 2fa authenticator otp backup codes" },
  { title: "Appearance", group: "account", keywords: "theme sleek classic nebula dark" },
  { title: "Time format", group: "account", keywords: "clock 12 24 hour am pm" },
  { title: "Link a device", group: "account", keywords: "pair pairing code tv telegram" },
  { title: "Home name", group: "home", keywords: "house title" },
  { title: "Location", group: "home", keywords: "latitude longitude sunrise sunset" },
  { title: "Goodnight round", group: "home", keywords: "bedtime night rooms order" },
  { title: "Users", group: "home", keywords: "people accounts members" },
  { title: "Main network switch", group: "power", keywords: "lifeline super protected router internet" },
  { title: "Main power (mains)", group: "power", keywords: "power cut outage inverter battery" },
  { title: "Electricity tariff", group: "power", keywords: "cost rate bill price" },
  { title: "Power quality", group: "power", keywords: "voltage alerts surge" },
  { title: "Protected controls", group: "safety", keywords: "auto restore modem" },
  { title: "Loop protection", group: "safety", keywords: "lock toggles kill switch" },
  { title: "AI features", group: "assistant", keywords: "openrouter ollama local model insights chat key" },
  { title: "Voice (Realtime)", group: "assistant", keywords: "openai speech key" },
  { title: "AI usage (OpenRouter)", group: "assistant", keywords: "tokens spend cost" },
  { title: "Apple Home", group: "connections", keywords: "homekit siri iphone pairing" },
  { title: "Shortcut API", group: "connections", keywords: "token url iphone shortcuts" },
  { title: "Device gateway", group: "connections", keywords: "reinit live connections" },
  { title: "Re-sync from cloud", group: "devices", keywords: "tuya sync refresh" },
  { title: "Scan LAN for devices", group: "devices", keywords: "network discover ip" },
  { title: "Add a device manually", group: "devices", keywords: "local key id" },
  { title: "Tuya credentials", group: "devices", keywords: "cloud access id secret region" },
  { title: "Backup & restore", group: "devices", keywords: "export import download cnbdu" },
];

export function sectionInfo(title: string): (SettingsSection & { order: number }) | null {
  const i = SETTINGS_SECTIONS.findIndex((s) => s.title === title);
  return i < 0 ? null : { ...SETTINGS_SECTIONS[i], order: i };
}
