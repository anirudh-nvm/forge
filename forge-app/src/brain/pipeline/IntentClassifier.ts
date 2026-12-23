import type { StructuredConstraint } from "../types";
import { extractEntities, type EntityMatch } from "./EntityExtractor";
import { extractQuantity } from "./QuantityExtractor";
import { extractTimes } from "./TimeExtractor";
import { extractConstraints } from "./ConstraintExtractor";
import { detectDayExpression } from "./TimeExpressions";
import { DEFAULT_ANCHOR_TIMES } from "../../day/DayAnchorEngine";

export type IntentType = "fixed_event" | "task" | "ignore";

export interface ClassifiedSentence {
  original: string;
  cleaned: string;
  intent: IntentType;
  entity: string | null;
  /** The user's own words for the entity, when they say more than its canonical name. */
  label?: string;
  startTime?: string;
  endTime?: string;
  approximate?: boolean;
  quantity?: number;
  unit?: string;
  /** "in 2 sessions", "3 sessions of dsa": how many blocks to split the time into. */
  sessionCount?: number;
  constraints: StructuredConstraint[];
  daysFromNow?: number;
}

const MEAL_DURATIONS: Record<string, number> = {
  dinner: 60,
  lunch: 60,
  breakfast: 30,
};

function computeMealEnd(mealKey: string, startTime: string): string {
  const match = startTime.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM|am|pm)/i);
  if (!match) return startTime;
  let hours = parseInt(match[1], 10);
  const minutes = match[2] ? parseInt(match[2], 10) : 0;
  const period = match[3]?.toUpperCase();
  if (period === "PM" && hours !== 12) hours += 12;
  if (period === "AM" && hours === 12) hours = 0;
  const totalMinutes = hours * 60 + minutes + (MEAL_DURATIONS[mealKey] ?? 60);
  const endH = Math.floor(totalMinutes / 60) % 24;
  const endM = totalMinutes % 60;
  const endPeriod = endH >= 12 ? "PM" : "AM";
  const displayH = endH > 12 ? endH - 12 : endH === 0 ? 12 : endH;
  return endM === 0 ? `${displayH}:00 ${endPeriod}` : `${displayH}:${String(endM).padStart(2, "0")} ${endPeriod}`;
}

const WRITTEN_PERIOD = /\d\s*(?:am|pm|a\.m\.|p\.m\.)\b|\b(?:noon|midnight|morning|afternoon|evening|night|tonight)\b/i;

/**
 * Unqualified hours are read as PM, which puts "breakfast at 8" and
 * "lunch at 10" in the evening. When the user didn't write am/pm, pick
 * the period that fits the meal.
 */
function mealPeriod(mealKey: string, time: string | undefined): string | undefined {
  if (!time) return time;
  const m = time.match(/^(\d{1,2})(:\d{2})\s*(AM|PM)$/);
  if (!m) return time;
  const hour = parseInt(m[1], 10);
  const morning =
    (mealKey === "breakfast" && hour >= 4 && hour <= 11) ||
    (mealKey === "lunch" && hour >= 10 && hour <= 11);
  return morning ? `${hour}${m[2]} AM` : time;
}

function hasExplicitTime(text: string): boolean {
  return /\d{1,2}\s*(?:am|pm)?\s*-\s*\d{1,2}\s*(?:am|pm)?/i.test(text)
    || /(?:from|between)\s+\d/.test(text)
    || /(?:until|till)\s+\d/.test(text)
    || /\bat\s+\d/.test(text)
    || /(?:from|between)\s+\w+\s+(?:to|and|until|till)\s+\w+/i.test(text);
}

/**
 * The activity a sentence is about. An entity that only appears as the
 * reference point of a constraint ("decompress right after college") is
 * not the activity — scheduling it would duplicate the reference event.
 */
function resolveSubject(cleaned: string, constraints: StructuredConstraint[]): EntityMatch | null {
  const targets = new Set(constraints.map(c => c.target?.toLowerCase()).filter(Boolean));
  return extractEntities(cleaned).find(e => !targets.has(e.normalized.toLowerCase())) ?? null;
}

const TITLE_STOP_WORDS = new Set([
  "i", "i'll", "i'm", "im", "need", "needs", "want", "wanna", "have", "got", "gotta", "will",
  "should", "must", "gonna", "going", "to", "do", "some", "a", "an", "the", "for", "of",
  "about", "around", "like", "maybe", "also", "then", "and", "just", "least", "at", "or", "so",
  "more", "less", "roughly", "approximately", "minimum", "max", "spend", "with", "me",
]);

// Phrases that place a task in time rather than name it.
const WHEN_CLAUSE =
  /\b(?:in the (?:morning|afternoon|evening|night)|before|after|by|until|till|tonight|today|tomorrow|this (?:morning|afternoon|evening)|every|each|later|soon|first|at night|at noon)\b.*$/i;

/**
 * Title for an activity the entity list doesn't know, such as
 * "45 mins of guitar" -> "Guitar" or "write blog post for 90 minutes" ->
 * "Write blog post". Returns null when nothing meaningful is left.
 */
export function deriveTitle(cleaned: string, quantityRaw: string): string | null {
  const words = cleaned
    .replace(quantityRaw, " ")
    .replace(WHEN_CLAUSE, " ")
    .replace(/[^a-z' ]/gi, " ")
    .split(/\s+/)
    .filter(Boolean);
  while (words.length && TITLE_STOP_WORDS.has(words[0].toLowerCase())) words.shift();
  while (words.length && TITLE_STOP_WORDS.has(words[words.length - 1].toLowerCase())) words.pop();
  if (words.length === 0 || words.length > 4) return null;
  const title = words.join(" ").toLowerCase();
  return title.charAt(0).toUpperCase() + title.slice(1);
}

const CLOCK = "(?:\\d{1,2}(?::\\d{2})?\\s*(?:am|pm)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon|midnight)";
const TIME_CLAUSE = new RegExp(
  `\\b(?:(?:from|between)\\s+)?${CLOCK}\\s*(?:-|to|till|until|and)\\s*${CLOCK}\\b|\\bat\\s+${CLOCK}\\b`,
  "gi"
);
// "i woke up at 7" and "it was over at 5" talk about the day; they don't plan it.
const TALKING = /\b(?:i|i'm|im|it|it's|he|she|they|we|was|were|is|are|woke|slept|got|felt|feel|usually|always|never|not|don't|didn't)\b/i;

/**
 * Title for a timed activity the entity list doesn't know: "maths 9am to
 * 10:30am" -> "Maths", "dentist at 4pm" -> "Dentist". Without it, most of a
 * class timetable was silently dropped.
 */
function deriveTimedTitle(cleaned: string, times: { startTime?: string; endTime?: string }): string | null {
  if (!times.startTime || TALKING.test(cleaned)) return null;
  return deriveTitle(cleaned.replace(TIME_CLAUSE, " "), "");
}

// Words that end a label: they place or qualify the activity rather than name it.
const LABEL_STOP = new Set([
  ...TITLE_STOP_WORDS, "from", "to", "till", "until", "by", "before", "after", "in", "on",
  "into", "during", "then", "but", "every", "each", "today", "tonight", "tomorrow", "morning",
  "afternoon", "evening", "night", "noon", "am", "pm", "hour", "hours", "hr", "hrs", "min",
  "mins", "minute", "minutes", "while", "when", "if", "because", "is", "are", "was", "be",
  "it", "this", "that", "my", "again", "first", "later", "quickly", "now",
]);

/**
 * The user's own words for a matched entity: "call mom" (-> Call Parents),
 * "study physics" (-> Study), "netflix" (-> Movie). The match is extended by
 * up to two following words that name the subject ("physics", "chapter").
 * Returns undefined when the words add nothing to the canonical name.
 */
const NUMBERED = /^(?:chapter|chapters|ch|unit|lesson|lecture|module|part|section|week|problem|set)$/;

export function deriveLabel(cleaned: string, match: EntityMatch): string | undefined {
  const rest = cleaned.slice(match.end).match(/^(?:\s+[a-z0-9][a-z0-9'-]*){0,3}/i)?.[0] ?? "";
  const extra: string[] = [];
  for (const w of rest.trim().split(/\s+/).filter(Boolean)) {
    const lw = w.toLowerCase();
    // A number only belongs to the name after a word like "chapter 4".
    if (/^\d+$/.test(lw)) {
      if (NUMBERED.test(extra[extra.length - 1] ?? "")) { extra.push(lw); continue; }
      break;
    }
    if (/^\d+(?:am|pm)$/.test(lw)) break; // "college 9am to 5pm" is College.
    if (extra.length >= 2 || LABEL_STOP.has(lw) || extractEntities(lw).length > 0) break;
    extra.push(lw);
  }
  // A lone keyword ("read", "dsa", "netflix") says nothing the canonical name doesn't.
  // One class is not a day of college, so that keeps their word.
  const oneClass = /^(?:class|lecture|seminar)$/i.test(match.original);
  if (extra.length === 0 && !/\s/.test(match.original.trim()) && !oneClass) return undefined;
  const phrase = [match.original.toLowerCase(), ...extra].join(" ").replace(/\s+/g, " ").trim();
  if (!phrase || phrase === match.normalized.toLowerCase()) return undefined;
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

const COUNT_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, a: 1 };
const SESSION_NOUN = "(?:sessions?|blocks?|chunks?|parts?|sittings?)";
const SESSIONS_SPLIT = new RegExp(`\\b(?:in|into|over|across|as)\\s+(\\d+|two|three|four|five)\\s+${SESSION_NOUN}\\b`, "i");
const SESSIONS_OF = new RegExp(`\\b(\\d+|two|three|four|five)\\s+${SESSION_NOUN}\\s+of\\b`, "i");
const PER_SESSION = /\b(?:each|per\s+session|a\s+session|apiece)\b/i;

/**
 * Number of sessions a sentence asks for, and whether its duration is per
 * session ("2 sessions of dsa, 90 minutes each") rather than in total.
 */
export function extractSessions(text: string): { count: number; perSession: boolean } | null {
  const m = text.match(SESSIONS_SPLIT) ?? text.match(SESSIONS_OF);
  if (!m) return null;
  const raw = m[1].toLowerCase();
  const count = /^\d+$/.test(raw) ? parseInt(raw, 10) : COUNT_WORDS[raw];
  if (!count || count < 2 || count > 6) return null;
  return { count, perSession: PER_SESSION.test(text) };
}

export function classifySentence(cleaned: string, original: string): ClassifiedSentence {
  const times = extractTimes(cleaned);
  const quantity = extractQuantity(cleaned);
  const sessions = extractSessions(cleaned);
  const constraints = extractConstraints(cleaned);
  // A stated duration is a strong sign of a task even when the activity
  // isn't in the entity list; without this it was silently dropped.
  const subject = resolveSubject(cleaned, constraints);
  const entity =
    subject?.normalized ??
    (quantity?.unit === "minutes" ? deriveTitle(cleaned, quantity.raw) : deriveTimedTitle(cleaned, times));
  const label = subject ? deriveLabel(cleaned, subject) : undefined;
  const hasTime = hasExplicitTime(cleaned);
  const { daysFromNow } = detectDayExpression(cleaned);

  let intent: IntentType = "ignore";
  let anchorTime: string | undefined;
  let mealKey: string | undefined;

  if (entity) {
    const mealMap: Record<string, string> = {
      Dinner: "dinner",
      Lunch: "lunch",
      Breakfast: "breakfast",
    };
    mealKey = mealMap[entity];
    if (mealKey && !WRITTEN_PERIOD.test(cleaned)) {
      times.startTime = mealPeriod(mealKey, times.startTime);
      times.endTime = mealPeriod(mealKey, times.endTime);
    }
    if (mealKey && !hasTime && !times.startTime && !times.endTime) {
      intent = "fixed_event";
      anchorTime = DEFAULT_ANCHOR_TIMES[mealKey as keyof typeof DEFAULT_ANCHOR_TIMES];
    } else if (hasTime || times.startTime || times.endTime) {
      intent = "fixed_event";
    } else {
      intent = "task";
    }
  }

  return {
    original,
    cleaned,
    intent,
    entity,
    label,
    startTime: times.startTime || anchorTime,
    endTime: times.endTime || (mealKey && anchorTime ? computeMealEnd(mealKey, anchorTime) : undefined),
    approximate: times.approximate,
    quantity: sessions?.perSession && quantity?.unit === "minutes" ? quantity.value * sessions.count : quantity?.value,
    sessionCount: sessions?.count,
    unit: quantity?.unit,
    constraints,
    daysFromNow: daysFromNow > 0 ? daysFromNow : undefined,
  };
}
