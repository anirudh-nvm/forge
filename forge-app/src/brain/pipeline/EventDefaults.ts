export interface EventDefaults {
  defaultStartHour: number;
  defaultDurationMinutes: number;
}

export const DEFAULT_EVENTS: Record<string, EventDefaults> = {
  College: { defaultStartHour: 9, defaultDurationMinutes: 8 * 60 },
  Office: { defaultStartHour: 9, defaultDurationMinutes: 8 * 60 },
  Gym: { defaultStartHour: 17, defaultDurationMinutes: 60 },
  "DSA Practice": { defaultStartHour: 17, defaultDurationMinutes: 90 },
  Meeting: { defaultStartHour: 10, defaultDurationMinutes: 60 },
  Dentist: { defaultStartHour: 10, defaultDurationMinutes: 60 },
  Assignment: { defaultStartHour: 18, defaultDurationMinutes: 120 },
  Laundry: { defaultStartHour: 18, defaultDurationMinutes: 60 },
  Shopping: { defaultStartHour: 18, defaultDurationMinutes: 60 },
  Dinner: { defaultStartHour: 19, defaultDurationMinutes: 60 },
  Breakfast: { defaultStartHour: 8, defaultDurationMinutes: 30 },
  Lunch: { defaultStartHour: 13, defaultDurationMinutes: 60 },
};

const FALLBACK_MINUTES = 60;
const FULL_DAY_MINUTES = 8 * 60;
/** One class, not a day of them. */
const ONE_CLASS = /\b(?:class|lecture|seminar)\b/i;

/**
 * How long something usually takes when they didn't say. A whole day is only
 * a fair guess for college or work that starts early enough: "class at 7pm"
 * once ran until 3 AM.
 */
export function usualMinutes(entity: string | null, words: string, startHour?: number): number {
  const minutes = (entity && DEFAULT_EVENTS[entity]?.defaultDurationMinutes) || FALLBACK_MINUTES;
  if (minutes < FULL_DAY_MINUTES) return minutes;
  const tooLate = startHour !== undefined && (entity === "College" ? startHour >= 12 : startHour + minutes / 60 > 24);
  return tooLate || (ONE_CLASS.test(words) && !/\bcollege\b/i.test(words)) ? FALLBACK_MINUTES : minutes;
}

export function getDefaults(entity: string): EventDefaults | null {
  return DEFAULT_EVENTS[entity] ?? null;
}
