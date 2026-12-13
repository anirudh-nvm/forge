/**
 * Identity before productivity: each day's promises connect to who the user
 * is trying to become. The user names that direction in their own words; the
 * link to commitments is deterministic (their priority areas plus what the
 * direction itself mentions), so it is predictable and explainable.
 */
import type { Commitment } from "../types/commitment";
import { isKept } from "../types/commitment";
import type { LifeSeason } from "../onboarding/OnboardingTypes";
import { PRIORITY_KEYWORDS } from "../brain/PriorityKeywords";

/** Starting points, by life season. The user can always write their own. */
export const DIRECTION_SUGGESTIONS: Record<LifeSeason, string[]> = {
  student: ["interview ready", "consistent with my studies", "healthier"],
  looking_for_work: ["interview ready", "someone who ships projects", "healthier"],
  working_professional: ["great at my work", "healthier", "financially steady"],
  building_something: ["someone who ships", "healthier", "financially steady"],
  taking_a_break: ["healthier", "rested and steady", "someone who keeps promises"],
  other: ["healthier", "someone who keeps promises", "consistent with my work"],
};

/**
 * "I want to become interview ready." -> "interview ready". Keeps the
 * user's words, minus the framing around them.
 */
export function normalizeDirection(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[.!]+$/, "")
    .replace(/^(?:i\s+(?:want|wanna|would like|am trying|'m trying|need)\s+to\s+)?(?:become|becoming|be|get)\s+/, "")
    .trim();
}

// What a direction mentions -> the priority areas it covers.
const DIRECTION_AREAS: { pattern: RegExp; areas: string[] }[] = [
  { pattern: /\b(interview|job|placement|career|intern|hired|employ)/, areas: ["studies", "work", "building"] },
  { pattern: /\b(health|fit|strong|weight|energy|athlet|run|gym)/, areas: ["health"] },
  { pattern: /\b(stud|exam|grade|learn|student|college|class)/, areas: ["studies"] },
  { pattern: /\b(ship|build|startup|founder|product|maker|code|coder|engineer)/, areas: ["building", "work"] },
  { pattern: /\b(money|financ|save|saving|debt|rich|wealth)/, areas: ["finances"] },
  { pattern: /\b(family|friend|relationship|present|partner|parent)/, areas: ["relationships"] },
  { pattern: /\b(work|professional|job|career)/, areas: ["work"] },
  { pattern: /\b(rest|calm|steady|balanced|sleep)/, areas: ["health"] },
];

// Activities the planner knows that belong to an area but aren't in the
// priority keywords (those also steer the prioritizer, so they stay as is).
const EXTRA_KEYWORDS: Record<string, string[]> = {
  studies: ["mock", "test", "practice", "pyqs", "course", "prep", "learning", "writing"],
  work: ["office", "client", "presentation", "admin"],
  building: ["project", "ship", "launch"],
  health: ["meditation", "physio", "stretch", "workout", "swim", "cycling"],
  relationships: ["parents", "mom", "dad"],
  finances: ["bills", "finances"],
};

/** Priority areas that serve a direction: the user's own picks plus what the direction names. */
export function areasFor(direction: string | null, priorities: string[]): string[] {
  const areas = new Set(priorities.filter((p) => p in PRIORITY_KEYWORDS));
  const text = (direction ?? "").toLowerCase();
  for (const { pattern, areas: a } of DIRECTION_AREAS) {
    if (pattern.test(text)) a.forEach((x) => areas.add(x));
  }
  return [...areas];
}

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().split(/[^a-z]+/).filter(Boolean));
}

/** Whether a commitment is part of the direction. */
export function servesDirection(c: Pick<Commitment, "title" | "label">, areas: string[]): boolean {
  const have = words(`${c.title} ${c.label ?? ""}`);
  for (const area of areas) {
    for (const keyword of [...(PRIORITY_KEYWORDS[area] ?? []), ...(EXTRA_KEYWORDS[area] ?? [])]) {
      // multi-word keywords never occur; single words match whole words only
      if (have.has(keyword) || have.has(`${keyword}s`)) return true;
    }
  }
  return false;
}

/** "becoming interview ready", or null when the commitment isn't part of it. */
export function directionFor(
  c: Pick<Commitment, "title" | "label">,
  direction: string | null,
  priorities: string[]
): string | null {
  if (!direction) return null;
  return servesDirection(c, areasFor(direction, priorities)) ? `becoming ${direction}` : null;
}

export type DirectionEvidence = { kept: number; total: number };

/** Of today's answered promises that serve the direction, how many were kept. */
export function directionEvidence(
  commitments: Commitment[],
  direction: string | null,
  priorities: string[]
): DirectionEvidence | null {
  if (!direction) return null;
  const areas = areasFor(direction, priorities);
  const linked = commitments.filter((c) => !c.locked && servesDirection(c, areas));
  if (linked.length === 0) return null;
  return { kept: linked.filter((c) => c.completed && isKept(c)).length, total: linked.length };
}

/** Evidence, said plainly: no praise, no judgement. */
export function directionEvidenceLine(direction: string, e: DirectionEvidence): string {
  const noun = e.total === 1 ? "promise" : "promises";
  return `${e.kept} of ${e.total} ${noun} toward becoming ${direction} kept today.`;
}
