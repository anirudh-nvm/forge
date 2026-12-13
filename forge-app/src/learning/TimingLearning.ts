/**
 * Learning from evidence, deterministically.
 *
 * Forge looks at what actually happened on past days and, when one time of
 * day clearly works better for a promise than where it usually lands,
 * proposes a small experiment: "try gym in the evening for a week". The user
 * chooses. While the experiment runs, the planner prefers that window. When
 * it ends, Forge reports what happened and asks whether to keep it. Nothing
 * changes without permission, and nothing here depends on AI.
 */
import type { TodayPlan } from "../types/todayPlan";
import type { Commitment, MissReason } from "../types/commitment";
import { isKept } from "../types/commitment";
import type { Experiment, ExperimentOutcome } from "../memory/ExperimentTypes";
import { parseTimeToMinutes } from "../utils/timeUtils";

export type TimeWindow = "morning" | "afternoon" | "evening";

/** One past attempt at a promise. */
export type Attempt = {
  title: string;
  date: string;
  window: TimeWindow;
  kept: boolean;
  missReason?: MissReason;
};

export type TimingInsight = {
  title: string;
  from: TimeWindow;
  to: TimeWindow;
  fromKept: number;
  fromTotal: number;
  toKept: number;
  toTotal: number;
};

/** An archived day: its date and the plan as it stood at the end. */
export type PastDay = { date: string; plan: TodayPlan };

const SESSION_SUFFIX = / \(session \d+\/\d+\)$/;
export const EXPERIMENT_DAYS = 7;

// Enough evidence that a difference is worth a week's experiment.
const MIN_ATTEMPTS = 4;
const MIN_IN_WINDOW = 2;
const MIN_RATE_GAP = 0.34;

export function windowOf(startTime: string): TimeWindow {
  const minutes = parseTimeToMinutes(startTime);
  if (minutes < 12 * 60) return "morning";
  if (minutes < 17 * 60) return "afternoon";
  return "evening";
}

export function baseTitle(title: string): string {
  return title.replace(SESSION_SUFFIX, "");
}

/**
 * Past attempts at flexible promises. Fixed events (college, meetings) are
 * not the user's to move, so they teach nothing about timing. A promise that
 * was let go as "not important anymore" was a choice, not a miss.
 */
export function attemptsFrom(days: PastDay[]): Attempt[] {
  const attempts: Attempt[] = [];
  for (const { date, plan } of days) {
    for (const c of plan.commitments as Commitment[]) {
      if (c.locked || c.missReason === "not_important") continue;
      attempts.push({
        title: baseTitle(c.title),
        date,
        window: windowOf(c.startTime),
        kept: c.completed && isKept(c),
        missReason: c.missReason,
      });
    }
  }
  return attempts;
}

function rate(kept: number, total: number): number {
  return total === 0 ? 0 : kept / total;
}

/**
 * The clearest timing pattern in the evidence, if any: a promise usually
 * planned in one window but kept far more often in another. Titles with an
 * experiment already running or decided are skipped.
 */
export function findTimingInsight(attempts: Attempt[], skipTitles: string[] = []): TimingInsight | null {
  const skip = new Set(skipTitles.map((t) => t.toLowerCase()));
  const byTitle = new Map<string, Attempt[]>();
  for (const a of attempts) {
    if (skip.has(a.title.toLowerCase())) continue;
    byTitle.set(a.title, [...(byTitle.get(a.title) ?? []), a]);
  }

  let best: { insight: TimingInsight; strength: number } | null = null;
  for (const [title, list] of byTitle) {
    if (list.length < MIN_ATTEMPTS) continue;
    const stats = new Map<TimeWindow, { kept: number; total: number }>();
    for (const a of list) {
      const s = stats.get(a.window) ?? { kept: 0, total: 0 };
      s.total += 1;
      if (a.kept) s.kept += 1;
      stats.set(a.window, s);
    }
    const ranked = [...stats.entries()].sort((a, b) => b[1].total - a[1].total);
    const [from, fromStats] = ranked[0];
    for (const [to, toStats] of ranked.slice(1)) {
      if (fromStats.total < MIN_IN_WINDOW || toStats.total < MIN_IN_WINDOW) continue;
      const gap = rate(toStats.kept, toStats.total) - rate(fromStats.kept, fromStats.total);
      if (gap < MIN_RATE_GAP) continue;
      const strength = gap * Math.min(fromStats.total, toStats.total);
      if (!best || strength > best.strength) {
        best = {
          strength,
          insight: {
            title,
            from,
            to,
            fromKept: fromStats.kept,
            fromTotal: fromStats.total,
            toKept: toStats.kept,
            toTotal: toStats.total,
          },
        };
      }
    }
  }
  return best?.insight ?? null;
}

function times(kept: number, total: number): string {
  return `${kept} of ${total} time${total === 1 ? "" : "s"}`;
}

const IN_WINDOW: Record<TimeWindow, string> = {
  morning: "in the morning",
  afternoon: "in the afternoon",
  evening: "in the evening",
};

/** What Forge says when proposing the experiment: evidence first, then a choice. */
export function insightQuestion(i: TimingInsight): string {
  const name = i.title.toLowerCase();
  return (
    `one thing i noticed: you kept ${name} ${times(i.toKept, i.toTotal)} ${IN_WINDOW[i.to]}, ` +
    `but ${times(i.fromKept, i.fromTotal)} ${IN_WINDOW[i.from]}. ` +
    `want to try ${name} ${IN_WINDOW[i.to]} for a week?`
  );
}

/** The experiment record for an accepted insight. */
export function experimentFor(i: TimingInsight): {
  title: string;
  hypothesis: string;
  commitmentTitle: string;
  durationDays: number;
  window: TimeWindow;
  baselineRate: number;
} {
  return {
    title: `${i.title} ${IN_WINDOW[i.to]}`,
    hypothesis: `${i.title.toLowerCase()} is kept more often ${IN_WINDOW[i.to]} than ${IN_WINDOW[i.from]}.`,
    commitmentTitle: i.title,
    durationDays: EXPERIMENT_DAYS,
    window: i.to,
    baselineRate: rate(i.fromKept, i.fromTotal),
  };
}

/**
 * Planner preferences from experiments: running ones, and finished ones the
 * user chose to keep. Keyed by lower-case canonical title.
 */
export function preferredWindows(experiments: Experiment[]): Record<string, TimeWindow> {
  const prefs: Record<string, TimeWindow> = {};
  for (const e of experiments) {
    if (!e.window) continue;
    if (e.status === "active" || (e.status === "completed" && e.adopted)) {
      prefs[e.commitmentTitle.toLowerCase()] = e.window;
    }
  }
  return prefs;
}

export type ExperimentResult = {
  outcome: ExperimentOutcome;
  kept: number;
  total: number;
};

/** How a finished experiment went, from the attempts made while it ran. */
export function evaluateExperiment(e: Experiment, attempts: Attempt[]): ExperimentResult {
  const during = attempts.filter(
    (a) =>
      a.title.toLowerCase() === e.commitmentTitle.toLowerCase() &&
      a.date >= e.startDate &&
      a.date <= e.endDate &&
      // Only tries at the time being tested count: on a day it had to go elsewhere, the experiment didn't run.
      (!e.window || a.window === e.window)
  );
  const kept = during.filter((a) => a.kept).length;
  const total = during.length;
  if (total < 3) return { outcome: "inconclusive", kept, total };
  const baseline = e.metrics.find((m) => m.name === "kept_rate")?.baseline ?? 0;
  return { outcome: rate(kept, total) >= baseline + 0.2 ? "successful" : "failed", kept, total };
}

/** What Forge says when an experiment ends: what happened, then a choice. */
export function experimentResultQuestion(e: Experiment, r: ExperimentResult): string {
  const name = e.commitmentTitle.toLowerCase();
  const where = e.window ? ` ${IN_WINDOW[e.window]}` : "";
  if (r.outcome === "successful") {
    return `the ${name}${where} experiment worked: you kept it ${times(r.kept, r.total)}. want to keep planning it that way?`;
  }
  if (r.outcome === "failed") {
    return `the ${name}${where} experiment didn't change much: ${times(r.kept, r.total)}. that's useful to know. want to keep it anyway?`;
  }
  if (e.window) {
    return `the ${name}${where} week ended with only ${r.total} day${r.total === 1 ? "" : "s"} it fit ${IN_WINDOW[e.window]}, not enough to tell. want to keep planning it that way when it fits?`;
  }
  return `the ${name}${where} week ended without enough days to tell (${times(r.kept, r.total)}). want to keep planning it that way?`;
}
