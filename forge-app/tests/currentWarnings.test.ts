/** What Forge points out about a day, worked out from the day as it is now. */
import { describe, expect, it } from "vitest";
import { currentWarnings } from "../src/day/CurrentWarnings";
import { day } from "./helpers/day";

const at = (hour: number) => new Date(2026, 11, 28, hour);
const MORNING = at(7);

describe("two things at once", () => {
  it("names them, with the times as they are now", () => {
    const plan = day(["College", "7:00 PM", "10:00 PM"], ["Reading", "9:00 PM", "10:30 PM"]);
    expect(currentWarnings(plan, MORNING)).toEqual(["college overlaps reading from 9:00 pm to 10:00 pm"]);
  });

  it("says nothing once the day no longer has a clash", () => {
    expect(currentWarnings(day(["College", "7:00 PM", "8:00 PM"], ["Reading", "9:00 PM", "10:00 PM"]), MORNING)).toEqual([]);
  });

  it("sees one that starts before midnight and ends after it", () => {
    const plan = day(["Sleep", "11:00 PM", "7:00 AM"], ["Reading", "11:30 PM", "12:30 AM"]);
    expect(currentWarnings(plan, MORNING)).toEqual(["sleep overlaps reading from 11:30 pm to 12:30 am"]);
  });

  it("doesn't count something that was let go", () => {
    const plan = day(["College", "7:00 PM", "10:00 PM"], ["Reading", "9:00 PM", "10:30 PM", { completed: true, outcome: "skipped" }]);
    expect(currentWarnings(plan, MORNING)).toEqual([]);
  });
});

describe("a day that holds too much", () => {
  const crammed = () =>
    day(["DSA", "7:00 AM", "11:00 AM"], ["CAT", "11:00 AM", "2:00 PM"], ["Gym", "2:00 PM", "3:00 PM"], ["Coding", "3:00 PM", "5:00 PM"], ["Reading", "5:00 PM", "6:00 PM"]);
  const college = { locked: true };

  it("says how much was promised, and offers to move something", () => {
    expect(currentWarnings(crammed(), MORNING)).toEqual(["that's about 11 hours of promises for one day. if one of them can wait, tell me."]);
  });

  it("counts college when the evening is packed on top of it", () => {
    const plan = day(["College", "9:00 AM", "5:00 PM", college], ["Study", "5:00 PM", "10:00 PM"], ["Gym", "10:00 PM", "11:00 PM"]);
    expect(currentWarnings(plan, MORNING)).toEqual(["that's about 14 hours of plans for one day. if something can wait, tell me."]);
  });

  it("leaves an ordinary college day alone", () => {
    const plan = day(["College", "9:00 AM", "5:00 PM", college], ["Gym", "6:00 PM", "7:00 PM"], ["DSA", "8:00 PM", "10:00 PM"]);
    expect(currentWarnings(plan, MORNING)).toEqual([]);
  });

  it("only counts what is still ahead", () => {
    expect(currentWarnings(crammed(), at(12))).toEqual([]);
    const done = crammed();
    for (const c of done.commitments.slice(0, 2)) Object.assign(c, { completed: true, outcome: "completed" });
    expect(currentWarnings(done, MORNING)).toEqual([]);
  });

  it("doesn't count sleep and meals", () => {
    const plan = day(
      ["College", "9:00 AM", "5:00 PM", college], ["Dinner", "8:00 PM", "9:00 PM"], ["DSA", "9:00 PM", "11:00 PM"], ["Sleep", "11:00 PM", "7:00 AM"]
    );
    expect(currentWarnings(plan, MORNING)).toEqual([]);
  });

  it("counts a night shift through to the morning", () => {
    const plan = day(["Study", "8:00 AM", "2:00 PM"], ["Work", "10:00 PM", "7:00 AM", college]);
    expect(currentWarnings(plan, MORNING)).toEqual(["that's about 15 hours of plans for one day. if something can wait, tell me."]);
  });

  it("sees the whole day ahead when it was planned the night before", () => {
    expect(currentWarnings(crammed(), at(5))).toHaveLength(1);
  });
});
