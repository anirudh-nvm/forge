/**
 * When a Forge day starts and ends.
 *
 * A day ends when you sleep, not at midnight: until 4 AM local time it's
 * still the day before, so a late night stays on that day's plan and
 * reflection. Dates are local, never UTC (toISOString flips the date at
 * 5:30 AM in India and mid-afternoon in the US).
 *
 * When the user plans after midnight "for after I sleep", the next day
 * starts early; forgeDate() then reports that day until the clock catches up.
 */
export const DAY_START_HOUR = 4;

let startedEarly: string | null = null;

/** YYYY-MM-DD in local time. */
export function localDate(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return localDate(new Date(y, m - 1, d + n, 12));
}

/** The Forge day `now` belongs to. */
export function forgeDate(now: Date = new Date()): string {
  const d = localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() - DAY_START_HOUR, now.getMinutes()));
  return startedEarly === addDays(d, 1) ? startedEarly : d;
}

/** The user chose to start the next day now (late night, "plan for after I sleep"). */
export function setStartedEarly(date: string | null): void {
  startedEarly = date;
}

export function getStartedEarly(): string | null {
  return startedEarly;
}

/** Whole days from one date to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
/** "monday" */
export const weekday = (date: string): string => WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];

/** Up within this long of their usual time is getting up early. */
const EARLY_RISE = 2 * 60;

/** They probably haven't slept yet, so what they plan now is likely for after they do. */
export function isStillUp(now: Date, wakeMinutes: number | null): boolean {
  if (now.getHours() < DAY_START_HOUR) return true;
  return wakeMinutes !== null && now.getHours() * 60 + now.getMinutes() < wakeMinutes - EARLY_RISE;
}

/** Today's wake-up time on the calendar date of `now`: where planning starts after sleep. */
export function wakeTimeOn(now: Date, wakeMinutes: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(wakeMinutes / 60), wakeMinutes % 60);
}

/** "8:00 AM" */
export function formatWake(wakeMinutes: number): string {
  const h = Math.floor(wakeMinutes / 60);
  const m = wakeMinutes % 60;
  const period = h >= 12 ? "pm" : "am";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${period}`;
}
