import type { SessionOutcome } from "./todayPlan";

export type CommitmentPriority = "high" | "medium" | "low";

export type PlacementReason =
  | "after_fixed_event"
  | "before_dinner"
  | "preferred_time_window"
  | "afternoon_preference"
  | "morning_preference"
  | "evening_preference"
  | "close_to_existing"
  | "avoiding_early"
  | "avoiding_late"
  | "after_recovery"
  | "before_bedtime"
  | "first_thing"
  | "late_afternoon"
  | "near_related";

export type Commitment = {
  id: string;
  title: string;
  startTime: string;
  endTime: string;
  completed: boolean;
  locked: boolean;
  priority: CommitmentPriority;
  note?: string;
  placementReasons?: PlacementReason[];
  explanation?: string;
  confidence?: number;
  /** How the session for this commitment ended. Set once the user reports it. */
  outcome?: SessionOutcome;
};

/**
 * Whether a resolved commitment counts as a kept promise. `completed` only
 * means "resolved" (skipped sessions are resolved too), so the outcome decides.
 * Older saved plans have no outcome; a completed one without it counts as kept.
 */
export function isKept(c: Pick<Commitment, "completed" | "outcome">): boolean {
  if (!c.completed) return false;
  if (!c.outcome) return true;
  return c.outcome === "completed" || c.outcome === "mostlyCompleted";
}