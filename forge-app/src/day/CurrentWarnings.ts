/**
 * A plan keeps the warnings it was made with, but the day changes afterwards.
 * These are the ones that are still true.
 */
import { analyzePlan } from "../brain/PlanningAnalyzer";
import { displayTitle, type Commitment } from "../types/commitment";
import type { TodayPlan } from "../types/todayPlan";
import { formatTime, parseTimeToDecimal } from "../utils/timeUtils";

const CLASH = / overlaps /;
const ADVICE = / — severity: \w+$/;

/** The first two things that are on at the same time, in plain words. */
export function clashIn(commitments: Commitment[]): string | null {
  for (const [i, a] of commitments.entries()) {
    for (const b of commitments.slice(i + 1)) {
      const start = Math.max(parseTimeToDecimal(a.startTime), parseTimeToDecimal(b.startTime));
      const end = Math.min(parseTimeToDecimal(a.endTime), parseTimeToDecimal(b.endTime));
      if (start < end) return `${displayTitle(a)} overlaps ${displayTitle(b)} from ${formatTime(start)} to ${formatTime(end)}`;
    }
  }
  return null;
}

export function currentWarnings(plan: TodayPlan): string[] {
  const ahead = plan.commitments.filter((c) => !c.completed);
  const clash = clashIn(ahead);
  const advice = new Set(analyzePlan(ahead).issues.map((i) => i.description));
  const others = plan.warnings.filter((w) => !CLASH.test(w) && (!ADVICE.test(w) || advice.has(w.replace(ADVICE, ""))));
  return clash ? [clash, ...others] : others;
}
