import { describe, it, expect } from "vitest";

import { evaluatePlan } from "../src/brain/Evaluator";
import type { TodayPlan } from "../src/types/todayPlan";

function plan(...items: [string, string, string][]): TodayPlan {
  return {
    commitments: items.map(([title, startTime, endTime], i) => ({
      id: `c${i}`,
      title,
      startTime,
      endTime,
      completed: false,
      locked: false,
      priority: "medium",
    })),
    timeline: [],
    summary: [],
    warnings: [],
    unscheduled: [],
  } as unknown as TodayPlan;
}

describe("evaluatePlan", () => {
  it("accepts an ordinary day with no sleep mentioned", () => {
    const result = evaluatePlan(plan(
      ["Gym", "7:00 AM", "8:00 AM"],
      ["College", "9:00 AM", "5:00 PM"],
      ["DSA Practice", "5:30 PM", "7:30 PM"],
      ["Reading", "9:00 PM", "9:30 PM"],
    ));
    expect(result.reasoning).toEqual([]);
    expect(result.isValid).toBe(true);
    expect(result.confidence).toBe(0.85);
  });

  it("reads sleep from 11:30 PM to 7 AM as overnight", () => {
    const result = evaluatePlan(plan(
      ["Gym", "7:00 AM", "8:00 AM"],
      ["Sleep", "11:30 PM", "7:00 AM"],
    ));
    expect(result.isValid).toBe(true);
  });

  it("flags short sleep", () => {
    const result = evaluatePlan(plan(["Sleep", "1:00 AM", "6:00 AM"]));
    expect(result.reasoning).toEqual(["Sleep duration (5.0 hours) is less than 7 hours"]);
  });

  it("flags overnight sleep that runs into the morning's first commitment", () => {
    const result = evaluatePlan(plan(
      ["Sleep", "11:00 PM", "7:30 AM"],
      ["Gym", "7:00 AM", "8:00 AM"],
    ));
    expect(result.reasoning).toEqual(["Sleep and Gym overlap"]);
  });

  it("flags lunch placed inside the office block", () => {
    const result = evaluatePlan(plan(
      ["Office", "10:00 AM", "6:00 PM"],
      ["Lunch", "1:00 PM", "2:00 PM"],
    ));
    expect(result.reasoning).toEqual(["Office and Lunch overlap"]);
    expect(result.confidence).toBe(0.3);
  });

  it("flags implausible ranges but not overnight ones", () => {
    expect(evaluatePlan(plan(["Study", "5:00 PM", "9:00 AM"])).reasoning)
      .toEqual(["Study has invalid time range"]);
    expect(evaluatePlan(plan(["Study", "3:00 PM", "3:00 PM"])).reasoning)
      .toEqual(["Study has invalid time range"]);
  });

  it("does not count sleep and meals as work", () => {
    const result = evaluatePlan(plan(
      ["Sleep", "11:00 PM", "7:00 AM"],
      ["Breakfast", "7:30 AM", "8:00 AM"],
      ["College", "9:00 AM", "5:00 PM"],
      ["Dinner", "8:00 PM", "9:00 PM"],
    ));
    expect(result.isValid).toBe(true);
  });

  it("still flags more than 12 hours of work", () => {
    const result = evaluatePlan(plan(
      ["Office", "8:00 AM", "6:00 PM"],
      ["Coding", "6:30 PM", "10:00 PM"],
    ));
    expect(result.reasoning).toEqual(["Total scheduled hours (13.5) exceeds 12 hours"]);
  });

  it("flags an empty plan", () => {
    expect(evaluatePlan(plan()).reasoning).toEqual(["No commitments scheduled"]);
  });
});
