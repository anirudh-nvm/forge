import { dayMinutesNow } from "./timeUtils";

/** At 1 AM their day isn't over yet, so it's still evening. */
function timeOfDay(now: Date): string {
  const hour = dayMinutesNow(now) / 60;
  if (hour < 12) return "good morning";
  if (hour < 17) return "good afternoon";
  return "good evening";
}

/** The time is given, never read here: a screen only redraws what it's given anew. */
export function getPersonalizedGreeting(name: string | null | undefined, now: Date): string {
  return [timeOfDay(now), name?.trim()].filter(Boolean).join(", ") + ".";
}
