import { describe, it, expect } from "vitest";

import { letterDue, weekOf, writeWeeklyLetter } from "../src/experience/WeeklyLetter";
import type { PastDay } from "../src/learning/TimingLearning";
import type { Commitment } from "../src/types/commitment";
import type { Experiment } from "../src/memory/ExperimentTypes";

function c(title: string, start: string, ok: boolean | null, extra: Partial<Commitment> = {}): Commitment {
  return {
    id: `${title}-${start}`,
    title,
    startTime: start,
    endTime: start,
    completed: ok !== null,
    outcome: ok === true ? "completed" : ok === false ? "notCompleted" : undefined,
    locked: false,
    priority: "medium",
    ...extra,
  };
}

function day(date: string, commitments: Commitment[]): PastDay {
  return { date, plan: { commitments } as PastDay["plan"] };
}

const ranOut = { missReason: "ran_out_of_time" as const };

const week: PastDay[] = [
  day("2026-12-07", [c("DSA Practice", "7:00 PM", false, ranOut), c("Gym", "6:00 PM", true)]),
  day("2026-12-08", [c("DSA Practice", "7:00 PM", true), c("Gym", "6:00 PM", true)]),
  day("2026-12-09", [c("DSA Practice", "7:00 PM", false, ranOut), c("Gym", "6:00 PM", true), c("College", "9:00 AM", true, { locked: true })]),
  day("2026-12-10", [c("DSA Practice", "7:00 PM", false, ranOut), c("Reading", "10:00 PM", null)]),
  day("2026-12-12", [c("DSA Practice", "7:00 PM", true), c("Gym", "6:00 PM", true)]),
];

describe("the weekly letter", () => {
  it("covers the 7 days before today, with promises in them", () => {
    expect(weekOf([...week, day("2026-11-20", [c("Gym", "6:00 PM", true)]), day("2026-12-11", [])], "2026-12-13").map((d) => d.date)).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-12",
    ]);
  });

  it("says what happened, one thing noticed, and one suggestion", () => {
    const letter = writeWeeklyLetter({
      days: week,
      experiments: [],
      today: "2026-12-13",
      userName: "Anirudh",
      direction: "interview ready",
      priorities: ["health", "studies"],
    });
    expect(letter?.weekEnding).toBe("2026-12-12");
    expect(letter?.text.split("\n\n")).toEqual([
      "anirudh,",
      "this week you made 10 promises to yourself across 5 days, and kept 6.",
      "all of them were toward becoming interview ready.",
      "one thing i noticed: dsa practice slipped 3 times, each time because you ran out of time. that points at the day, not at you.",
      'if it helps, tell me "dsa practice in 2 sessions" when we plan. smaller pieces are easier to start.',
      "see you tomorrow.",
    ]);
  });

  it("notices what went well when nothing went wrong", () => {
    const calm = week.map((d) => day(d.date, d.plan.commitments.map((x) => ({ ...x, missReason: undefined }))));
    const text = writeWeeklyLetter({ days: calm, experiments: [], today: "2026-12-13" })!.text;
    expect(text).toContain("one thing i noticed: you kept gym every time it was planned (4 of 4).");
    expect(text.startsWith("hi,")).toBe(true);
  });

  it("notices a hard weekday across a few weeks", () => {
    const days: PastDay[] = [];
    for (let w = 0; w < 4; w++) {
      for (let d = 0; d < 7; d++) {
        const date = new Date(Date.UTC(2026, 10, 16 + w * 7 + d)).toISOString().slice(0, 10);
        const thursday = new Date(`${date}T12:00:00Z`).getUTCDay() === 4;
        days.push(day(date, [c("Study", "7:00 PM", !thursday), c("Gym", "6:00 PM", !thursday)]));
      }
    }
    const text = writeWeeklyLetter({ days, experiments: [], today: "2026-12-14" })!.text;
    expect(text).toContain("thursdays were harder");
    expect(text).toContain("maybe plan thursdays lighter");
  });

  it("mentions a running experiment", () => {
    const exp: Experiment = {
      id: "e",
      title: "Gym in the evening",
      hypothesis: "",
      commitmentTitle: "Gym",
      status: "active",
      startDate: "2026-12-08",
      endDate: "2026-12-15",
      metrics: [],
      notes: [],
      createdAt: "2026-12-08T00:00:00Z",
      window: "evening",
    };
    const text = writeWeeklyLetter({ days: week, experiments: [exp], today: "2026-12-13" })!.text;
    expect(text).toContain("the gym in the evening experiment is still running: 3 of 3 so far.");
  });

  it("never mentions trust scores, streaks or guilt", () => {
    const text = writeWeeklyLetter({ days: week, experiments: [], today: "2026-12-13", direction: "interview ready" })!.text;
    expect(text).not.toMatch(/trust|streak|score|should have|failed|disappoint|lazy/i);
  });

  it("stays quiet without enough days", () => {
    expect(writeWeeklyLetter({ days: week.slice(0, 2), experiments: [], today: "2026-12-13" })).toBeNull();
  });

  it("is written once a week", () => {
    expect(letterDue(null, "2026-12-13")).toBe(true);
    expect(letterDue("2026-12-12", "2026-12-13")).toBe(false);
    expect(letterDue("2026-12-12", "2026-12-19")).toBe(false);
    expect(letterDue("2026-12-12", "2026-12-20")).toBe(true);
  });
});
