/** What they say is for another day: "dentist tomorrow", "call the bank next week". */

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const WEEKDAY = WEEKDAYS.join("|");
const DAY = `(?:the\\s+)?day\\s+after\\s+tomorrow|tomorrow|tmrw|tmr|kal|(?:this|the)\\s+weekend|next\\s+(?:week|month|${WEEKDAY})|(?:(?:this|coming)\\s+)?(?:${WEEKDAY})`;
/** "submit it by friday" is still something to do today. */
const DEADLINE = new RegExp(`\\b(?:due|by|before|until|till)\\s+(?:on\\s+)?(?:${DAY})\\b(?!['’])`, "gi");
const ANOTHER = new RegExp(`(?<!\\b(?:for|not)\\s)(?:\\b(?:on|over)\\s+)?\\b(${DAY})\\b(?!['’])`, "i");

export type OtherDay = {
  /** "tomorrow", in their words. */
  day?: string;
  /** What they said before the day, or null when they named none. */
  before: string | null;
  rest: string;
};

/** Planned at night for after they sleep, the day being planned is the one they call tomorrow. */
export function readOtherDay(text: string, now: Date, afterSleep = false): OtherDay {
  const plain = text.replace(DEADLINE, " · ");
  const m = plain.match(ANOTHER);
  if (!m) return { before: null, rest: plain };
  const day = m[1].toLowerCase().replace(/\s+/g, " ");
  const isToday =
    (afterSleep && /^(?:tomorrow|tmrw|tmr|kal)$/.test(day)) ||
    (/weekend/.test(day) ? [0, 6].includes(now.getDay()) : day.endsWith(WEEKDAYS[now.getDay()]) && !day.startsWith("next"));
  return { day: isToday ? undefined : day, before: plain.slice(0, m.index), rest: plain.replace(m[0], " ") };
}
