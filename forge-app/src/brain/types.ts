import type { TodayPlan } from "../types/todayPlan";

/** Something at a time of its own: college, a meeting, "gym at 6". */
export interface FixedEvent {
  title: string;
  /** Their own words for it ("Call mom", "Study physics"), shown instead of the title. */
  label?: string;
  startTime: string;
  endTime: string;
  onCalendar?: boolean;
}

/** Something on their calendar that takes their time. */
export type CalendarEvent = { title: string; start: Date; end: Date };

/** Where in the day something goes: at a time of day, or next to something else. */
export interface StructuredConstraint {
  type: "before" | "after" | "first_thing" | "morning" | "afternoon" | "late_afternoon" | "evening" | "night";
  /** What it goes before or after: "College", "Bedtime". */
  target?: string;
}

/** Something Forge finds a place for. Times are day minutes: 18 * 60 is 6 PM, 25 * 60 is 1 AM tonight. */
export interface FlexibleTask {
  title: string;
  label?: string;
  estimatedMinutes?: number;
  sessionCount?: number;
  /** Not before this, and done by this. */
  after?: number;
  before?: number;
  constraints: StructuredConstraint[];
  /** Tried first, and dropped when there's no room: "then dsa", or a time of day that works for them. */
  prefers?: StructuredConstraint[];
  /** One of the things they asked Forge to protect. */
  priority?: boolean;
}

/** A stretch of the day, in day minutes. */
export type Slot = { start: number; end: number };

/** What they said about the day itself. */
export type DayEdges = {
  wake?: number;
  bed?: number;
  /** The only stretches they have time in. None said: all of it. */
  free: Slot[];
  busy: Slot[];
};

export interface BrainInput {
  conversation: string;
  priorities: string[];
  currentTime: Date;
  calendarEvents?: CalendarEvent[];
  /** A list they agreed to with the mentor, so every line is something to do. */
  agreed?: boolean;
  /**
   * Times of day to prefer for flexible tasks, from experiments the user
   * accepted. Keyed by lower-case canonical title. Only applies when the user
   * didn't give the task a time themselves.
   */
  preferredWindows?: Record<string, "morning" | "afternoon" | "evening">;
  /**
   * Planned late at night for after sleep: currentTime is the wake-up time,
   * so anything earlier is "before you wake up", not "already passed".
   */
  afterSleep?: boolean;
}

export interface BrainOutput {
  todayPlan: TodayPlan;
}
