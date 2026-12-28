/**
 * What's already on their calendar. The phone's own permission is the only
 * switch: it's asked for when they tap "use my calendar", and read when a day
 * is planned. Without it, or when the phone can't say, there's nothing on it.
 */
import type { CalendarEvent } from "../brain/types";
import { DAY_START_HOUR } from "../day/ForgeDay";
import { formatTime } from "../utils/timeUtils";

/** Loaded when a day is planned, not when Forge opens. */
const phone = () => import("expo-calendar");

/** Longer than this is a trip or a holiday, not something to plan around. */
const LONGEST = 12 * 60 * 60 * 1000;
/** Named when Forge says what's on it. The rest are counted. */
const MOST = 3;

/** Whether they've never been asked. A phone only asks once. */
export async function canAskForCalendar(): Promise<boolean> {
  const { getCalendarPermissions } = await phone();
  return String((await getCalendarPermissions()).status) === "undetermined";
}

/** Asks them, and says whether Forge may look. */
export async function askForCalendar(): Promise<boolean> {
  const { requestCalendarPermissions } = await phone();
  return (await requestCalendarPermissions()).granted;
}

/** What takes their time from `from` until that day ends, soonest first. */
export async function eventsFrom(from: Date): Promise<CalendarEvent[]> {
  const { Availability, EntityTypes, EventStatus, getCalendarPermissions, getCalendars, listEvents } = await phone();
  if (!(await getCalendarPermissions()).granted) return [];
  const until = new Date(from);
  until.setHours(DAY_START_HOUR, 0, 0, 0);
  if (until <= from) until.setDate(until.getDate() + 1);

  const calendars = await getCalendars(EntityTypes.EVENT);
  if (calendars.length === 0) return [];
  const events: CalendarEvent[] = [];
  for (const { title, startDate, endDate, allDay, availability, status } of await listEvents(calendars.map((c) => c.id), from, until)) {
    const [start, end] = [new Date(startDate), new Date(endDate)];
    if (!title?.trim() || allDay || availability === Availability.FREE || status === EventStatus.CANCELED) continue;
    if (end <= start || end <= from || start >= until || end.getTime() - start.getTime() > LONGEST) continue;
    // The same meeting, on two calendars.
    if (events.some((e) => e.title === title.trim() && e.start.getTime() === start.getTime())) continue;
    events.push({ title: title.trim(), start, end: end > until ? until : end });
  }
  return events.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** "your calendar has standup at 10:00 am and design review at 3:00 pm." Null when it has nothing. */
export function calendarLine(events: CalendarEvent[]): string | null {
  if (events.length === 0) return null;
  const named = events.length > MOST + 1 ? events.slice(0, MOST) : events;
  const list = named.map((e) => `${e.title} at ${formatTime(e.start.getHours() + e.start.getMinutes() / 60)}`.toLowerCase());
  if (named.length < events.length) list.push(`${events.length - named.length} more`);
  const last = list.pop();
  return `your calendar has ${list.length > 0 ? `${list.join(", ")} and ${last}` : last}.`;
}
