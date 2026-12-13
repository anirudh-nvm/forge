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
import type { PastDay } from "../learning/TimingLearning";
import { attemptsFrom } from "../learning/TimingLearning";
import { MISS_REASONS, type Commitment, type MissReason, isKept } from "../types/commitment";
import { areasFor, servesDirection } from "../identity/IdentityLink";
import type { Observation, ObservationStatus, SupportingEvent } from "./ObservationTypes";

export const WINDOW_DAYS = 28;
export const CONFIDENCE_GATE = 0.8;
export const RECENCY_DAYS = 14;
/** A pattern has to show up on this many different days... */
const MIN_DAYS = 7;
/** ...and hold over at least two weeks ("repeated pattern over weeks"). */
const MIN_SPAN_DAYS = 14;

function overWeeks(dates: string[]): boolean {
  const unique = [...new Set(dates)].sort();
  return unique.length >= MIN_DAYS && daysBetween(unique[0], unique[unique.length - 1]) >= MIN_SPAN_DAYS;
}

export type ObservationMemory = Record<string, { status: ObservationStatus; discussedAt?: string }>;

export type Noticed = Observation & {
  /** Good news first: celebrating outranks discussing a struggle. */
  positive: boolean;
  /** The hopeful close or concrete next step. */
  nextStep: string;
};

/** Confidence from the amount of evidence: 10 attempts clear the gate, 15+ is as sure as it gets. */
export function confidenceFor(sampleSize: number): number {
  return Math.min(0.95, Math.round((0.5 + 0.4 * Math.min(sampleSize / 12, 1) + (sampleSize >= 15 ? 0.05 : 0)) * 100) / 100);
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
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

function events(list: { date: string; title: string; kept: boolean }[]): SupportingEvent[] {
  return list.map((a, i) => ({
    id: `${a.date}:${a.title}:${i}`,
    timestamp: `${a.date}T12:00:00.000Z`,
    type: a.kept ? "completed" : "skipped",
    title: a.title,
  }));
}

function observation(
  id: string,
  category: Observation["category"],
  text: string,
  evidence: { date: string; title: string; kept: boolean }[],
  extra: Pick<Noticed, "positive" | "nextStep"> & { commitmentTitle?: string }
): Noticed {
  const supportingEvents = events(evidence);
  return {
    id,
    category,
    text,
    confidence: confidenceFor(evidence.length),
    supportingEvents,
    firstSeen: supportingEvents[0]?.timestamp ?? "",
    lastSeen: supportingEvents[supportingEvents.length - 1]?.timestamp ?? "",
    status: "new",
    metadata: {
      commitmentTitle: extra.commitmentTitle,
      sampleSize: evidence.length,
      trendDirection: extra.positive ? "up" : "down",
    },
    positive: extra.positive,
    nextStep: extra.nextStep,
  };
}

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
  const byTitle = new Map<string, ReturnType<typeof attemptsFrom>>();
  for (const a of attemptsFrom(window)) {
    byTitle.set(a.title, [...(byTitle.get(a.title) ?? []), a]);
  }
  for (const [title, list] of byTitle) {
    if (!overWeeks(list.map((a) => a.date))) continue;
    const kept = list.filter((a) => a.kept).length;
    const rate = kept / list.length;
    const name = title.toLowerCase();
    const fact = `${name} was kept ${kept} of the last ${list.length} times it was planned.`;
    if (rate >= 0.8) {
      found.push(
        observation(`consistency:${name}`, "consistency", fact, list, {
          positive: true,
          nextStep: "that's what trusting yourself looks like.",
          commitmentTitle: title,
        })
      );
    } else if (rate <= 0.4) {
      const reasons = new Map<MissReason, number>();
      for (const a of list) if (a.missReason) reasons.set(a.missReason, (reasons.get(a.missReason) ?? 0) + 1);
      const [topReason, topCount] = [...reasons].sort((a, b) => b[1] - a[1])[0] ?? [];
      // Name a reason only when it explains at least half of the misses.
      const because = topReason && topCount && topCount * 2 >= list.length - kept ? ` the reason you gave most often: ${reasonLabel(topReason)}.` : "";
      found.push(
        observation(`consistency:${name}`, "consistency", `${fact}${because}`, list, {
          positive: false,
          nextStep: `smaller pieces are easier to start. if it helps, tell me "${name} in 2 sessions" when we plan.`,
          commitmentTitle: title,
        })
      );
    }
  }

  // Identity: promises toward who the user is becoming.
  if (direction) {
    const areas = areasFor(direction, priorities);
    const toward: { date: string; title: string; kept: boolean }[] = [];
    for (const { date, plan } of window) {
      for (const c of plan.commitments as Commitment[]) {
        if (c.locked || c.missReason === "not_important" || !servesDirection(c, areas)) continue;
        toward.push({ date, title: c.title, kept: c.completed && isKept(c) });
      }
    }
    const kept = toward.filter((a) => a.kept).length;
    if (overWeeks(toward.map((a) => a.date)) && kept / Math.max(1, toward.length) >= 0.7) {
      found.push(
        observation(
          `identity:${direction.toLowerCase()}`,
          "identity",
          `over the last four weeks you kept ${kept} of ${toward.length} promises toward becoming ${direction.toLowerCase()}.`,
          toward,
          { positive: true, nextStep: "that's who you said you wanted to become, showing up." }
        )
      );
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
