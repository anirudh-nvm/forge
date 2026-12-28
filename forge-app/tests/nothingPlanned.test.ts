/** What Forge says when a message leaves nothing on the day. */
import { expect, it } from "vitest";
import { generatePlan } from "../src/brain/Brain";
import { whyNothing } from "../src/day/NothingPlanned";

const replyTo = (conversation: string, hour: number) => {
  const { todayPlan } = generatePlan({ conversation, priorities: [], currentTime: new Date(2026, 11, 28, hour) });
  expect(todayPlan.commitments).toEqual([]);
  return whyNothing(todayPlan);
};

it("asks for the day when there was nothing to plan in it", () => {
  expect(replyTo("honestly i'm just exhausted", 9)).toBe("what do you need to get done today? for example: college 2 to 4 pm, gym, 2 hours of dsa.");
});

it("says so when the time has already passed", () => {
  expect(replyTo("gym from 6:30 to 7:30 am", 9)).toBe("i couldn't fit that in today.\ngym: 6:30 am – 7:30 am has already passed today.\nwhat would work instead?");
});

it("says so when they only said when it ends", () => {
  expect(replyTo("college till 3", 17)).toBe("i couldn't fit that in today.\ncollege: 9:00 am – 3:00 pm has already passed today.\nwhat would work instead?");
});

it("doesn't call it a bad fit when it's for another day", () => {
  expect(replyTo("dentist tomorrow, call the bank on friday", 9)).toBe(
    "i plan one day at a time, so i left out what's for another day.\ndentist: you said tomorrow.\ncall the bank: you said friday.\nwhat about today?"
  );
});
