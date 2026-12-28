/** What Forge points out about a day, worked out from the day as it is now. */
import { nameOf, type Commitment } from "../types/commitment";
import type { TodayPlan } from "../types/todayPlan";
import { dayMinutesNow, formatTime, parseTimeToDecimal } from "../utils/timeUtils";
import { isPromise } from "./Promises";

/** More than this of their own promises is more than a day can hold... */
const MAX_PROMISED_HOURS = 8;
/** ...and so is more than this with college, work and everything else counted in. */
const MAX_PLANNED_HOURS = 13;
/** Resting and eating don't fill a day up. */
const REST = /\b(?:sleep|rest|nap|bedtime|breakfast|lunch|dinner|snack)\b/i;

/** Start and end in hours, carried past midnight when it ends the next morning. */
function span(c: Commitment): { start: number; end: number } {
  const start = parseTimeToDecimal(c.startTime);
  const end = parseTimeToDecimal(c.endTime);
  return { start, end: end < start ? end + 24 : end };
}

/** The first two things that are on at the same time, in plain words. */
export function clashIn(commitments: Commitment[]): string | null {
  for (const [i, a] of commitments.entries()) {
    for (const b of commitments.slice(i + 1)) {
      const start = Math.max(span(a).start, span(b).start);
      const end = Math.min(span(a).end, span(b).end);
      if (start < end) return `${nameOf(a)} overlaps ${nameOf(b)} from ${formatTime(start)} to ${formatTime(end)}`.toLowerCase();
    }
  }
  return null;
}

/** Forge never overloads a day, so it says when one holds more than anyone could keep. */
function tooFull(ahead: Commitment[], nowHour: number): string | null {
  const hours = (list: Commitment[]) =>
    list.map(span).reduce((sum, { start, end }) => sum + Math.max(0, end - Math.max(start, nowHour)), 0);
  const filling = ahead.filter((c) => !REST.test(c.title));
  const promised = hours(filling.filter((c) => isPromise(c)));
  if (promised > MAX_PROMISED_HOURS) {
    return `that's about ${Math.round(promised)} hours of promises for one day. if one of them can wait, tell me.`;
  }
  const planned = hours(filling);
  if (planned > MAX_PLANNED_HOURS) return `that's about ${Math.round(planned)} hours of plans for one day. if something can wait, tell me.`;
  return null;
}

export function currentWarnings(plan: TodayPlan, now: Date = new Date()): string[] {
  const ahead = plan.commitments.filter((c) => !c.completed);
  return [clashIn(ahead), tooFull(ahead, dayMinutesNow(now) / 60)].filter((w) => w !== null);
}
