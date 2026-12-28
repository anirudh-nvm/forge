/** A promise counts the same whether they gave it a time ("gym at 6pm") or left that to Forge ("1 hour of dsa"). */
import { describe, expect, it } from "vitest";
import { generatePlan } from "../src/brain/Brain";
import { unkeptPromises } from "../src/day/CarryOver";
import { writeWeeklyLetter } from "../src/experience/WeeklyLetter";
import { keptToward } from "../src/identity/IdentityLink";
import { attemptsFrom, type PastDay } from "../src/learning/TimingLearning";
import { buildMentorEvidence } from "../src/mentor/MentorEvidence";
import { chooseObservation } from "../src/observation/Noticing";
import type { SessionOutcome, TodayPlan } from "../src/types/todayPlan";
import { addDays } from "../src/day/ForgeDay";

const TODAY = "2026-12-28";

/** The day as Forge plans it, with these answers given in the evening. */
async function planned(text: string, answers: Record<string, SessionOutcome> = {}): Promise<TodayPlan> {
  const { todayPlan } = await generatePlan({ conversation: text, priorities: [], currentTime: new Date(2026, 11, 28, 7) });
  return {
    ...todayPlan,
    commitments: todayPlan.commitments.map((c) => (answers[c.title] ? { ...c, completed: true, outcome: answers[c.title] } : c)),
  };
}

const lastDays = (n: number, plan: TodayPlan): PastDay[] => Array.from({ length: n }, (_, i) => ({ date: addDays(TODAY, -n + i), plan }));

const DAY = "college 9 to 5, gym at 6pm, 1 hour of dsa";

describe("a promise with a time they gave it", () => {
  it("is offered again when it didn't happen, and college isn't", async () => {
    const plan = await planned(DAY, { Gym: "notCompleted" });
    expect(unkeptPromises(plan, TODAY).map((p) => p.title).sort()).toEqual(["DSA Practice", "Gym"]);
  });

  it("is not offered again once it was kept or let go", async () => {
    const plan = await planned("gym at 6pm, call mom at 8pm", { Gym: "completed", "Call Parents": "skipped" });
    expect(unkeptPromises(plan, TODAY)).toEqual([]);
  });

  it("is in the weekly letter", async () => {
    const plan = await planned(DAY, { Gym: "completed", "DSA Practice": "notCompleted" });
    const letter = writeWeeklyLetter({ days: lastDays(3, plan), experiments: [], today: TODAY });
    expect(letter?.text).toContain("this week you made 6 promises to yourself across 3 days, and kept 3.");
  });

  it("is what the mentor knows about them", async () => {
    const plan = await planned(DAY, { Gym: "completed", "DSA Practice": "notCompleted" });
    const lines = buildMentorEvidence({ days: lastDays(3, plan), today: TODAY, direction: null, priorities: [], experiments: [], memory: {} });
    expect(lines).toContain("yesterday: gym kept, dsa practice not kept.");
    expect(lines.join("\n")).not.toContain("college");
  });

  it("is something Forge can notice, and learn a better time for", async () => {
    const plan = await planned(DAY, { Gym: "completed" });
    expect(chooseObservation(lastDays(15, plan), {}, TODAY)?.text).toBe("gym was kept 15 of the last 15 times it was planned.");
    expect(attemptsFrom([{ date: TODAY, plan }]).map((a) => a.title)).toEqual(["Gym", "DSA Practice"]);
  });

  it("counts toward who they are becoming", async () => {
    const plan = await planned("college 9 to 5, gym at 6pm", { Gym: "completed" });
    expect(keptToward(plan, "healthier", [])).toBe("it was toward becoming healthier.");
  });
});
