import type { TodayPlan } from "../types/todayPlan";
import type { TimelineItem } from "../types/timeline";
import type { DayState, DayPhase, CommitmentRef, RecoveryRef } from "./DayStateTypes";
import { parseTimeToDecimal, parseTimeToMinutes, formatTime as formatClock, dayMinutesNow } from "../utils/timeUtils";

function parseTime(time: string): number {
  return parseTimeToDecimal(time);
}

// Shared with the rest of the app, so 12–4 AM counts as tonight everywhere.
function formatTime(decimal: number): string {
  return formatClock(decimal);
}

function timeToMinutes(time: string): number {
  return parseTimeToMinutes(time);
}

export { timeToMinutes };

function nowMinutes(date: Date): number {
  return dayMinutesNow(date);
}

function isInRange(now: number, start: number, end: number): boolean {
  return now >= start && now < end;
}

function getCommitmentsFromTimeline(timeline: TimelineItem[]): CommitmentRef[] {
  return timeline
    .filter((item): item is TimelineItem & { kind: "commitment" } => item.kind === "commitment" && !item.completed)
    .map((item) => ({
      id: item.id,
      title: item.title,
      label: item.label,
      startTime: item.startTime,
      endTime: item.endTime,
      locked: item.locked,
    }))
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
}

function getRecoveryFromTimeline(timeline: TimelineItem[]): RecoveryRef[] {
  return timeline
    .filter((item): item is TimelineItem & { kind: "recovery" } => item.kind === "recovery")
    .map((item) => ({
      id: item.id,
      reason: item.recoveryReason as RecoveryRef["reason"],
      endsAt: item.endTime,
      minutesRemaining: timeToMinutes(item.endTime) - timeToMinutes(item.startTime),
    }));
}

export function getCurrentDayState(plan: TodayPlan | null, now: Date): DayState {
  if (!plan) {
    return { phase: "day_complete" };
  }

  const nowMins = nowMinutes(now);
  const commitments = getCommitmentsFromTimeline(plan.timeline);
  const recoveries = getRecoveryFromTimeline(plan.timeline);

  if (commitments.length === 0) {
    return { phase: "day_complete" };
  }

  const firstCommitment = commitments[0];
  const firstStart = timeToMinutes(firstCommitment.startTime);

  if (nowMins < firstStart) {
    const timeUntilNext = firstStart - nowMins;
    return {
      phase: "before_day",
      nextCommitment: firstCommitment,
      timeUntilNext,
    };
  }

  for (let i = 0; i < commitments.length; i++) {
    const current = commitments[i];
    const currentStart = timeToMinutes(current.startTime);
    const currentEnd = timeToMinutes(current.endTime);

    if (isInRange(nowMins, currentStart, currentEnd)) {
      const nextCommitment = commitments[i + 1];
      const timeUntilNext = nextCommitment ? timeToMinutes(nextCommitment.startTime) - nowMins : undefined;
      return {
        phase: "active_commitment",
        currentCommitment: current,
        nextCommitment,
        timeUntilNext,
      };
    }

    if (nowMins < currentStart) {
      const recovery = recoveries.find((r) => {
        const rEnd = timeToMinutes(r.endsAt);
        const rStart = rEnd - r.minutesRemaining;
        return isInRange(nowMins, rStart, rEnd);
      });

      if (recovery) {
        const recoveryEnd = timeToMinutes(recovery.endsAt);
        const minutesRemaining = recoveryEnd - nowMins;
        return {
          phase: "recovery",
          nextCommitment: current,
          timeUntilNext: currentStart - nowMins,
          recovery: { ...recovery, minutesRemaining },
        };
      }

      const timeUntilNext = currentStart - nowMins;
      return {
        phase: "before_commitment",
        nextCommitment: current,
        timeUntilNext,
      };
    }
  }

  const lastCommitment = commitments[commitments.length - 1];
  const lastEnd = timeToMinutes(lastCommitment.endTime);

  if (nowMins >= lastEnd) {
    const recovery = recoveries.find((r) => {
      const rEnd = timeToMinutes(r.endsAt);
      const rStart = rEnd - r.minutesRemaining;
      return isInRange(nowMins, rStart, rEnd);
    });

    if (recovery) {
      const recoveryEnd = timeToMinutes(recovery.endsAt);
      const minutesRemaining = recoveryEnd - nowMins;
      return {
        phase: "recovery",
        timeUntilNext: undefined,
        recovery: { ...recovery, minutesRemaining },
      };
    }

    return { phase: "day_complete" };
  }

  return { phase: "between_commitments" };
}