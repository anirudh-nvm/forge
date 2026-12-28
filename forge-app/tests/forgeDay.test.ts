import { describe, it, expect, afterEach, vi } from "vitest";

import { generatePlan } from "../src/brain/Brain";
import { scheduleDay } from "../src/brain/Scheduler";
import type { FixedEvent } from "../src/brain/types";
import { addDays, forgeDate, formatWake, isStillUp, localDate, setStartedEarly, wakeTimeOn } from "../src/day/ForgeDay";

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m);

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() },
}));

afterEach(() => setStartedEarly(null));

describe("the Forge day", () => {
  it("ends at 4 AM, not midnight", () => {
    expect(forgeDate(at(13, 23, 30))).toBe("2026-12-13");
    expect(forgeDate(at(14, 0, 30))).toBe("2026-12-13");
    expect(forgeDate(at(14, 3, 59))).toBe("2026-12-13");
    expect(forgeDate(at(14, 4, 0))).toBe("2026-12-14");
  });

  it("uses the local date, never UTC", () => {
    // In India, toISOString() would still say the 13th at 5 AM on the 14th.
    expect(forgeDate(at(14, 5, 0))).toBe("2026-12-14");
    expect(localDate(at(1, 0, 5))).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("starts the next day early when the user plans for after sleep, until the clock catches up", () => {
    setStartedEarly("2026-12-14");
    expect(forgeDate(at(14, 2, 30))).toBe("2026-12-14");
    expect(forgeDate(at(14, 9, 0))).toBe("2026-12-14");
    // An early start is only ever one day ahead.
    expect(forgeDate(at(12, 2, 0))).toBe("2026-12-11");
  });

  it("knows when planning is probably for after sleep", () => {
    expect(isStillUp(at(14, 2, 40), 8 * 60)).toBe(true);
    expect(isStillUp(at(14, 2, 40), null)).toBe(true);
    expect(isStillUp(at(14, 4, 30), 8 * 60)).toBe(true);
    expect(isStillUp(at(13, 23, 30), 8 * 60)).toBe(false);
  });

  it("doesn't take getting up early for not having slept", () => {
    expect(isStillUp(at(14, 6, 30), 8 * 60)).toBe(false);
    expect(isStillUp(at(14, 5, 0), null)).toBe(false);
  });

  it("writes the time they wake up", () => {
    expect(wakeTimeOn(at(14, 2, 40), 7 * 60 + 30)).toEqual(at(14, 7, 30));
    expect(formatWake(2 * 60 + 40)).toBe("2:40 am");
    expect(formatWake(12 * 60)).toBe("12:00 pm");
    expect(formatWake(0)).toBe("12:00 am");
  });
});

describe("planning after sleep", () => {
  it("starts at wake-up time, and calls earlier events \"before you wake up\"", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const out = await generatePlan({
      conversation: "college 9 to 5, gym at 6:30am for an hour, 2 hours of dsa",
      priorities: [],
      currentTime: at(14, 8, 0),
      afterSleep: true,
    });
    expect(out.todayPlan.commitments.map((c) => c.title)).toEqual(["College", "DSA Practice"]);
    expect(out.todayPlan.unscheduled).toEqual([{ title: "Gym", reason: "6:30 am – 7:30 am is before you wake up" }]);
  });

  it("leaves the events it's given untouched, so they can be scheduled again", () => {
    const events: FixedEvent[] = [{ title: "Gym", startTime: "6:30 AM", endTime: "7:30 AM" }];
    scheduleDay(events, [], { now: at(14, 8, 0) });
    expect(events[0]).toEqual({ title: "Gym", startTime: "6:30 AM", endTime: "7:30 AM" });
  });
});
