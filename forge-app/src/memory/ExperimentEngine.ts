import type { Experiment, ExperimentMetric, ExperimentOutcome } from "./ExperimentTypes";
import { StorageEngine } from "../storage/StorageEngine";
import { addDays, forgeDate } from "../day/ForgeDay";

let experiments: Experiment[] = [];
let loaded = false;

function generateId(): string {
  return `exp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function persist(): void {
  StorageEngine.saveExperiments(experiments).catch(() => {});
}

function todayStr(): string {
  return forgeDate();
}

export async function loadExperiments(): Promise<void> {
  if (loaded) return;
  experiments = await StorageEngine.loadExperiments();
  loaded = true;
}

export function getAll(): Experiment[] {
  return [...experiments];
}

export function getActive(): Experiment[] {
  return experiments.filter((e) => e.status === "active");
}

export function create(params: {
  title: string;
  hypothesis: string;
  commitmentTitle: string;
  durationDays: number;
  metrics: ExperimentMetric[];
  window?: Experiment["window"];
}): Experiment {
  const startDate = todayStr();

  const experiment: Experiment = {
    id: generateId(),
    title: params.title,
    hypothesis: params.hypothesis,
    commitmentTitle: params.commitmentTitle,
    status: "proposed",
    startDate,
    endDate: addDays(startDate, params.durationDays),
    metrics: params.metrics.map((m) => ({ ...m })),
    window: params.window,
    createdAt: new Date().toISOString(),
  };

  experiments.push(experiment);
  persist();
  return experiment;
}

export function activate(id: string): Experiment | undefined {
  const experiment = experiments.find((e) => e.id === id);
  if (!experiment || experiment.status !== "proposed") return undefined;

  experiment.status = "active";
  experiment.startDate = todayStr();
  persist();
  return experiment;
}

export function updateMetric(
  id: string,
  metricName: string,
  actual: number
): Experiment | undefined {
  const experiment = experiments.find((e) => e.id === id);
  if (!experiment) return undefined;

  const metric = experiment.metrics.find((m) => m.name === metricName);
  if (!metric) return undefined;

  metric.actual = actual;
  persist();
  return experiment;
}

export function close(
  id: string,
  outcome: ExperimentOutcome
): Experiment | undefined {
  const experiment = experiments.find((e) => e.id === id);
  if (!experiment || experiment.status !== "active") return undefined;

  experiment.status = "completed";
  experiment.outcome = outcome;
  experiment.closedAt = new Date().toISOString();
  persist();
  return experiment;
}

/** Records the user's choice to keep (or not) a finished experiment's change. */
export function setAdopted(id: string, adopted: boolean): Experiment | undefined {
  const experiment = experiments.find((e) => e.id === id);
  if (!experiment || experiment.status !== "completed") return undefined;
  experiment.adopted = adopted;
  persist();
  return experiment;
}

export function cancel(id: string): Experiment | undefined {
  const experiment = experiments.find((e) => e.id === id);
  if (!experiment || experiment.status === "completed") return undefined;

  experiment.status = "cancelled";
  experiment.closedAt = new Date().toISOString();
  persist();
  return experiment;
}

export function reset(): void {
  experiments = [];
  loaded = false;
}
