/**
 * What Forge notices over weeks, and when it says so (REFLECTION_PRINCIPLES.md).
 *
 * - Observations are facts grouped from archived days, never judgments:
 *   "gym was kept 9 of the last 10 times it was planned".
 * - Confidence scales with evidence; one bad day is never enough.
 * - One is raised only when every gate passes: confidence above 0.8, not
 *   discussed in the last 14 days, and never after a "not now".
 * - Consistency is celebrated before struggle is discussed.
 * - Each ends with hope or a concrete next step that uses a real feature.
 *
 * Ids are stable ("consistency:gym") so an answer is remembered across days.
 */
import { attemptsFrom, type Attempt, type PastDay } from "../learning/TimingLearning";
import { daysBetween, weekday } from "../day/ForgeDay";
import { promisesOn } from "../day/Promises";
import { MISS_REASONS, type MissReason, isKept } from "../types/commitment";
import { isAbout } from "../brain/PriorityKeywords";
import { areasFor } from "../identity/IdentityLink";

export const WINDOW_DAYS = 28;
export const CONFIDENCE_GATE = 0.8;
export const RECENCY_DAYS = 14;
/** Kept at least this often counts as almost always. */
const ALMOST_ALWAYS = 0.8;
/** A pattern has to show up on this many different days... */
const MIN_DAYS = 7;
/** ...and hold over at least two weeks ("repeated pattern over weeks"). */
const MIN_SPAN_DAYS = 14;

function overWeeks(dates: string[]): boolean {
  const unique = [...new Set(dates)].sort();
  return unique.length >= MIN_DAYS && daysBetween(unique[0], unique[unique.length - 1]) >= MIN_SPAN_DAYS;
}

export type ObservationMemory = Record<string, { status: "confirmed" | "dismissed"; discussedAt?: string }>;

export type Noticed = {
  id: string;
  text: string;
  confidence: number;
  /** Good news first: celebrating outranks discussing a struggle. */
  positive: boolean;
  /** The hopeful close or concrete next step. */
  nextStep: string;
};

/** Confidence from the amount of evidence: 10 attempts clear the gate, 15+ is as sure as it gets. */
export function confidenceFor(sampleSize: number): number {
  return Math.min(0.95, Math.round((0.5 + 0.4 * Math.min(sampleSize / 12, 1) + (sampleSize >= 15 ? 0.05 : 0)) * 100) / 100);
}

function recent(days: PastDay[], today: string): PastDay[] {
  return days.filter((d) => {
    const ago = daysBetween(d.date, today);
    return ago >= 1 && ago <= WINDOW_DAYS;
  });
}

function reasonLabel(reason: MissReason): string {
  return MISS_REASONS.find((r) => r.reason === reason)?.label ?? reason;
}

/** Tries at each promise, by its name as people say it. */
function byName(tries: Attempt[]): Map<string, Attempt[]> {
  const names = new Map<string, Attempt[]>();
  for (const a of tries) {
    const name = a.title.toLowerCase();
    names.set(name, [...(names.get(name) ?? []), a]);
  }
  return names;
}

const keptOf = (tries: { kept: boolean }[]) => tries.filter((a) => a.kept).length;

/** Everything noticed in the last four weeks, before any gate. */
export function noticeFrom(
  days: PastDay[],
  today: string,
  direction: string | null = null,
  priorities: string[] = []
): Noticed[] {
  const window = recent(days, today);
  const found: Noticed[] = [];

  // Consistency, per promise.
  for (const [name, list] of byName(attemptsFrom(window))) {
    if (!overWeeks(list.map((a) => a.date))) continue;
    const kept = keptOf(list);
    const rate = kept / list.length;
    const id = `consistency:${name}`;
    const confidence = confidenceFor(list.length);
    const fact = `${name} was kept ${kept} of the last ${list.length} times it was planned.`;
    if (rate >= ALMOST_ALWAYS) {
      found.push({ id, text: fact, confidence, positive: true, nextStep: "that's what trusting yourself looks like." });
    } else if (rate <= 0.4) {
      const reasons = new Map<MissReason, number>();
      for (const a of list) if (a.missReason) reasons.set(a.missReason, (reasons.get(a.missReason) ?? 0) + 1);
      const [topReason, topCount] = [...reasons].sort((a, b) => b[1] - a[1])[0] ?? [];
      // Name a reason only when it explains at least half of the misses.
      const because = topReason && topCount && topCount * 2 >= list.length - kept ? ` the reason you gave most often: ${reasonLabel(topReason)}.` : "";
      found.push({
        id,
        text: `${fact}${because}`,
        confidence,
        positive: false,
        nextStep: `smaller pieces are easier to start. if it helps, tell me "${name} in 2 sessions" when we plan.`,
      });
    }
  }

  // Identity: promises toward who the user is becoming.
  if (direction) {
    const areas = areasFor(direction, priorities);
    const toward = window.flatMap(({ date, plan }) =>
      promisesOn(plan)
        .filter((c) => c.missReason !== "not_important" && isAbout(c, areas))
        .map((c) => ({ date, kept: isKept(c) }))
    );
    const kept = keptOf(toward);
    if (overWeeks(toward.map((a) => a.date)) && kept / toward.length >= 0.7) {
      found.push({
        id: `identity:${direction.toLowerCase()}`,
        text: `over the last four weeks you kept ${kept} of ${toward.length} promises toward becoming ${direction.toLowerCase()}.`,
        confidence: confidenceFor(toward.length),
        positive: true,
        nextStep: "that's who you said you wanted to become, showing up.",
      });
    }
  }

  return found;
}

/** Whether an observation may be raised today, given what the user already said. */
export function passesGates(o: Noticed, memory: ObservationMemory, today: string): boolean {
  if (o.confidence <= CONFIDENCE_GATE) return false;
  const seen = memory[o.id];
  if (!seen) return true;
  if (seen.status === "dismissed") return false; // "not now" is respected
  if (seen.discussedAt && daysBetween(seen.discussedAt.slice(0, 10), today) < RECENCY_DAYS) return false;
  return true;
}

/** The one thing worth saying today, if anything. Silence is the default. */
export function chooseObservation(
  days: PastDay[],
  memory: ObservationMemory,
  today: string,
  direction: string | null = null,
  priorities: string[] = []
): Noticed | null {
  const candidates = noticeFrom(days, today, direction, priorities).filter((o) => passesGates(o, memory, today));
  candidates.sort((a, b) => Number(b.positive) - Number(a.positive) || b.confidence - a.confidence || a.id.localeCompare(b.id));
  return candidates[0] ?? null;
}

/** The user's answer, remembered: "that's right" confirms, "not now" dismisses. */
export function remember(memory: ObservationMemory, id: string, answer: "confirmed" | "dismissed", now: string): ObservationMemory {
  return { ...memory, [id]: { status: answer, discussedAt: now } };
}

/** Fewer tries than this say nothing about a person. */
const MIN_TRIES = 3;

/** How many of the latest days like today it was planned on went by without it. */
function slippedLately(tries: Attempt[], today: string): number {
  const dates = [...new Set(tries.map((a) => a.date))].filter((d) => weekday(d) === weekday(today)).sort().reverse();
  const kept = dates.findIndex((d) => tries.some((a) => a.date === d && a.kept));
  return kept === -1 ? dates.length : kept;
}

/**
 * A word before planning today: the promise they keep best, and the one most
 * likely to slip. Nothing they asked not to hear about, nothing on thin evidence.
 */
export function beforePlanning(days: PastDay[], memory: ObservationMemory, today: string): string[] {
  const promises = [...byName(attemptsFrom(recent(days, today)))]
    .filter(([name, tries]) => tries.length >= MIN_TRIES && memory[`consistency:${name}`]?.status !== "dismissed")
    .map(([name, tries]) => ({ name, kept: keptOf(tries), of: tries.length, slipped: slippedLately(tries, today) }))
    .sort((a, b) => b.kept / b.of - a.kept / a.of || b.of - a.of || a.name.localeCompare(b.name));

  const best = promises.find((p) => p.kept / p.of >= ALMOST_ALWAYS);
  const slipping = promises.filter((p) => p.slipped >= 2).sort((a, b) => b.slipped - a.slipped)[0];
  const hard = promises.filter((p) => p.kept / p.of < 0.5).pop();
  return [
    ...(best ? [`you almost always keep ${best.name}: ${best.kept} of ${best.of}.`] : []),
    ...(slipping
      ? [`${slipping.name} slipped the last ${slipping.slipped} ${weekday(today)}s it was planned.`]
      : hard
        ? [`${hard.name} has been hard to keep lately: ${hard.kept} of ${hard.of}.`]
        : []),
  ];
}
