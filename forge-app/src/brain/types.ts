import type { TodayPlan, Session } from "../types/todayPlan";
import type { CalendarEvent } from "../types/calendar";

export interface FixedEvent {
  title: string;
  /** The user's own words for it ("Call mom", "Study physics"), shown instead of the title. */
  label?: string;
  startTime?: string;
  endTime?: string;
  confidence: number;
}

export type ConstraintType =
  | "before"
  | "after"
  | "between"
  | "morning"
  | "afternoon"
  | "evening"
  | "first_thing"
  | "late_afternoon"
  | "anytime";

export interface StructuredConstraint {
  type: ConstraintType;
  target?: string;
  tight?: boolean;
}

export interface FlexibleTask {
  title: string;
  /** The user's own words for it ("Call mom", "Study physics"), shown instead of the title. */
  label?: string;
  estimatedMinutes?: number;
  sessionCount?: number;
  constraints: StructuredConstraint[];
  confidence: number;
}

export interface Constraint {
  description: string;
  confidence: number;
}

export interface Preference {
  description: string;
  confidence: number;
}

export interface Emotion {
  mood:
    | "calm"
    | "busy"
    | "stressed"
    | "excited"
    | "tired"
    | "unknown";
  confidence: number;
}

export interface ConversationAnalysis {
  fixedEvents: FixedEvent[];
  flexibleTasks: FlexibleTask[];
  constraints: Constraint[];
  preferences: Preference[];
  emotion: Emotion;
  rawConversation: string;
}

export type ExtractedEvent = {
  type: "fixed_event";
  name: string;
  label?: string;
  startTime: string;
  endTime: string;
  confidence: number;
  daysFromNow?: number;
};

export type ExtractedTask = {
  type: "task";
  name: string;
  label?: string;
  quantity?: number;
  unit?: string;
  sessionCount?: number;
  constraints: StructuredConstraint[];
  confidence: number;
  daysFromNow?: number;
};

export type ExtractedItem = ExtractedEvent | ExtractedTask;

export interface PreprocessorOutput {
  extractedItems: ExtractedItem[];
  deferredItems: ExtractedItem[];
  detectedTimes: string[];
  detectedDate?: string;
  matchedPatterns: string[];
  removedFillers: string[];
  confidence: number;
}

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
}

export interface NormalizationResult {
  normalized: string;
  wasNormalized: boolean;
}

export interface EvaluatorRule {
  name: string;
  passed: boolean;
  reason: string;
}

export type LogEntry = {
  module: string;
  message: string;
};

export interface BrainInput {
  conversation: string;
  priorities: string[];
  currentTime: Date;
  calendarEvents?: CalendarEvent[];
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

export interface BrainDeps {
  ai?: {
    chat: <T>(params: import("../ai/types/AIResponse").ChatParams) => Promise<import("../ai/types/AIResponse").JSONResult<T>>;
    isConfigured: () => boolean;
  };
}

export interface BrainOutput {
  todayPlan: TodayPlan;
  confidence: number;
  reasoning: string[];
  logs: LogEntry[];
}
