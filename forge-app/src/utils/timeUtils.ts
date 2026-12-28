import { forgeDate, getStartedEarly } from "../day/ForgeDay";

/** Hours before this belong to the night before: same as ForgeDay's DAY_START_HOUR. */
const LATE_NIGHT_END = 4;

export function parseTimeToDecimal(timeStr: string): number {
  const match = timeStr.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM|am|pm)?/i);
  if (!match) return 0;

  let hours = parseInt(match[1], 10);
  const minutes = match[2] ? parseInt(match[2], 10) : 0;
  const period = match[3]?.toUpperCase();

  if (period === "PM" && hours !== 12) hours += 12;
  if (period === "AM" && hours === 12) hours = 0;
  if (!period && hours < 8) hours += 12;
  // A Forge day runs until 4 AM (see day/ForgeDay.ts): 12:00–3:59 AM is
  // tonight, the end of today, so it sorts after 11 PM.
  if (period === "AM" && hours < LATE_NIGHT_END) hours += 24;

  return hours + minutes / 60;
}

/**
 * Now, in the same order as plan times. Up late (before 4 AM) it's the end of
 * today's plan, so 1 AM is 25 * 60. But once the user has started the next
 * day early ("planning for after you sleep"), the night comes before that
 * plan: 2 AM is 2 * 60, ahead of an 8 AM start.
 */
export function dayMinutesNow(now: Date = new Date()): number {
  const minutes = now.getHours() * 60 + now.getMinutes();
  if (now.getHours() >= LATE_NIGHT_END) return minutes;
  return getStartedEarly() === forgeDate(now) ? minutes : minutes + 24 * 60;
}

export function parseTimeToMinutes(timeStr: string): number {
  return Math.round(parseTimeToDecimal(timeStr) * 60);
}

export function formatTime(decimalHours: number): string {
  const normalized = ((decimalHours % 24) + 24) % 24;
  const hours = Math.floor(normalized);
  const minutes = Math.round((normalized - hours) * 60);
  const period = hours >= 12 ? "PM" : "AM";
  const h = hours > 12 ? hours - 12 : hours === 0 ? 12 : hours;
  return minutes === 0 ? `${h}:00 ${period}` : `${h}:${String(minutes).padStart(2, "0")} ${period}`;
}

/** "40 minutes", "1 hour", "1h 50m" */
export function howLong(minutes: number): string {
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}h ${m}m` : `${h} hour${h === 1 ? "" : "s"}`;
}

/** "5:00 pm, 40 min": when something is, the way it's said under its name. */
export function whenItIs({ startTime, endTime }: { startTime: string; endTime: string }): string {
  const minutes = parseTimeToMinutes(endTime) - parseTimeToMinutes(startTime);
  // Something that runs into the next day ends before it starts.
  return `${startTime.toLowerCase()}, ${howLong(minutes < 0 ? minutes + 24 * 60 : minutes).replace(/minutes?$/, "min")}`;
}

/** "2026-12-27" as "sunday, december 27". */
export function dayInWords(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }).toLowerCase();
}
