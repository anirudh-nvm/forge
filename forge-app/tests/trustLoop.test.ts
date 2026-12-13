import { describe, it, expect } from "vitest";

import { carryOverQuestion, carryOverText, unkeptPromises } from "../src/day/CarryOver";
import {
  attemptsFrom,
  evaluateExperiment,
  findTimingInsight,
  insightQuestion,
  preferredWindows,
  windowOf,
  type PastDay,
} from "../src/learning/TimingLearning";
import { chooseLearningPrompt } from "../src/learning/LearningFlow";
import { generatePlan } from "../src/brain/Brain";
import { missReasonReply, MISS_REASONS, type Commitment } from "../src/types/commitment";
import type { Experiment } from "../src/memory/ExperimentTypes";
import type { TodayPlan } from "../src/types/todayPlan";

function c(title: string, start: string, end: string, extra: Partial<Commitment> = {}): Commitment {
  return { id: title.toLowerCase(), title, startTime: start, endTime: end, completed: false, locked: false, priority: "medium", ...extra };
}

function plan(commitments: Commitment[]): TodayPlan {
  return { greeting: "", summary: [], commitments, timeline: [], unscheduled: [], warnings: [], recommendation: "", status: "active" } as TodayPlan;
}

const kept = { completed: true, outcome: "completed" as const };
const missed = { completed: true, outcome: "notCompleted" as const };

describe("carrying unkept promises into the next day", () => {
  const yesterday = plan([
    c("College", "9:00 AM", "5:00 PM", { locked: true }),
    c("Gym", "6:00 PM", "7:00 PM", kept),
    c("DSA Practice (session 1/2)", "7:00 PM", "8:00 PM", { label: "Dsa graphs (session 1/2)" }),
    c("DSA Practice (session 2/2)", "8:30 PM", "9:30 PM", missed),
    c("Reading", "10:00 PM", "10:30 PM", { completed: true, outcome: "skipped" }),
    c("Guitar", "5:00 PM", "5:45 PM", { ...missed, missReason: "not_important" }),
  ]);

  it("carries only flexible promises that slipped or weren't kept", () => {
    expect(unkeptPromises(yesterday, "2026-12-12")).toEqual([
      { title: "DSA Practice", label: "Dsa graphs", minutes: 120, fromDate: "2026-12-12" },
    ]);
  });

  it("asks in the user's words and plans from them", () => {
    const items = unkeptPromises(yesterday, "2026-12-12");
    expect(carryOverQuestion(items)).toBe("yesterday's dsa graphs (2h) didn't happen. want to carry it into today?");
    expect(carryOverText(items)).toBe("dsa graphs for 120 minutes");
  });

  it("the carried text plans as a real commitment", async () => {
    const out = await generatePlan({ conversation: "dsa practice for 120 minutes", priorities: [], currentTime: new Date("2026-12-13T07:00:00") });
    const minutes = out.todayPlan.commitments.filter((x) => x.title.startsWith("DSA Practice")).length;
    expect(minutes).toBeGreaterThan(0);
  });

  it("has nothing to carry from an empty day", () => {
    expect(unkeptPromises(null, "2026-12-12")).toEqual([]);
  });
});

describe("asking what got in the way", () => {
  it("offers six reasons and answers each without judgement", () => {
    expect(MISS_REASONS).toHaveLength(6);
    for (const { reason } of MISS_REASONS) {
      const reply = missReasonReply(reason);
      expect(reply.length).toBeGreaterThan(0);
      expect(reply).not.toMatch(/should have|failed|lazy|disappoint/i);
    }
  });
});

// Gym planned mostly in the morning and usually missed, kept in the evening.
function gymHistory(): PastDay[] {
  const days: [string, string, boolean][] = [
    ["2026-12-01", "7:00 AM", false],
    ["2026-12-02", "7:00 AM", false],
    ["2026-12-03", "7:00 AM", true],
    ["2026-12-04", "7:00 AM", false],
    ["2026-12-05", "6:00 PM", true],
    ["2026-12-06", "6:00 PM", true],
  ];
  return days.map(([date, start, ok]) => ({
    date,
    plan: plan([
      c("Gym", start, start.replace(":00", ":59"), ok ? kept : { ...missed, missReason: "too_tired" }),
      c("College", "9:00 AM", "5:00 PM", { locked: true, completed: true }),
    ]),
  }));
}

describe("learning when a promise works best", () => {
  it("buckets times of day", () => {
    expect(windowOf("7:00 AM")).toBe("morning");
    expect(windowOf("2:00 PM")).toBe("afternoon");
    expect(windowOf("6:00 PM")).toBe("evening");
  });

  it("ignores fixed events", () => {
    expect(attemptsFrom(gymHistory()).every((a) => a.title === "Gym")).toBe(true);
  });

  it("finds a clearly better window, from evidence", () => {
    const insight = findTimingInsight(attemptsFrom(gymHistory()));
    expect(insight).toEqual({ title: "Gym", from: "morning", to: "evening", fromKept: 1, fromTotal: 4, toKept: 2, toTotal: 2 });
    expect(insightQuestion(insight!)).toBe(
      "one thing i noticed: you kept gym 2 of 2 times in the evening, but 1 of 4 times in the morning. want to try gym in the evening for a week?"
    );
  });

  it("says nothing without enough evidence", () => {
    expect(findTimingInsight(attemptsFrom(gymHistory().slice(3)))).toBeNull();
  });

  it("says nothing when windows work about the same", () => {
    const days = gymHistory().map((d) => ({ ...d, plan: plan(d.plan.commitments.map((x) => ({ ...x, ...kept }))) }));
    expect(findTimingInsight(attemptsFrom(days))).toBeNull();
  });
});

function experiment(extra: Partial<Experiment> = {}): Experiment {
  return {
    id: "e1",
    title: "Gym in the evening",
    hypothesis: "",
    commitmentTitle: "Gym",
    status: "active",
    startDate: "2026-12-07",
    endDate: "2026-12-14",
    metrics: [{ name: "kept_rate", baseline: 0.25, target: 0.45 }],
    notes: [],
    createdAt: "2026-12-07T08:00:00Z",
    window: "evening",
    ...extra,
  };
}

describe("experiments", () => {
  it("shape the plan only while running or once kept", () => {
    expect(preferredWindows([experiment()])).toEqual({ gym: "evening" });
    expect(preferredWindows([experiment({ status: "completed", adopted: true })])).toEqual({ gym: "evening" });
    expect(preferredWindows([experiment({ status: "completed", adopted: false })])).toEqual({});
    expect(preferredWindows([experiment({ status: "cancelled" })])).toEqual({});
  });

  it("move an untimed task to the chosen window", async () => {
    const at = new Date("2026-12-13T07:00:00");
    const without = await generatePlan({ conversation: "gym for an hour", priorities: [], currentTime: at });
    const withPref = await generatePlan({ conversation: "gym for an hour", priorities: [], currentTime: at, preferredWindows: { gym: "evening" } });
    expect(windowOf(without.todayPlan.commitments[0].startTime)).not.toBe("evening");
    expect(windowOf(withPref.todayPlan.commitments[0].startTime)).toBe("evening");
  });

  it("never override a time the user gave", async () => {
    const out = await generatePlan({ conversation: "gym for an hour in the morning", priorities: [], currentTime: new Date("2026-12-13T06:00:00"), preferredWindows: { gym: "evening" } });
    expect(windowOf(out.todayPlan.commitments[0].startTime)).toBe("morning");
  });

  it("are judged on what happened while they ran", () => {
    const days: PastDay[] = ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"].map((date, i) => ({
      date,
      plan: plan([c("Gym", "6:00 PM", "7:00 PM", i < 3 ? kept : missed)]),
    }));
    expect(evaluateExperiment(experiment(), attemptsFrom(days))).toEqual({ outcome: "successful", kept: 3, total: 4 });
    expect(evaluateExperiment(experiment(), attemptsFrom(days.slice(0, 2)))).toMatchObject({ outcome: "inconclusive" });
  });
});

describe("what Forge brings up while planning", () => {
  it("proposes an experiment from history", () => {
    const p = chooseLearningPrompt(gymHistory(), [], "2026-12-13");
    expect(p?.kind).toBe("proposal");
  });

  it("reports an experiment that has ended, before anything new", () => {
    const p = chooseLearningPrompt(gymHistory(), [experiment({ endDate: "2026-12-12" })], "2026-12-13");
    expect(p?.kind).toBe("result");
    expect(p?.question).toMatch(/^the gym in the evening/);
  });

  it("stays quiet while an experiment runs or after a recent no", () => {
    expect(chooseLearningPrompt(gymHistory(), [experiment()], "2026-12-13")).toBeNull();
    const declined = experiment({ status: "cancelled", closedAt: "2026-12-10T08:00:00Z" });
    expect(chooseLearningPrompt(gymHistory(), [declined], "2026-12-13")).toBeNull();
    expect(chooseLearningPrompt(gymHistory(), [declined], "2026-12-30")?.kind).toBe("proposal");
  });
});
