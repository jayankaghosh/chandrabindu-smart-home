// Energy-monitoring plugs report live readings and factory calibration values
// as ordinary datapoints. Readings are shown but never written; calibration
// values (and the plug's overload-protection setting) are never shown or written,
// so a slider, routine, master switch or Apple Home can't change them.

/** The model type given to read-only readings, so every "controllable" filter skips them. */
export const READING_TYPE = "Reading";

const READINGS: Record<string, string> = {
  cur_power: "Power",
  cur_voltage: "Voltage",
  cur_current: "Current",
  add_ele: "Energy",
};

const HIDDEN = /^(test_bit|[a-z]+_coe|overcharge_switch)$/;

export function isReading(code: string): boolean {
  return code in READINGS;
}

export function isHiddenControl(code: string): boolean {
  return HIDDEN.test(code);
}

export function isReadOnly(code: string): boolean {
  return isReading(code) || isHiddenControl(code);
}

export function readingName(code: string): string {
  return READINGS[code] ?? code;
}

/** "45.6 W", "231 V", "210 mA" / "1.24 A"; "–" when there is no value yet. */
export function formatReading(fn: { code: string; scale?: number; unit?: string }, raw: unknown): string {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return "–";
  const v = raw / 10 ** (fn.scale ?? 0);
  const unit = fn.unit ?? (fn.code === "add_ele" ? "kWh" : "");
  if (unit === "mA" && v >= 1000) return `${(v / 1000).toFixed(2)} A`;
  if (unit === "V") return `${Math.round(v)} V`;
  const digits = v === 0 || v >= 100 ? 0 : 1;
  return `${v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${unit}`.trim();
}
