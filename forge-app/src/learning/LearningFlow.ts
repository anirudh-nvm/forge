/**
 * When Forge brings up what it has learned, and what it does with the answer.
 * At most one thing per planning conversation: an experiment that just ended,
 * otherwise a new pattern worth trying. The user always decides.
 */
import * as ExperimentEngine from "../memory/ExperimentEngine";
import type { Experiment } from "../memory/ExperimentTypes";
import { StorageEngine } from "../storage/StorageEngine";
import {
  attemptsFrom,
  evaluateExperiment,
  experimentFor,
  experimentResultQuestion,
  findTimingInsight,
  insightQuestion,
  preferredWindows,
  type ExperimentResult,
  type PastDay,
  type TimeWindow,
  type TimingInsight,
} from "./TimingLearning";

export type LearningPrompt =
  | { kind: "result"; question: string; experiment: Experiment; result: ExperimentResult }
  | { kind: "proposal"; question: string; insight: TimingInsight };

// After the user declines or finishes an experiment, don't raise the same
// promise again for a while.
const QUIET_DAYS = 14;

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

/**
 * Promises Forge won't propose a timing experiment for today: one is running
 * or kept, or the user answered one recently.
 */
export function titlesNotToPropose(experiments: Experiment[], today: string): string[] {
  return experiments
    .filter(
      (e) =>
        e.status === "active" ||
        e.status === "proposed" ||
        (e.status === "completed" && e.adopted) ||
        daysBetween((e.closedAt ?? e.createdAt).slice(0, 10), today) < QUIET_DAYS
    )
    .map((e) => e.commitmentTitle);
}

/** Pure: decide what, if anything, to bring up today. */
export function chooseLearningPrompt(
  days: PastDay[],
  experiments: Experiment[],
  today: string
): LearningPrompt | null {
  const attempts = attemptsFrom(days);

  const ended = experiments.find((e) => e.status === "active" && e.endDate < today);
  if (ended) {
    const result = evaluateExperiment(ended, attempts);
    return { kind: "result", question: experimentResultQuestion(ended, result), experiment: ended, result };
  }

  const insight = findTimingInsight(attempts, titlesNotToPropose(experiments, today));
  return insight ? { kind: "proposal", question: insightQuestion(insight), insight } : null;
}

export async function loadLearningPrompt(today: string): Promise<LearningPrompt | null> {
  await ExperimentEngine.loadExperiments();
  const archives = await StorageEngine.loadDayArchives();
  return chooseLearningPrompt(
    archives.map((a) => ({ date: a.date, plan: a.plan })),
    ExperimentEngine.getAll(),
    today
  );
}

/** The user said yes to trying it: start the experiment. */
export function acceptProposal(insight: TimingInsight): Experiment | undefined {
  const spec = experimentFor(insight);
  const exp = ExperimentEngine.create({
    title: spec.title,
    hypothesis: spec.hypothesis,
    commitmentTitle: spec.commitmentTitle,
    durationDays: spec.durationDays,
    window: spec.window,
    metrics: [{ name: "kept_rate", baseline: spec.baselineRate, target: Math.min(1, spec.baselineRate + 0.2) }],
  });
  return ExperimentEngine.activate(exp.id);
}

/** The user said not now: remember that, so Forge doesn't keep asking. */
export function declineProposal(insight: TimingInsight): void {
  const spec = experimentFor(insight);
  const exp = ExperimentEngine.create({
    title: spec.title,
    hypothesis: spec.hypothesis,
    commitmentTitle: spec.commitmentTitle,
    durationDays: spec.durationDays,
    window: spec.window,
    metrics: [],
  });
  ExperimentEngine.cancel(exp.id);
}

/** Close a finished experiment with its result and the user's choice. */
export function resolveExperiment(experiment: Experiment, result: ExperimentResult, keep: boolean): void {
  if (result.total > 0) {
    ExperimentEngine.updateMetric(experiment.id, "kept_rate", result.kept / result.total);
  }
  ExperimentEngine.close(experiment.id, result.outcome);
  ExperimentEngine.setAdopted(experiment.id, keep);
}

/** Time-of-day preferences for today's plan, from running and kept experiments. */
export async function loadPreferredWindows(): Promise<Record<string, TimeWindow>> {
  await ExperimentEngine.loadExperiments();
  return preferredWindows(ExperimentEngine.getAll());
}
