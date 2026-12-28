export type ExperimentStatus = "proposed" | "active" | "completed" | "cancelled";

export type ExperimentOutcome = "successful" | "failed" | "inconclusive";

export interface ExperimentMetric {
  name: string;
  baseline: number;
  target: number;
  actual?: number;
}

export interface Experiment {
  id: string;
  title: string;
  hypothesis: string;
  commitmentTitle: string;
  status: ExperimentStatus;
  startDate: string;
  endDate: string;
  metrics: ExperimentMetric[];
  outcome?: ExperimentOutcome;
  createdAt: string;
  closedAt?: string;
  /** For timing experiments: the time of day being tried. */
  window?: "morning" | "afternoon" | "evening";
  /** Set when the user chose to keep a finished experiment's change. */
  adopted?: boolean;
}
