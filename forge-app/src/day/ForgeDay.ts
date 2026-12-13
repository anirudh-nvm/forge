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
export const DEFAULT_WAKE_MINUTES = 8 * 60;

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

/** After midnight and before the user usually wakes: planning now is likely for after sleep. */
export function isBeforeWake(now: Date, wakeMinutes: number): boolean {
  const minutes = now.getHours() * 60 + now.getMinutes();
  return minutes < wakeMinutes && now.getHours() < 12;
}

/** Today's wake-up time on the calendar date of `now`: where planning starts after sleep. */
export function wakeTimeOn(now: Date, wakeMinutes: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(wakeMinutes / 60), wakeMinutes % 60);
}

/** "8:00 AM" */
export function formatWake(wakeMinutes: number): string {
  const h = Math.floor(wakeMinutes / 60);
  const m = wakeMinutes % 60;
  const period = h >= 12 ? "PM" : "AM";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${period}`;
}
