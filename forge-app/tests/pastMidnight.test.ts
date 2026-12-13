import { describe, it, expect, vi, afterEach } from "vitest";

import { generatePlan } from "../src/brain/Brain";
import { findLateBedtime } from "../src/brain/Preprocessor";
import { parseTimeToDecimal, dayMinutesNow } from "../src/utils/timeUtils";
import { setStartedEarly, forgeDate } from "../src/day/ForgeDay";
import { getSessionState } from "../src/engine/SessionEngine";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() },
}));

const morning = new Date(2026, 11, 14, 10, 0);

async function plan(text: string, now = morning) {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const r = await generatePlan({ conversation: text, priorities: [], currentTime: now });
  return {
    items: r.todayPlan.commitments.map((c) => [c.title, c.startTime, c.endTime]),
    unscheduled: r.todayPlan.unscheduled,
  };
}

afterEach(() => setStartedEarly(null));

describe("times after midnight belong to tonight", () => {
  it("orders 12–4 AM after 11 PM", () => {
    expect(parseTimeToDecimal("12:30 AM")).toBe(24.5);
    expect(parseTimeToDecimal("3:59 AM")).toBeCloseTo(27.98, 1);
    expect(parseTimeToDecimal("4:00 AM")).toBe(4);
    expect(parseTimeToDecimal("11:00 PM")).toBe(23);
  });

  it("puts now at the end of today when up late, and before the plan after starting early", () => {
    const late = new Date(2026, 11, 15, 1, 0);
    expect(dayMinutesNow(late)).toBe(25 * 60);
    setStartedEarly(forgeDate(new Date(2026, 11, 15, 9, 0)));
    expect(dayMinutesNow(late)).toBe(60);
  });

  it("schedules an after-midnight event said in the morning for tonight", async () => {
    const r = await plan("call with friend at 12:30am");
    expect(r.items).toEqual([["Call", "12:30 AM", "1:30 AM"]]);
    expect(r.unscheduled).toEqual([]);
  });

  it("keeps the full length of an event that crosses midnight", async () => {
    expect((await plan("movie at 11:30pm for 2 hours")).items).toEqual([["Movie", "11:30 PM", "1:30 AM"]]);
  });

  it("uses a stated duration for any timed event", async () => {
    expect((await plan("movie at 8pm for 2 hours")).items).toEqual([["Movie", "8:00 PM", "10:00 PM"]]);
    expect((await plan("meeting at 3pm for 90 minutes")).items).toEqual([["Meeting", "3:00 PM", "4:30 PM"]]);
  });
});

describe("flexible tasks go past midnight only when the user will be up", () => {
  const day = "college 10 to 8, 3 hours of dsa, read for 30 min before bed";

  it("keeps the day ending at midnight by default", async () => {
    const r = await plan(day);
    expect(r.items.some(([t]) => t === "DSA Practice")).toBe(false);
    expect(r.unscheduled.map((u) => u.title)).toContain("DSA Practice");
  });

  it("uses the night up to a late bedtime", async () => {
    const r = await plan(`${day}, sleep at 1am`);
    expect(r.items).toContainEqual(["DSA Practice", "9:30 PM", "12:30 AM"]);
    expect(r.unscheduled).toEqual([]);
  });

  it("reads late bedtimes, and ignores early ones", () => {
    expect(findLateBedtime("i'll sleep at 1am")).toBe(25);
    expect(findLateBedtime("staying up till 2am")).toBe(26);
    expect(findLateBedtime("sleep at 11pm")).toBeNull();
    expect(findLateBedtime("gym at 1am")).toBeNull();
  });
});

describe("sessions after midnight", () => {
  it("is active at 12:15 AM for an 11:30 PM – 12:30 AM session", () => {
    const s = { id: "s", commitmentId: "c", scheduledStart: "11:30 PM", scheduledEnd: "12:30 AM", status: "pending" } as never;
    expect(getSessionState(s, new Date(2026, 11, 15, 0, 15))).toBe("active");
  });
});
