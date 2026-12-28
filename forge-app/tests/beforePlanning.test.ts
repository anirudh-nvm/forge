/** A word before planning the day: only facts, only when there's enough behind them. */
import { expect, it } from "vitest";
import { beforePlanning } from "../src/observation/Noticing";
import type { PastDay } from "../src/learning/TimingLearning";
import { day } from "./helpers/day";

const MONDAY = "2026-12-28";
const TUESDAY = "2026-12-29";

/** Days in December on which `title` was planned, and whether it was kept. */
const history = (title: string, tries: Record<number, boolean>): PastDay[] =>
  Object.entries(tries).map(([date, kept]) => ({
    date: `2026-12-${date.padStart(2, "0")}`,
    plan: day([title, "6:00 PM", "7:00 PM", { completed: true, outcome: kept ? "completed" : "notCompleted" }]),
  }));

const steadyGym = history("Gym", { 15: true, 17: true, 18: true, 22: false, 24: true, 26: true });
const hardReading = history("Reading", { 15: true, 16: false, 18: false, 22: true, 23: false, 25: false });

it("says nothing until there are three tries behind it", () => {
  expect(beforePlanning(history("Gym", { 24: true, 26: true }), {}, MONDAY)).toEqual([]);
});

it("says what they almost always keep", () => {
  expect(beforePlanning(steadyGym, {}, MONDAY)).toEqual(["you almost always keep gym: 5 of 6."]);
});

it("says what has been hard, after the good news", () => {
  expect(beforePlanning([...hardReading, ...steadyGym], {}, MONDAY)).toEqual([
    "you almost always keep gym: 5 of 6.",
    "reading has been hard to keep lately: 2 of 6.",
  ]);
});

it("never says more than one of each", () => {
  const all = [...steadyGym, ...history("DSA", { 20: true, 21: true, 23: true }), ...hardReading, ...history("Yoga", { 20: false, 21: false, 23: false })];
  expect(beforePlanning(all, {}, MONDAY)).toEqual(["you almost always keep dsa: 3 of 3.", "yoga has been hard to keep lately: 0 of 3."]);
});

it("notices a promise that slips on this day of the week", () => {
  const gym = history("Gym", { 14: false, 16: true, 18: true, 21: false, 23: true });
  expect(beforePlanning(gym, {}, MONDAY)).toEqual(["gym slipped the last 2 mondays it was planned."]);
  expect(beforePlanning(gym, {}, TUESDAY)).toEqual([]);
});

it("lets go of a bad monday once one went well", () => {
  const gym = history("Gym", { 7: false, 14: false, 16: true, 18: true, 21: true, 23: false });
  expect(beforePlanning(gym, {}, MONDAY)).toEqual([]);
});

it("stays quiet about what they said not to bring up", () => {
  expect(beforePlanning(hardReading, { "consistency:reading": { status: "dismissed" } }, MONDAY)).toEqual([]);
});

it("forgets what is more than four weeks old", () => {
  const november: PastDay[] = [23, 24, 25].map((d) => ({ date: `2026-11-${d}`, plan: day(["Gym", "6:00 PM", "7:00 PM", { completed: true, outcome: "completed" }]) }));
  expect(beforePlanning(november, {}, MONDAY)).toEqual([]);
});
