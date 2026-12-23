import { extractEntities } from "./EntityExtractor";

const BASE_SPLIT = /[,.;!\n]+/;
const CONJUNCTION_SPLIT = /\b(and|then|also|plus)\b/gi;

const ANCHOR_ENTITIES = new Set([
  "Dinner",
  "Breakfast",
  "Lunch",
  "Bedtime",
  "Wake",
]);

function hasEntity(text: string): boolean {
  return extractEntities(text).length > 0;
}

function splitConjunctions(sentence: string): string[] {
  const parts = sentence.split(CONJUNCTION_SPLIT);
  if (parts.length <= 1) return [sentence];

  const result: string[] = [];
  let buffer = "";

  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;

    if (buffer && hasEntity(trimmed)) {
      result.push(buffer);
      buffer = trimmed;
    } else {
      buffer = buffer ? `${buffer} ${trimmed}` : trimmed;
    }
  }

  if (buffer) result.push(buffer);
  return result;
}

// "groceries after work": "work" is where the task sits, not a second task.
// "with" names who it's with ("call with friend"), not a second activity.
const RELATION_BEFORE = /\b(?:after|before|until|till|by|following|around|during|with)\s+(?:my\s+|the\s+|a\s+)?$/i;

function splitMultiEntity(sentence: string): string[] {
  const entities = extractEntities(sentence).filter(
    (m) =>
      !ANCHOR_ENTITIES.has(m.normalized) &&
      !RELATION_BEFORE.test(sentence.slice(0, m.start))
  );

  if (entities.length <= 1) return [sentence];

  const parts: string[] = [];
  let segmentStart: number | null = null;

  for (let i = 0; i < entities.length; i++) {
    const isAdjacent = i > 0 && entities[i].start - entities[i - 1].end <= 1;
    if (isAdjacent) continue;
    // Text before the first activity belongs to it ("i have gym ...").
    if (segmentStart !== null) parts.push(sentence.slice(segmentStart, entities[i].start).trim());
    segmentStart = i === 0 ? 0 : entities[i].start;
  }
  parts.push(sentence.slice(segmentStart ?? 0).trim());

  return parts.filter(Boolean);
}

/** "7:00 p.m." is one time, not the end of a sentence. */
function plainPeriods(text: string): string {
  return text.replace(/(\d)\s*([ap])\.\s?m\b\.?/gi, "$1$2m").replace(/(\d)\s+([ap]m)\b/gi, "$1$2");
}

export function splitSentences(text: string): string[] {
  const sentences: string[] = [];

  for (const raw of plainPeriods(text).split(BASE_SPLIT)) {
    const cleaned = raw.trim();
    if (cleaned.length === 0) continue;

    for (const sentence of splitConjunctions(cleaned)) {
      sentences.push(...splitMultiEntity(sentence));
    }
  }

  return sentences;
}
