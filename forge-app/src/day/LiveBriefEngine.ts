import type { DayState, CommitmentRef, RecoveryRef } from "./DayStateTypes";
import type { TodayPlan } from "../types/todayPlan";
import type { MentorPersonality } from "../onboarding/OnboardingTypes";
import { timeToMinutes } from "./DayStateEngine";
import { displayTitle, isKept } from "../types/commitment";
import { dayMinutesNow } from "../utils/timeUtils";

export interface LiveBrief {
  headline: string;
  subheadline?: string;
  cta?: { label: string; action?: string };
}


function greeting(now: Date): string {
  const h = now.getHours();
  if (h < 12) return "good morning";
  if (h < 17) return "good afternoon";
  return "good evening";
}

function formatRemaining(mins: number): string {
  if (mins < 60) return `${mins} minute${mins !== 1 ? "s" : ""} remaining.`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m remaining.` : `${h} hour${h !== 1 ? "s" : ""} remaining.`;
}

function getReminderLines(
  personality: MentorPersonality,
  title: string,
  mins: number
): { headline: string; subheadline?: string } {
  const quiet = `${title} starts in ${mins} minute${mins !== 1 ? "s" : ""}.`;
  const support = "let's keep today's promise.";
  const mentor = `you told me this matters. today's ${title} session is one more step toward that.`;

  switch (personality) {
    case "quiet":
      return { headline: quiet };
    case "mentor":
      return { headline: quiet, subheadline: mentor };
    case "supportive":
    default:
      return { headline: quiet, subheadline: support };
  }
}

export function generateLiveBrief(
  state: DayState,
  plan: TodayPlan,
  personality: MentorPersonality = "supportive",
  userName?: string | null
): LiveBrief {
  const name = userName?.trim() || "there";

  switch (state.phase) {
    case "before_day": {
      const next = state.nextCommitment;
      const hello = greeting(new Date());
      if (next) {
        return {
          headline: `${hello}, ${name}.`,
          subheadline: `first up: ${displayTitle(next)} at ${next.startTime}`,
        };
      }
      return {
        headline: `${hello}, ${name}.`,
        subheadline: "no commitments today. enjoy the space.",
      };
    }

    case "before_commitment": {
      const next = state.nextCommitment!;
      const mins = state.timeUntilNext ?? 0;
      return getReminderLines(personality, displayTitle(next), mins);
    }

    case "recovery": {
      const recovery = state.recovery!;
      const mins = recovery.minutesRemaining;
      const next = state.nextCommitment;
      if (next) {
        return {
          headline: "welcome back.",
          subheadline: `take ${mins} minute${mins !== 1 ? "s" : ""} before ${displayTitle(next)}.`,
        };
      }
      return {
        headline: "welcome back.",
        subheadline: `take ${mins} minute${mins !== 1 ? "s" : ""} to reset.`,
      };
    }

    case "active_commitment": {
      const current = state.currentCommitment!;
      const endMins = timeToMinutes(current.endTime);
      const nowMins = dayMinutesNow();
      const remaining = Math.max(0, endMins - nowMins);
      return {
        headline: `you're in ${displayTitle(current)}.`,
        subheadline: formatRemaining(remaining),
      };
    }

    case "between_commitments": {
      const next = state.nextCommitment;
      if (next) {
        return {
          headline: "nice work.",
          subheadline: `next up: ${displayTitle(next)} at ${next.startTime}`,
        };
      }
      return {
        headline: "day complete.",
        subheadline: "no more commitments today.",
      };
    }

    case "day_complete": {
      const completedCount = plan.commitments.filter(isKept).length;
      return {
        headline: "day complete.",
        subheadline: `${completedCount} commitment${completedCount !== 1 ? "s" : ""} kept.`,
        cta: { label: "reflect", action: "reflect" },
      };
    }
  }
}