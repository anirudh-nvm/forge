import { describe, it, expect } from "vitest";

import { generatePlan } from "../src/brain/Brain";

describe("splitting a task into sessions", () => {
  async function sessions(conversation: string) {
    const out = await generatePlan({ conversation, priorities: [], currentTime: new Date("2026-12-13T07:00:00") });
    return out.todayPlan.commitments.map((c) => [c.title, c.startTime, c.endTime]);
  }

  it("splits the total time across sessions", async () => {
    expect(await sessions("study 3 hours in 2 sessions")).toEqual([
      ["Study (session 1/2)", "9:00 AM", "10:30 AM"],
      ["Study (session 2/2)", "11:00 AM", "12:30 PM"],
    ]);
  });

  it("multiplies a per-session length", async () => {
    const s = await sessions("2 sessions of dsa 90 minutes each");
    expect(s).toHaveLength(2);
    expect(s.every(([, start, end]) => start && end)).toBe(true);
    expect(s[0]).toEqual(["DSA Practice (session 1/2)", "9:00 AM", "10:30 AM"]);
  });

  it("numbers sessions in time order", async () => {
    const s = await sessions("dsa for 3 hours split into 3 sessions");
    expect(s.map(([t]) => t)).toEqual([
      "DSA Practice (session 1/3)",
      "DSA Practice (session 2/3)",
      "DSA Practice (session 3/3)",
    ]);
  });

  it("keeps the user's words on each session", async () => {
    const out = await generatePlan({ conversation: "study physics for 4 hours in 2 sessions", priorities: [], currentTime: new Date("2026-12-13T07:00:00") });
    expect(out.todayPlan.commitments.map((c) => c.label)).toEqual([
      "Study physics (session 1/2)",
      "Study physics (session 2/2)",
    ]);
  });
});
