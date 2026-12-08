export interface TimeResult {
  startTime?: string;
  endTime?: string;
  approximate?: boolean;
}

const WORD_NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, noon: 12, midnight: 0,
};

function wordToNumber(word: string): number | null {
  const lower = word.toLowerCase();
  if (lower in WORD_NUMBERS) return WORD_NUMBERS[lower];
  if (/^\d{1,2}$/.test(lower)) return parseInt(lower, 10);
  return null;
}

type TimeToken = { hour: number; minute?: number; period?: string };

/**
 * Resolve a token to { hour 1–12, minute, AM/PM }.
 * Unqualified hours default to PM (see applyRange for ranges); 24-hour
 * input such as "17:30" is converted rather than mislabelled.
 */
function resolveToken({ hour, minute = 0, period }: TimeToken): { h: number; m: number; p: "AM" | "PM" } {
  const p = period?.toUpperCase();
  if (p === "AM" || p === "PM") return { h: hour, m: minute, p };
  if (hour === 0) return { h: 12, m: minute, p: "AM" };
  if (hour === 12) return { h: 12, m: minute, p: "PM" };
  if (hour > 12 && hour < 24) return { h: hour - 12, m: minute, p: "PM" };
  return { h: hour, m: minute, p: "PM" };
}

function formatToken(token: TimeToken): string {
  const { h, m, p } = resolveToken(token);
  return `${h}:${String(m).padStart(2, "0")} ${p}`;
}

function parseTimeToken(token: string): TimeToken | null {
  const explicit = token.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM|am|pm)?$/);
  if (explicit) {
    const hour = parseInt(explicit[1], 10);
    const minute = explicit[2] ? parseInt(explicit[2], 10) : 0;
    if (hour > 23 || minute > 59) return null;
    return { hour, minute, period: explicit[3]?.toUpperCase() };
  }

  const wordMatch = token.match(/^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon|midnight)$/i);
  if (wordMatch) {
    return { hour: wordToNumber(wordMatch[1])! };
  }

  return null;
}

function to24(token: TimeToken): number {
  const { h, m, p } = resolveToken(token);
  return (h % 12) + (p === "PM" ? 12 : 0) + m / 60;
}

/**
 * A range like "9 to 5" has no am/pm. Unqualified hours default to PM,
 * which would make the start land after the end (9 PM → 5 PM). When that
 * happens the start must be morning, so read it as AM.
 */
function applyRange(result: TimeResult, s: TimeToken | null, e: TimeToken | null): void {
  let start = s;
  if (start && e && !start.period && start.hour >= 1 && start.hour <= 11) {
    if (to24(start) >= to24(e)) start = { ...start, period: "AM" };
  }
  if (start) result.startTime = formatToken(start);
  if (e) result.endTime = formatToken(e);
}

export function extractTimes(text: string): TimeResult {
  const result: TimeResult = {};

  const fromTo = text.match(/(?:from|between)\s+(\S+)\s+(?:to|and|until|till)\s+(\S+)/i);
  if (fromTo) {
    applyRange(result, parseTimeToken(fromTo[1]), parseTimeToken(fromTo[2]));
    return result;
  }

  const hyphen = text.match(/(\d{1,2}(?::\d{2})?\s*(?:AM|PM|am|pm)?)\s*-\s*(\d{1,2}(?::\d{2})?\s*(?:AM|PM|am|pm)?)/i);
  if (hyphen) {
    applyRange(result, parseTimeToken(hyphen[1]), parseTimeToken(hyphen[2]));
    return result;
  }

  // Bare range without "from": "college 9 to 5", "work 10am till 6".
  // Not a duration or count range such as "2 to 3 hours" or "1 to 2 sessions".
  const bare = text.match(
    /\b(\d{1,2}(?::\d{2})?\s*(?:AM|PM|am|pm)?)\s+(?:to|till|until)\s+(\d{1,2}(?::\d{2})?\s*(?:AM|PM|am|pm)?)\b(?!\s*(?:hours?|hrs?|h\b|minutes?|mins?|m\b|sessions?|times?|pages?|problems?|questions?|chapters?|sets?|reps?|km|miles?))/i
  );
  if (bare) {
    applyRange(result, parseTimeToken(bare[1].trim()), parseTimeToken(bare[2].trim()));
    return result;
  }

  const until = text.match(/(?:until|till)\s+(?:around\s+)?(\S+)/i);
  if (until) {
    const e = parseTimeToken(until[1]);
    if (e) result.endTime = formatToken(e);
    return result;
  }

  const around = text.match(/around\s+(\S+)/i);
  if (around) {
    const e = parseTimeToken(around[1]);
    if (e) {
      result.endTime = formatToken(e);
      result.approximate = true;
    }
    return result;
  }

  const atTime = text.match(/\bat\s+(\d{1,2}(?::\d{2})?\s*(?:AM|PM|am|pm)?|noon|midnight)\b/i);
  if (atTime) {
    const s = parseTimeToken(atTime[1]);
    if (s) result.startTime = formatToken(s);
    return result;
  }

  return result;
}
