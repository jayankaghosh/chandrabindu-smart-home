// Clock times, in the 12-hour or 24-hour format this person picked in Settings. Kept on the hub; the copy here is for the
// first paint.
export type TimeFormat = "12" | "24";
const KEY = "time-format";
let format: TimeFormat = "12";
try {
  if (localStorage.getItem(KEY) === "24") format = "24";
} catch { /* on the server, or blocked */ }

export function setTimeFormat(f: unknown) {
  format = f === "24" ? "24" : "12";
  try {
    localStorage.setItem(KEY, format);
  } catch { /* blocked */ }
}

type When = number | string | Date;
const text = (t: When, o: Intl.DateTimeFormatOptions) =>
  new Date(t).toLocaleString([], { minute: "2-digit", ...(format === "24" ? { hour: "2-digit", hourCycle: "h23" } : { hour: "numeric", hourCycle: "h12" }), ...o });

export const timeText = (t: When, seconds = false) => text(t, seconds ? { second: "2-digit" } : {});
/** With the day, and the year too for something that may be old. */
export const dayTimeText = (t: When, year = false) => text(t, { day: "numeric", month: "short", ...(year && { year: "numeric" }) });
/** A rule's "HH:MM". */
export const ruleTime = (hhmm: string) => (/^\d\d:\d\d$/.test(hhmm) ? timeText(`2000-01-01T${hhmm}:00`) : hhmm);
