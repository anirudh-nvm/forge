/**
 * "Need more time" during a session (daily-experience.md: Commitment View —
 * "Finished / Need More Time").
 *
 * Extending a promise must never break another one: the extra time only
 * comes out of free space before the next commitment. Breaks and buffers in
 * that space shrink; no commitment is moved (adaptation-principles.md,
 * Rule 1 and Rule 3).
 */
import type { TodayPlan } from "../types/todayPlan";
import { formatTime, parseTimeToMinutes } from "../utils/timeUtils";

export const MORE_TIME_OPTIONS = [15, 30] as const;

// The day runs until 4 AM (12–4 AM is tonight), so the last session can run past midnight.
const END_OF_DAY = 28 * 60;
/** Less room than this isn't worth extending into. */
const MIN_EXTENSION = 5;

export type MoreTimeResult =
  | { ok: true; newEnd: string; minutes: number; trimmed: boolean }
  | { ok: false; nextTitle: string | null; nextStart: string | null };

/**
 * How far commitment `id` can run on, asked at `nowMinutes` for `wanted`
 * extra minutes. A slot that already ended extends from now.
 */
export function planMoreTime(
  plan: TodayPlan,
  id: string,
  nowMinutes: number,
  wanted: number
): MoreTimeResult | null {
  const current = plan.commitments.find((c) => c.id === id);
  if (!current) return null;
  const end = parseTimeToMinutes(current.endTime);
  const from = Math.max(end, nowMinutes);

  const next = plan.commitments
    .filter((c) => c.id !== id && parseTimeToMinutes(c.startTime) >= end)
    .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime))[0];
  const limit = next ? parseTimeToMinutes(next.startTime) : END_OF_DAY;

  const newEnd = Math.min(from + wanted, limit);
  if (newEnd - from < MIN_EXTENSION) {
    return next
      ? { ok: false, nextTitle: next.label ?? next.title, nextStart: next.startTime }
      : { ok: false, nextTitle: null, nextStart: null };
  }
  return { ok: true, newEnd: formatTime(newEnd / 60), minutes: newEnd - from, trimmed: newEnd - from < wanted };
}

/** The plan with commitment `id` ending at `newEnd`; breaks and buffers it now covers shrink or go. */
export function applyMoreTime(plan: TodayPlan, id: string, newEnd: string): TodayPlan {
  const current = plan.commitments.find((c) => c.id === id);
  if (!current) return plan;
  const start = parseTimeToMinutes(current.startTime);
  const endMinutes = parseTimeToMinutes(newEnd);
  // Only breaks and buffers that sit between this promise's start and its new end are affected.
  const covered = (s: number) => s >= start && s < endMinutes;
  return {
    ...plan,
    commitments: plan.commitments.map((c) => (c.id === id ? { ...c, endTime: newEnd } : c)),
    timeline: plan.timeline.flatMap((t) => {
      if (t.id === id) return [{ ...t, endTime: newEnd }];
      if (t.kind === "commitment" || t.kind === "anchor") return [t];
      if (!covered(parseTimeToMinutes(t.startTime))) return [t];
      return parseTimeToMinutes(t.endTime) <= endMinutes ? [] : [{ ...t, startTime: newEnd }];
    }),
  };
}

export function moreTimeMessage(result: MoreTimeResult): string {
  if (!result.ok) {
    if (!result.nextTitle) return "the day is ending, so there's no room to run on. finish here.";
    return `${result.nextTitle.toLowerCase()} starts at ${result.nextStart?.toLowerCase()}, so there's no room to run on. finish here, or talk to forge.`;
  }
  return result.trimmed
    ? `${result.minutes} more minutes is all the room before what's next. until ${result.newEnd.toLowerCase()}.`
    : `${result.minutes} more minutes. until ${result.newEnd.toLowerCase()}.`;
}
