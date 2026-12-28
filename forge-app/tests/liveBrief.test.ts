/** The line at the top of Today: where the day stands, and what's next. */
import { afterEach, describe, expect, it } from "vitest";
import { forgeDate, setStartedEarly } from "../src/day/ForgeDay";
import { liveBrief, onNow, upNext } from "../src/day/LiveBrief";
import type { MentorPersonality } from "../src/onboarding/OnboardingTypes";
import type { TodayPlan } from "../src/types/todayPlan";
import { day } from "./helpers/day";

const at = (h: number, m = 0) => new Date(2026, 11, 28, h, m);
const today = day(
  ["College", "9:00 AM", "1:00 PM", { locked: true }],
  ["DSA", "3:00 PM", "5:00 PM", { label: "Dsa graphs" }],
  ["Gym", "7:00 PM", "8:00 PM"]
);
const brief = (plan: TodayPlan, now: Date, personality: MentorPersonality = "supportive", lifeDirection: string | null = null) =>
  liveBrief(plan, now, { personality, lifeDirection, priorities: [] });

describe("the line at the top of the day", () => {
  it("says what comes first, before anything has begun", () => {
    expect(brief(today, at(7))).toEqual({ headline: "first up: college at 9:00 am." });
  });

  it("doesn't start the day over once the first thing is done", () => {
    const later = day(["College", "9:00 AM", "1:00 PM", { locked: true, completed: true }], ["DSA", "3:00 PM", "5:00 PM"]);
    expect(brief(later, at(13)).headline).toBe("dsa starts in 2 hours.");
  });

  it("counts down to what's next, in hours when it's far off", () => {
    expect(brief(today, at(13, 10)).headline).toBe("dsa graphs starts in 1h 50m.");
    expect(brief(today, at(14, 59)).headline).toBe("dsa graphs starts in 1 minute.");
    expect(brief(today, at(17)).headline).toBe("gym starts in 2 hours.");
  });

  it("reminds them the way they asked, once a promise is near", () => {
    expect(brief(today, at(14, 30), "quiet").subline).toBeUndefined();
    expect(brief(today, at(14, 30), "supportive").subline).toBe("let's keep today's promise.");
    expect(brief(today, at(14, 30), "mentor", "interview ready").subline).toBe("one more step toward becoming interview ready.");
    expect(brief(today, at(14, 30), "mentor").subline).toBe("you said you'd do this.");
    expect(brief(today, at(13, 10), "supportive").subline).toBeUndefined();
  });

  it("doesn't call something tied to other people a promise", () => {
    const meeting = day(["Gym", "7:00 AM", "8:00 AM"], ["Meeting", "10:00 AM", "11:00 AM", { locked: true }]);
    expect(brief(meeting, at(9, 40))).toEqual({ headline: "meeting starts in 20 minutes." });
  });

  it("says how much is left of what they're in", () => {
    expect(brief(today, at(15, 20))).toEqual({ headline: "you're in dsa graphs.", subline: "1h 40m left." });
  });

  it("lets a break be a break", () => {
    const rest = day(["College", "9:00 AM", "1:00 PM", { locked: true }], ["Gym", "2:00 PM", "3:00 PM"]);
    rest.timeline.push({ id: "r", kind: "recovery", title: "Recovery", startTime: "1:00 PM", endTime: "1:20 PM", locked: false });
    expect(brief(rest, at(13, 5))).toEqual({ headline: "take 15 minutes for yourself.", subline: "then gym at 2:00 pm." });
  });

  it("counts only promises when the day is done, and never the ones that weren't kept", () => {
    const done = (gym: "completed" | "skipped") =>
      day(
        ["College", "9:00 AM", "1:00 PM", { locked: true, completed: true, outcome: "completed" }],
        ["DSA", "3:00 PM", "5:00 PM", { completed: true, outcome: "skipped" }],
        ["Gym", "7:00 PM", "8:00 PM", { completed: true, outcome: gym }]
      );
    expect(brief(done("completed"), at(21))).toEqual({ headline: "day complete.", subline: "you kept 1 of 2 promises." });
    expect(brief(done("skipped"), at(21))).toEqual({ headline: "day complete." });
  });

  it("asks after what hasn't been answered instead of counting it as missed", () => {
    const open = day(["DSA", "3:00 PM", "5:00 PM"], ["Gym", "7:00 PM", "8:00 PM", { completed: true, outcome: "completed" }]);
    expect(brief(open, at(21))).toEqual({ headline: "day complete.", subline: "how did dsa go?" });
  });

  it("has nothing to add on a day with nothing on it", () => {
    expect(brief(day(), at(10))).toEqual({ headline: "today is open." });
  });
});

describe("what they're in right now", () => {
  afterEach(() => setStartedEarly(null));

  it("begins at its first minute and is over at its last", () => {
    const at3 = (h: number, m: number) => onNow(today, at(h, m))?.title ?? null;
    expect([at3(14, 59), at3(15, 0), at3(16, 59), at3(17, 0)]).toEqual([null, "DSA", "DSA", null]);
  });

  it("is nothing once it's been answered", () => {
    expect(onNow(day(["DSA", "3:00 PM", "5:00 PM", { completed: true }]), at(16))).toBeNull();
    expect(onNow(null, at(16))).toBeNull();
  });

  it("is still tonight's plan after midnight", () => {
    const late = day(["Gym", "6:00 AM", "7:00 AM"], ["Late study", "11:30 PM", "12:30 AM"]);
    expect(onNow(late, at(0, 10))?.title).toBe("Late study");
  });

  it("is nothing yet at midnight when they've already started the next day", () => {
    const next = day(["Gym", "6:00 AM", "7:00 AM"], ["Late study", "11:30 PM", "12:30 AM"]);
    setStartedEarly(forgeDate(at(4)));
    expect(onNow(next, at(0, 10))).toBeNull();
    expect(brief(next, at(0, 10)).headline).toBe("first up: gym at 6:00 am.");
  });
});

describe("what's up next", () => {
  const name = (plan: TodayPlan, now: Date) => upNext(plan, now)?.title ?? null;

  it("is what they're in, or else the first thing still ahead", () => {
    expect(name(today, at(7))).toBe("College");
    expect(name(today, at(10))).toBe("College");
    expect(name(today, at(13, 10))).toBe("DSA");
    expect(name(today, at(17, 30))).toBe("Gym");
    expect(name(today, at(20, 30))).toBeNull();
  });

  it("passes over what they've already answered for", () => {
    const early = day(["DSA", "3:00 PM", "5:00 PM", { completed: true }], ["Gym", "7:00 PM", "8:00 PM"]);
    expect(name(early, at(14))).toBe("Gym");
  });
});
