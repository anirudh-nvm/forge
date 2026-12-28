/**
 * What on a day is a promise: something they do themselves, whether they gave
 * it a time ("gym at 6pm") or left that to Forge. College, a meeting or dinner
 * is tied to other people, so missing one isn't breaking your word.
 */
import type { Commitment } from "../types/commitment";
import type { TodayPlan } from "../types/todayPlan";
import { dayMinutesNow, parseTimeToMinutes } from "../utils/timeUtils";

const EVENT = /^(?:college|school|class(?:es)?|lectures?|labs?|tutorial|office|work|shift|meetings?|standup|appointment|dentist|doctor|exams?|test|interview|party|wedding|movie|flight|train|breakfast|lunch|dinner)$/i;
/** "train legs", "prepare for interview": something they do themselves. */
const OWN_DOING = /^(?:work (?:on|out)|(?:prep|prepare|study|review|revise|practi[cs]e|finish|write|cook|make|buy|train) )/i;

/** Getting somewhere isn't a promise either. */
const ON_THE_WAY = /^(?:commute|leave)\b/i;

/** "dinner with priya" is a dinner, "exam prep" is prep. */
function isEvent(title: string): boolean {
  if (ON_THE_WAY.test(title)) return true;
  if (OWN_DOING.test(title)) return false;
  const head = title.replace(/\s*\(.*\)$/, "").split(/\s+(?:with|at|for|to|from|about|on|in)\s+/i)[0].trim().split(/\s+/).pop() ?? "";
  return EVENT.test(head);
}

/** What the ids of things from their calendar start with. */
export const CALENDAR_ID = "cal-";
/** From their calendar, so it isn't Forge's to move. */
export const isOnCalendar = (c: Pick<Commitment, "id">) => c.id.startsWith(CALENDAR_ID);

export const isPromise = (c: Commitment) => !isOnCalendar(c) && !(c.locked && isEvent(c.title));

/** The day's promises, without what is tied to other people. */
export const promisesOn = ({ commitments }: Pick<TodayPlan, "commitments">) => commitments.filter(isPromise);

/** Its time is over and they haven't said how it went. */
export const isUnanswered = (c: Commitment, now: Date) => !c.completed && isPromise(c) && parseTimeToMinutes(c.endTime) <= dayMinutesNow(now);
