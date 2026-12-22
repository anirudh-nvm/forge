/**
 * What Forge may bring up in conversation: facts counted from archived days,
 * never the model's own impressions. The model only decides how to say them.
 */
import type { Experiment } from "../memory/ExperimentTypes";
import { attemptsFrom, type Attempt, type PastDay, type TimeWindow } from "../learning/TimingLearning";
import { MISS_REASONS, type MissReason } from "../types/commitment";
import { WINDOW_DAYS, type ObservationMemory } from "../observation/Noticing";
import { addDays, forgeDate } from "../day/ForgeDay";
import * as ExperimentEngine from "../memory/ExperimentEngine";
import { StorageEngine } from "../storage/StorageEngine";

/** Fewer tries than this say nothing about a person. */
const MIN_ATTEMPTS = 3;
const MAX_PROMISES = 8;

export type EvidenceInput = {
  days: PastDay[];
  today: string;
  direction: string | null;
  priorities: string[];
  experiments: Experiment[];
  /** Subjects the user answered "not now" to stay closed here too. */
  memory: ObservationMemory;
};

const reasonLabel = (r: MissReason) => MISS_REASONS.find((m) => m.reason === r)?.label ?? r;

function promiseLine(title: string, tries: Attempt[]): string {
  const kept = tries.filter((a) => a.kept).length;
  const parts = [`${title}: kept ${kept} of ${tries.length} times in the last four weeks`];

  const windows = (["morning", "afternoon", "evening"] as TimeWindow[])
    .map((w) => ({ w, list: tries.filter((a) => a.window === w) }))
    .filter(({ list }) => list.length > 0);
  if (windows.length > 1) {
    parts.push(windows.map(({ w, list }) => `${w} ${list.filter((a) => a.kept).length} of ${list.length}`).join(", "));
  } else {
    parts.push(`always planned in the ${windows[0].w}`);
  }

  const reasons = new Map<MissReason, number>();
  for (const a of tries) {
    if (!a.kept && a.missReason) reasons.set(a.missReason, (reasons.get(a.missReason) ?? 0) + 1);
  }
  const top = [...reasons].sort((a, b) => b[1] - a[1])[0];
  if (top) parts.push(`reason given most for missing it: ${reasonLabel(top[0])}`);
  return `${parts.join("; ")}.`;
}

export function buildMentorEvidence(input: EvidenceInput): string[] {
  const lines: string[] = [];
  if (input.direction) lines.push(`they said they are becoming: ${input.direction}.`);
  if (input.priorities.length > 0) lines.push(`what matters to them: ${input.priorities.join(", ")}.`);

  const closed = (title: string) => input.memory[`consistency:${title}`]?.status === "dismissed";
  const from = addDays(input.today, -WINDOW_DAYS);
  const attempts = attemptsFrom(input.days.filter((d) => d.date >= from && d.date < input.today))
    .map((a) => ({ ...a, title: a.title.toLowerCase() }))
    .filter((a) => !closed(a.title));

  const yesterday = attempts.filter((a) => a.date === addDays(input.today, -1));
  if (yesterday.length > 0) {
    const said = yesterday.map(
      (a) => `${a.title} ${a.kept ? "kept" : `not kept${a.missReason ? ` (${reasonLabel(a.missReason)})` : ""}`}`
    );
    lines.push(`yesterday: ${said.join(", ")}.`);
  }

  const byTitle = new Map<string, Attempt[]>();
  for (const a of attempts) byTitle.set(a.title, [...(byTitle.get(a.title) ?? []), a]);
  [...byTitle]
    .filter(([, tries]) => tries.length >= MIN_ATTEMPTS)
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .slice(0, MAX_PROMISES)
    .forEach(([title, tries]) => lines.push(promiseLine(title, tries)));

  for (const e of input.experiments) {
    if (e.status === "active") lines.push(`they are trying an experiment this week: ${e.title.toLowerCase()}.`);
  }
  return lines;
}

export async function loadMentorEvidence(direction: string | null, priorities: string[]): Promise<string[]> {
  await ExperimentEngine.loadExperiments();
  const [archives, memory] = await Promise.all([StorageEngine.loadDayArchives(), StorageEngine.loadObservationMemory()]);
  return buildMentorEvidence({
    days: archives.map((a) => ({ date: a.date, plan: a.plan })),
    today: forgeDate(),
    direction,
    priorities,
    experiments: ExperimentEngine.getAll(),
    memory,
  });
}
