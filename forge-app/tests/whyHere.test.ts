import { describe, expect, it } from "vitest";
import { howItFits, whyHere } from "../src/day/WhyHere";
import { generatePlan } from "../src/brain/Brain";
import { day } from "./helpers/day";

const morning = new Date(2026, 11, 28, 7, 0);
const plan = (conversation: string) => generatePlan({ conversation, priorities: [], currentTime: morning }).todayPlan;

describe("why something sits where it does", () => {
  it("says when it's where they asked for it", () => {
    const reading = plan("read for 30 min before bed").commitments.find((c) => c.title === "Reading");
    expect(whyHere(reading!)).toBe("before bed, as you asked");
  });

  it("says the same thing every time it's looked at", () => {
    const [c] = day(["Gym", "6:00 PM", "7:00 PM", { placementReasons: ["near_related", "after_recovery"] }]).commitments;
    expect(new Set(Array.from({ length: 20 }, () => whyHere(c)))).toEqual(new Set(["after a break"]));
  });
});

describe("what Forge says about a new plan", () => {
  it("picks the most telling thing, in their own words for it", () => {
    const today = day(
      ["Gym", "6:00 PM", "7:00 PM", { placementReasons: ["near_related"] }],
      ["Study", "7:20 PM", "8:20 PM", { label: "Study physics", placementReasons: ["after_recovery"] }]
    );
    expect(howItFits(today)).toBe("first a break, then study physics, so you're not running on empty.");
  });

  it("reads well for something to do, and doesn't number it", () => {
    const today = day(["Exam Prep (session 2/3)", "5:00 PM", "7:00 PM", { label: "Finish the proposal (session 2/3)", placementReasons: ["after_recovery"] }]);
    expect(howItFits(today)).toBe("first a break, then finish the proposal, so you're not running on empty.");
  });

  it("says nothing about what they fixed themselves, or when there's nothing to say", () => {
    expect(howItFits(day(["College", "9:00 AM", "5:00 PM", { locked: true, placementReasons: ["after_recovery"] }]))).toBeNull();
    expect(howItFits(day(["Gym", "6:00 PM", "7:00 PM"]))).toBeNull();
    expect(howItFits(day())).toBeNull();
  });
});
