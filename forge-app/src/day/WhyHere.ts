/**
 * Why something sits where it does. Only reasons that are true of how it was
 * placed and worth saying: most of what the planner weighs is its own business.
 */
import { nameOf, type Commitment, type PlacementReason } from "../types/commitment";
import type { TodayPlan } from "../types/todayPlan";

/** Under its time, and as a sentence. The most telling come first. */
const WHY: [PlacementReason, short: string, say: (name: string) => string][] = [
  ["after_recovery", "after a break", (name) => `first a break, then ${name}, so you're not running on empty.`],
  ["first_thing", "first thing, as you asked", (name) => `${name} comes first, as you asked.`],
  ["morning_preference", "in the morning, as you asked", (name) => `${name} is in the morning, as you asked.`],
  ["late_afternoon", "late afternoon, as you asked", (name) => `${name} is in the late afternoon, as you asked.`],
  ["afternoon_preference", "in the afternoon, as you asked", (name) => `${name} is in the afternoon, as you asked.`],
  ["evening_preference", "in the evening, as you asked", (name) => `${name} is in the evening, as you asked.`],
  ["before_dinner", "before dinner, as you asked", (name) => `${name} goes before dinner, as you asked.`],
  ["before_bedtime", "before bed, as you asked", (name) => `${name} goes before bed, as you asked.`],
  ["near_related", "next to similar work", (name) => `${name} sits next to similar work.`],
];

type Placed = Pick<Commitment, "placementReasons">;
const reasonsFor = (c: Placed) => WHY.filter(([reason]) => c.placementReasons?.includes(reason));

/** The one line under its time, or null when there is nothing worth saying. */
export const whyHere = (c: Placed): string | null => reasonsFor(c)[0]?.[1] ?? null;

/** What Forge says about a new plan: the most telling thing about how it fits, once. */
export function howItFits(plan: Pick<TodayPlan, "commitments">): string | null {
  for (const [reason, , say] of WHY) {
    const c = plan.commitments.find((one) => !one.locked && one.placementReasons?.includes(reason));
    if (c) return say(nameOf(c).replace(/ \(session \d+\/\d+\)$/, ""));
  }
  return null;
}
