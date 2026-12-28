/** What Forge says when a message leaves nothing on the day, so they know what to try next. */
import type { TodayPlan } from "../types/todayPlan";

export function whyNothing({ unscheduled }: TodayPlan): string {
  if (unscheduled.length === 0) return "what do you need to get done today? for example: college 2 to 4 pm, gym, 2 hours of dsa.";
  const reasons = unscheduled.map((u) => `${u.title.toLowerCase()}: ${u.reason}.`);
  const anotherDay = unscheduled.every((u) => u.reason.startsWith("you said "));
  if (anotherDay) return ["i plan one day at a time, so i left out what's for another day.", ...reasons, "what about today?"].join("\n");
  return ["i couldn't fit that in today.", ...reasons, "what would work instead?"].join("\n");
}
