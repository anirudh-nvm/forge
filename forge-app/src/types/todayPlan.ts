import type { Commitment, MissReason } from "./commitment";
import type { TimelineItem } from "./timeline";

export type TodayPlan = {
  commitments: Commitment[];
  timeline: TimelineItem[];
  /** What didn't fit, and why. */
  unscheduled: UnscheduledItem[];
  /** A draft until they say it looks good. */
  status: "draft" | "active";
};

export type UnscheduledItem = {
  title: string;
  reason: string;
};

export type SessionStatus = "scheduled" | "waiting" | "active" | "completed" | "missed";

export type SessionOutcome = "completed" | "mostlyCompleted" | "notCompleted" | "skipped";

export type Session = {
  id: string;
  title: string;
  label?: string;
  scheduledStart: string;
  scheduledEnd: string;
  status: SessionStatus;
  outcome?: SessionOutcome;
  missReason?: MissReason;
  isProtected: boolean;
};

export type TrustEvent = {
  sessionId: string;
  outcome: SessionOutcome;
  isProtected: boolean;
  trustChange: number;
  timestamp: Date;
};

export type TrustScore = {
  current: number;
  history: TrustEvent[];
};
