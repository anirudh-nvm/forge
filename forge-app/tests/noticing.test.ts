import { describe, it, expect } from "vitest";

import { chooseObservation, confidenceFor, noticeFrom, passesGates, remember } from "../src/observation/Noticing";
import type { PastDay } from "../src/learning/TimingLearning";
import type { Commitment } from "../src/types/commitment";

function c(title: string, kept: boolean, extra: Partial<Commitment> = {}): Commitment {
  return {
    id: title,
    title,
    startTime: "6:00 PM",
    endTime: "7:00 PM",
    completed: true,
    outcome: kept ? "completed" : "notCompleted",
    locked: false,
    priority: "medium",
    ...extra,
  };
}

/** `n` planned days before 2026-12-13, newest first, every `step` days. */
function days(n: number, make: (i: number) => Commitment[], step = 2): PastDay[] {
  return Array.from({ length: n }, (_, i) => ({
    date: new Date(Date.UTC(2026, 11, 12 - i * step)).toISOString().slice(0, 10),
    plan: { commitments: make(i) } as PastDay["plan"],
  }));
}
const TODAY = "2026-12-13";

describe("what Forge notices", () => {
  it("states facts, with confidence growing with evidence", () => {
    expect(confidenceFor(1)).toBeLessThan(0.6);
    expect(confidenceFor(9)).toBeLessThanOrEqual(0.8);
    expect(confidenceFor(10)).toBeGreaterThan(0.8);
    expect(confidenceFor(40)).toBe(0.95);

    const [gym] = noticeFrom(days(12, (i) => [c("Gym", i !== 3)]), TODAY);
    expect(gym.id).toBe("consistency:gym");
    expect(gym.text).toBe("gym was kept 11 of the last 12 times it was planned.");
    expect(gym.nextStep).toBe("that's what trusting yourself looks like.");
    expect(gym.supportingEvents).toHaveLength(12);
  });

  it("names the reason given most often when a promise keeps slipping, and offers a next step", () => {
    const [dsa] = noticeFrom(
      days(10, (i) => [c("DSA Practice", i < 2, i >= 2 ? { missReason: i % 4 === 0 ? "too_tired" : "ran_out_of_time" } : {})]),
      TODAY
    );
    expect(dsa.text).toBe("dsa practice was kept 2 of the last 10 times it was planned. the reason you gave most often: ran out of time.");
    expect(dsa.nextStep).toContain('"dsa practice in 2 sessions"');
    expect(dsa.text).not.toMatch(/lazy|fail|should|struggl/i);
  });

  it("needs the pattern on 7 different days over two weeks: one bad day is never enough", () => {
    const oneDay: PastDay[] = [{ date: "2026-12-12", plan: { commitments: Array.from({ length: 12 }, (_, i) => c(`Gym`, false, { id: `g${i}` })) } as PastDay["plan"] }];
    expect(noticeFrom(oneDay, TODAY)).toEqual([]);
    // Every day for 12 days: plenty of evidence, but not yet over weeks.
    expect(noticeFrom(days(12, () => [c("Gym", true)], 1), TODAY)).toEqual([]);
  });

  it("ignores fixed events, things let go on purpose, and anything older than four weeks", () => {
    const old = days(40, (i) => (i >= 28 ? [c("Gym", false)] : []), 1);
    expect(noticeFrom(old, TODAY)).toEqual([]);
    expect(noticeFrom(days(12, () => [c("College", true, { locked: true })]), TODAY)).toEqual([]);
    expect(noticeFrom(days(12, () => [c("Gym", false, { missReason: "not_important" })]), TODAY)).toEqual([]);
  });

  it("notices promises kept toward who the user is becoming", () => {
    const found = noticeFrom(days(10, (i) => [c("DSA Practice", i !== 0), c("Mock Test", true)]), TODAY, "interview ready", ["studies"]);
    expect(found.find((o) => o.category === "identity")?.text).toBe(
      "over the last four weeks you kept 19 of 20 promises toward becoming interview ready."
    );
  });
});

describe("when Forge says it", () => {
  const history = days(12, (i) => [c("Gym", i !== 3), c("DSA Practice", i < 2)]);

  it("celebrates consistency before discussing struggle", () => {
    expect(chooseObservation(history, {}, TODAY)?.id).toBe("consistency:gym");
  });

  it("respects \"not now\" for good", () => {
    const memory = remember({}, "consistency:gym", "dismissed", "2026-10-01T10:00:00Z");
    expect(chooseObservation(history, memory, TODAY)?.id).toBe("consistency:dsa practice");
  });

  it("doesn't repeat something discussed in the last 14 days", () => {
    const o = noticeFrom(history, TODAY)[0];
    expect(passesGates(o, remember({}, o.id, "confirmed", "2026-12-05T10:00:00Z"), TODAY)).toBe(false);
    expect(passesGates(o, remember({}, o.id, "confirmed", "2026-11-20T10:00:00Z"), TODAY)).toBe(true);
  });

  it("stays silent below the confidence gate", () => {
    expect(chooseObservation(days(8, () => [c("Gym", true)]), {}, TODAY)).toBeNull();
  });
});
