/**
 * When to offer the end-of-day reflection (daily-experience.md: "At the end
 * of the day, Forge asks one question"). Once every promise is answered, or
 * once the last one's time is over, whether or not each was answered. A day
 * that got away from the user is the one that most needs an honest look.
 */
import type { Commitment } from "../types/commitment";
import { parseTimeToMinutes } from "../utils/timeUtils";

export function reflectionReady(commitments: Commitment[], nowMinutes: number): boolean {
  if (commitments.length === 0) return false;
  if (commitments.every((c) => c.completed)) return true;
  const lastEnd = Math.max(...commitments.map((c) => parseTimeToMinutes(c.endTime)));
  return nowMinutes >= lastEnd;
}
