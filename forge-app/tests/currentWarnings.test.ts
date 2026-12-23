import { expect, it } from "vitest";
import { currentWarnings } from "../src/day/CurrentWarnings";
import { day } from "./helpers/day";

const OLD = "College overlaps Reading: 7:00 PM-3:00 AM vs 2:30 AM-3:30 AM";
const withWarnings = (plan: ReturnType<typeof day>, ...warnings: string[]) => ({ ...plan, warnings });

it("drops a clash once the day no longer has it", () => {
  const plan = withWarnings(day(["College", "7:00 PM", "8:00 PM"], ["Reading", "9:00 PM", "10:00 PM"]), OLD);
  expect(currentWarnings(plan)).toEqual([]);
});

it("keeps a clash that is still there, with the times as they are now", () => {
  const plan = withWarnings(day(["College", "7:00 PM", "10:00 PM"], ["Reading", "9:00 PM", "10:30 PM"]), OLD);
  expect(currentWarnings(plan)).toEqual(["College overlaps Reading from 9:00 PM to 10:00 PM"]);
});

it("doesn't count something that was let go", () => {
  const plan = withWarnings(day(["College", "7:00 PM", "10:00 PM"], ["Reading", "9:00 PM", "10:30 PM", { completed: true, outcome: "skipped" }]), OLD);
  expect(currentWarnings(plan)).toEqual([]);
});

it("drops advice about how the day was laid out before", () => {
  const plan = withWarnings(day(["Reading", "9:00 PM", "10:00 PM"]), "Only 5 min between College and Reading — severity: high");
  expect(currentWarnings(plan)).toEqual([]);
});

it("leaves everything else alone", () => {
  const plan = withWarnings(day(["Reading", "9:00 PM", "10:00 PM"]), "gym usually runs longer on Mondays");
  expect(currentWarnings(plan)).toEqual(["gym usually runs longer on Mondays"]);
});
