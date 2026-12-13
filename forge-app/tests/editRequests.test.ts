import { describe, it, expect } from "vitest";

import { understandIntent } from "../src/ai/IntentEngine";
import { buildConversationalResponse } from "../src/ai/IntentResponder";
import { runCase } from "../evaluation/runner";
import { generatePlan } from "../src/brain/Brain";
import { extractSessions } from "../src/brain/pipeline/IntentClassifier";
import type { TodayPlan } from "../src/types/todayPlan";

function actual(input: string) {
  return runCase("t", input, {}).actual;
}

describe("moving something to another day", () => {
  it("takes it off today instead of pushing it an hour later", () => {
    expect(actual("move gym to tomorrow")).toMatchObject({ type: "cancel_commitment", target: "Gym" });
    expect(actual("push reading to next week")).toMatchObject({ type: "cancel_commitment", target: "Reading" });
  });

  it("says why in the reply", () => {
    const plan = { commitments: [{ id: "g", title: "Gym", startTime: "5:30 PM", endTime: "6:30 PM", completed: false, locked: false, priority: "medium" }] } as unknown as TodayPlan;
    const resolution = understandIntent("move gym to tomorrow", plan);
    const reply = buildConversationalResponse(plan, plan, resolution);
    expect(reply.message).toMatch(/only change today's plan/);
  });

  it("talks it through when the thing isn't on today's plan", () => {
    expect(actual("move the lab to tomorrow")).toMatchObject({ status: "general" });
  });

  it("still moves within today", () => {
    expect(actual("move gym to 7")).toMatchObject({ type: "move_commitment", target: "Gym" });
    expect(actual("push dsa to 9 pm")).toMatchObject({ type: "move_commitment", target: "DSA Practice" });
  });
});

describe("saying something is over", () => {
  it("cancels it", () => {
    expect(actual("gym is over")).toMatchObject({ type: "cancel_commitment", target: "Gym" });
    expect(actual("gym's over for today")).toMatchObject({ type: "cancel_commitment", target: "Gym" });
    expect(actual("the meeting is off")).toMatchObject({ type: "cancel_commitment", target: "Meeting" });
  });

  it("ignores it when no commitment is named", () => {
    expect(actual("is it over")).toMatchObject({ status: "general" });
  });
});

describe("finding a commitment by the user's own words", () => {
  it("matches the label", () => {
    const plan = { commitments: [{ id: "c", title: "Call Parents", label: "Call mom", startTime: "6:00 PM", endTime: "7:00 PM", completed: false, locked: false, priority: "medium" }] } as unknown as TodayPlan;
    const r = understandIntent("cancel call mom", plan);
    expect(r.intent).toMatchObject({ type: "cancel_commitment", target: "Call Parents" });
  });
});

describe("splitting a task into sessions", () => {
  it("reads the session count", () => {
    expect(extractSessions("study 3 hours in 2 sessions")).toEqual({ count: 2, perSession: false });
    expect(extractSessions("dsa split into three blocks")).toEqual({ count: 3, perSession: false });
    expect(extractSessions("2 sessions of dsa 90 minutes each")).toEqual({ count: 2, perSession: true });
    expect(extractSessions("study for 2 hours")).toBeNull();
    expect(extractSessions("study in 1 session")).toBeNull();
  });

  async function sessions(conversation: string) {
    const out = await generatePlan({ conversation, priorities: [], currentTime: new Date("2026-12-13T07:00:00") });
    return out.todayPlan.commitments.map((c) => [c.title, c.startTime, c.endTime]);
  }

  it("splits the total time across sessions", async () => {
    expect(await sessions("study 3 hours in 2 sessions")).toEqual([
      ["Study (session 1/2)", "2:00 PM", "3:30 PM"],
      ["Study (session 2/2)", "4:00 PM", "5:30 PM"],
    ]);
  });

  it("multiplies a per-session length", async () => {
    const s = await sessions("2 sessions of dsa 90 minutes each");
    expect(s).toHaveLength(2);
    expect(s.every(([, start, end]) => start && end)).toBe(true);
    expect(s[0]).toEqual(["DSA Practice (session 1/2)", "2:00 PM", "3:30 PM"]);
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
