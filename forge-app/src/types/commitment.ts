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
  /** Canonical name used for scheduling and matching ("Study", "Call Parents"). */
  title: string;
  /** The user's own words for it ("Call mom", "Study physics"), shown instead of the title. */
  label?: string;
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
  /** What got in the way, when it wasn't kept. Asked once, never required. */
  missReason?: MissReason;
};

/** The answers to "what got in the way?" after a promise isn't kept. */
export type MissReason =
  | "ran_out_of_time"
  | "unexpected"
  | "too_tired"
  | "poor_planning"
  | "forgot"
  | "not_important";

export const MISS_REASONS: { reason: MissReason; label: string }[] = [
  { reason: "ran_out_of_time", label: "ran out of time" },
  { reason: "unexpected", label: "something came up" },
  { reason: "too_tired", label: "too tired" },
  { reason: "poor_planning", label: "the plan didn't fit" },
  { reason: "forgot", label: "forgot" },
  { reason: "not_important", label: "not important anymore" },
];

/**
 * Forge's answer to a miss reason: calm, no judgement, and only promising
 * what Forge actually does with the answer.
 */
export function missReasonReply(reason: MissReason): string {
  switch (reason) {
    case "ran_out_of_time":
      return "noted. that's a planning problem, not a you problem.";
    case "unexpected":
      return "that happens. days don't always ask permission.";
    case "too_tired":
      return "noted. i'll watch whether this time of day works for it.";
    case "poor_planning":
      return "that's on the plan. i'll keep it in mind next time.";
    case "forgot":
      return "noted. it's back on the table tomorrow if you want it.";
    case "not_important":
      return "okay. i won't bring it back.";
  }
}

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
/** What to say about a commitment that has been answered, or null if it hasn't. */
export function outcomeLabel(c: Pick<Commitment, "completed" | "outcome">): string | null {
  if (!c.completed) return null;
  switch (c.outcome) {
    case "mostlyCompleted":
      return "you mostly kept this promise.";
    case "notCompleted":
      return "not this time. that's okay.";
    case "skipped":
      return "you let this one go.";
    default:
      return "you kept this promise.";
  }
}

/** What to show the user: their own words when we kept them, else the title. */
export function displayTitle(c: { title: string; label?: string }): string {
  return c.label?.trim() || c.title;
}
