/** What Forge assumes about a thing when they don't say: how long it takes, and when in the day it usually is. */

import type { StructuredConstraint } from "../types";

const FALLBACK_MINUTES = 60;
const FULL_DAY_MINUTES = 8 * 60;
const USUAL_MINUTES: Record<string, number> = { College: FULL_DAY_MINUTES, Office: FULL_DAY_MINUTES, Breakfast: 30, Standup: 15, Meditation: 15, Stretch: 15, Journal: 15 };
/** When a day of college or work starts. */
export const DAY_JOB_START = 9 * 60;

/** One class, not a day of them. */
const ONE_CLASS = /\b(?:class|classes|lectures?|seminar|tutorial)\b/i;
const QUICK = /^(?:buy|order|pay|send|text|message|reply|water|feed|shower|pack|leave|get ready)\b|^(?:take\s+)?(?:\w+\s+)?(?:medicines?|meds|pills?|tablets?|vitamins?|shower|bath)$/i;

/** Things whose hours someone else sets: "by 6" says when they start or end, it isn't a deadline. */
const SET_BY_OTHERS = new Set(["College", "Office", "Meeting", "Standup", "Interview", "Professor", "Dentist", "Appointment"]);
const CLASS_LIKE = /\b(?:maths?|physics|chem(?:istry)?|bio(?:logy)?|english|history|geography|economics|accounts|lab|tuition|tutorial|period|exam|viva|school|flight|leav(?:e|ing))\b/i;
export const isSetByOthers = (entity: string | null, words: string) => (entity ? SET_BY_OTHERS.has(entity) : CLASS_LIKE.test(words));

/** College or work: hours of it, not one class. */
export const isWholeDay = (entity: string | null, words: string) =>
  USUAL_MINUTES[entity ?? ""] === FULL_DAY_MINUTES && !(ONE_CLASS.test(words) && !/\bcollege\b/i.test(words));

/**
 * How long something usually takes when they didn't say. A whole day is only
 * a fair guess for college or work that starts early enough: "class at 7pm"
 * once ran until 3 AM.
 */
export function usualMinutes(entity: string | null, words: string, startHour?: number): number {
  if (!isWholeDay(entity, words)) {
    const minutes = USUAL_MINUTES[entity ?? ""] ?? (QUICK.test(words.trim()) ? 30 : FALLBACK_MINUTES);
    return minutes === FULL_DAY_MINUTES ? FALLBACK_MINUTES : minutes;
  }
  const tooLate = startHour !== undefined && (entity === "College" ? startHour >= 12 : startHour + FULL_DAY_MINUTES / 60 > 24);
  return tooLate ? FALLBACK_MINUTES : FULL_DAY_MINUTES;
}

const EVENING: StructuredConstraint = { type: "evening" };
const AFTER_DINNER: StructuredConstraint[] = [{ type: "after", target: "Dinner" }];
const USUAL_PLACE: Record<string, StructuredConstraint[]> = {
  Cooking: [EVENING, { type: "before", target: "Dinner" }],
  Family: [EVENING],
  Friends: [EVENING],
  Movie: AFTER_DINNER,
  Gaming: AFTER_DINNER,
};
/** Where in the day it usually goes, when they don't say and there's room. */
export const usualPlace = (entity: string | null): StructuredConstraint[] => USUAL_PLACE[entity ?? ""] ?? [];

const MEAL_HOURS: Record<string, [number, number]> = { Breakfast: [5 * 60, 12 * 60], Lunch: [10 * 60, 17 * 60], Dinner: [17 * 60, 28 * 60] };
const WORK_HOURS: [number, number] = [7 * 60, 19 * 60];

/** The hours a bare "at 9" most likely means for it. A meal is always then; anything else can also be later. */
export function usualHours(entity: string | null, words: string): { from: number; to: number; always: boolean } | null {
  const meal = MEAL_HOURS[entity ?? ""];
  if (meal) return { from: meal[0], to: meal[1], always: true };
  // "meet riya at 8" isn't at work.
  if (entity === "Meeting" && !/\bmeetings?\b/i.test(words)) return null;
  return isSetByOthers(entity, words) ? { from: WORK_HOURS[0], to: WORK_HOURS[1], always: false } : null;
}
