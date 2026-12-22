/** The tap on "update today": what they saw is what they get, or they see it again. */
import { getSessionState } from "../engine/SessionEngine";
import type { Commitment } from "../types/commitment";
import type { Session, SessionOutcome, TodayPlan } from "../types/todayPlan";
import { placeChanges, type DayChange, type Placed } from "./PlaceChanges";

/** Places the changes on the plan as it is now. Not ok means the result is no longer what was shown. */
export function confirmChanges(
  current: TodayPlan,
  shown: Placed,
  changes: DayChange[],
  now: number,
  activeId?: string
): { ok: true; plan: TodayPlan } | { ok: false; placed: Placed } {
  const placed = placeChanges(current, changes, now, activeId);
  if (placed.rows.length === 0 || JSON.stringify(placed.rows) !== JSON.stringify(shown.rows)) return { ok: false, placed };
  const open = placed.plan.commitments.some((c) => !c.completed);
  return { ok: true, plan: placed.plan.status === "completed" && open ? { ...placed.plan, status: "active" } : placed.plan };
}

/** What they are in the middle of right now, which can't be moved from the chat. */
export function activeSessionId(session: Session | null, now: Date): string | undefined {
  return session && !session.outcome && getSessionState(session, now) === "active" ? session.id : undefined;
}

/** A session opened ahead of time keeps up with its promise, or closes with it. */
export function sessionAfter(session: Session | null, plan: TodayPlan): Session | null {
  if (!session || session.outcome) return session;
  const c = plan.commitments.find((x) => x.id === session.id);
  if (!c || c.completed) return null;
  return { ...session, scheduledStart: c.startTime, scheduledEnd: c.endTime };
}

/** Promises this change let go of, as they were before it. */
export function letGo(before: TodayPlan, after: TodayPlan): { commitment: Commitment; outcome: SessionOutcome }[] {
  return before.commitments.flatMap((commitment) => {
    const now = after.commitments.find((c) => c.id === commitment.id);
    return !commitment.completed && now?.completed && now.outcome ? [{ commitment, outcome: now.outcome }] : [];
  });
}
