/** What Today says at the top: where they are in the day, and what's next. */
import { directionFor } from "../identity/IdentityLink";
import type { MentorPersonality } from "../onboarding/OnboardingTypes";
import { isKept, nameOf, type Commitment } from "../types/commitment";
import type { TodayPlan } from "../types/todayPlan";
import { dayMinutesNow, howLong, parseTimeToMinutes } from "../utils/timeUtils";
import { isPromise, promisesOn } from "./Promises";

export type LiveBrief = { headline: string; subline?: string };
type Them = { personality: MentorPersonality; lifeDirection: string | null; priorities: string[] };

/** From here on a promise is near, and Forge reminds them the way they asked it to. */
const NEAR = 60;

const starts = (c: { startTime: string }) => parseTimeToMinutes(c.startTime);
const ends = (c: { endTime: string }) => parseTimeToMinutes(c.endTime);

/** What they're in right now, until they've answered for it. */
export function onNow(plan: Pick<TodayPlan, "commitments"> | null, now: Date): Commitment | null {
  const minutes = dayMinutesNow(now);
  const current = plan?.commitments.filter((c) => !c.completed && starts(c) <= minutes && minutes < ends(c)) ?? [];
  return current.sort((a, b) => starts(a) - starts(b))[0] ?? null;
}

/** What they're in, or else the first thing still ahead. */
export function upNext(plan: Pick<TodayPlan, "commitments">, now: Date): Commitment | null {
  const ahead = plan.commitments.filter((c) => !c.completed && starts(c) > dayMinutesNow(now));
  return onNow(plan, now) ?? ahead.sort((a, b) => starts(a) - starts(b))[0] ?? null;
}

function reminder(c: Commitment, { personality, lifeDirection, priorities }: Them): string | undefined {
  if (personality === "quiet") return undefined;
  if (personality === "supportive") return "let's keep today's promise.";
  const toward = directionFor(c, lifeDirection, priorities);
  return toward ? `one more step toward ${toward}.` : "you said you'd do this.";
}

/** Nothing left ahead: how it went, without a word about what wasn't kept. */
function dayComplete(plan: TodayPlan): LiveBrief {
  const headline = "day complete.";
  const promises = promisesOn(plan);
  const unanswered = promises.find((c) => !c.completed);
  if (unanswered) return { headline, subline: `how did ${nameOf(unanswered)} go?` };
  const kept = promises.filter(isKept).length;
  return kept > 0 ? { headline, subline: `you kept ${kept} of ${promises.length} promise${promises.length === 1 ? "" : "s"}.` } : { headline };
}

export function liveBrief(plan: TodayPlan, now: Date, them: Them): LiveBrief {
  const minutes = dayMinutesNow(now);
  const day = [...plan.commitments].sort((a, b) => starts(a) - starts(b));
  if (day.length === 0) return { headline: "today is open." };

  const current = onNow(plan, now);
  if (current) return { headline: `you're in ${nameOf(current)}.`, subline: `${howLong(ends(current) - minutes)} left.` };

  const next = upNext(plan, now);
  if (!next) return dayComplete(plan);
  if (minutes < starts(day[0])) return { headline: `first up: ${nameOf(next)} at ${next.startTime.toLowerCase()}.` };

  const rest = plan.timeline.find((t) => (t.kind === "recovery" || t.kind === "break") && starts(t) <= minutes && minutes < ends(t));
  if (rest) return { headline: `take ${howLong(ends(rest) - minutes)} for yourself.`, subline: `then ${nameOf(next)} at ${next.startTime.toLowerCase()}.` };

  const wait = starts(next) - minutes;
  const subline = wait <= NEAR && isPromise(next) ? reminder(next, them) : undefined;
  return { headline: `${nameOf(next)} starts in ${howLong(wait)}.`, ...(subline && { subline }) };
}
