/** Typos, broken English and "not today": what the planner makes of how people really write. */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { generatePlan } from "../src/brain/Brain";

const planned = (conversation: string) =>
  generatePlan({ conversation, priorities: [], currentTime: new Date(2026, 11, 28, 7, 0) }).todayPlan.commitments.map((c) => c.title);

beforeAll(() => void vi.spyOn(console, "log").mockImplementation(() => {}));

describe("what they aren't doing", () => {
  it.each([
    ["no gym today", "Gym"],
    ["skip the gym", "Gym"],
    ["dont need college today", "College"],
    ["no dsa practice today", "DSA Practice"],
    ["skip assignment", "Assignment"],
    ["without gym", "Gym"],
    ["not doing laundry today", "Laundry"],
    ["can't make the gym", "Gym"],
  ])("is left off the plan: %s", (words, title) => {
    expect(planned(words)).not.toContain(title);
    // Nor does it take what they are doing with it.
    expect(planned(`${words}. read for 30 min`)).toEqual([expect.stringMatching(/read/i)]);
  });

  it("doesn't take the rest of the sentence with it", () => {
    expect(planned("no college but yes to gym")).toEqual(["Gym"]);
  });

  it("is understood through typos", () => {
    const titles = planned("no college today and jusr and assigs move to the nxt stepnment");
    expect(titles).not.toContain("College");
  });
});
