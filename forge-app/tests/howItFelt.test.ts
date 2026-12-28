/** Forge's first question of the day, and what it remembers of the day before. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { wipePhone } from "./helpers/phone";
import { firstQuestion, noteCheckIn, noteEnergy } from "../src/day/HowItFelt";

process.env.TZ = "Asia/Kolkata";

const on = (day: number, hour = 9) => vi.setSystemTime(new Date(2026, 11, day, hour));

beforeEach(async () => {
  await wipePhone();
  vi.useFakeTimers({ toFake: ["Date"] });
  on(27);
});
afterEach(() => {
  vi.useRealTimers();
});

it("asks plainly when there is no yesterday to go by", async () => {
  expect(await firstQuestion()).toEqual({ question: "how are you feeling today?", yesterday: null });
});

it("remembers a heavy day the morning after", async () => {
  await noteEnergy("tired");
  await noteCheckIn("tiring");
  on(28);
  expect(await firstQuestion()).toEqual({ question: "feeling any better today?", yesterday: "yesterday felt pretty heavy." });
});

it("knows a tired day can still have gone well", async () => {
  await noteEnergy("tired");
  await noteCheckIn("productive");
  on(28);
  expect(await firstQuestion()).toEqual({ question: "ready for another one?", yesterday: null });
});

it("asks if a good day is still going", async () => {
  await noteEnergy("energized");
  on(28);
  expect((await firstQuestion()).question).toBe("feeling about the same today?");
});

it("still knows about yesterday when they come back later the same day", async () => {
  await noteEnergy("tired");
  on(28);
  await noteEnergy("good");
  on(28, 18);
  expect((await firstQuestion()).yesterday).toBe("yesterday felt pretty heavy.");
});

it("doesn't call last week yesterday", async () => {
  on(21);
  await noteEnergy("tired");
  on(28);
  expect(await firstQuestion()).toEqual({ question: "how are you feeling today?", yesterday: null });
});

it("counts 1 AM as the day that's ending", async () => {
  on(28, 1);
  await noteEnergy("tired");
  on(28, 9);
  expect((await firstQuestion()).yesterday).toBe("yesterday felt pretty heavy.");
});
