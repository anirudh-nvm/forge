/** From their words to a day, on the phone. */
import { describe, expect, it } from "vitest";
import { generatePlan } from "../src/brain/Brain";
import { isAbout } from "../src/brain/PriorityKeywords";
import type { BrainInput } from "../src/brain/types";
import { isOnCalendar } from "../src/day/Promises";
import { displayTitle } from "../src/types/commitment";

const plan = (conversation: string, more: Partial<BrainInput> = {}) =>
  generatePlan({ conversation, priorities: [], currentTime: new Date(2026, 11, 28, 8), ...more }).todayPlan;
const on = (...args: Parameters<typeof plan>) => plan(...args).commitments.map((c) => `${c.title} ${c.startTime} – ${c.endTime}`);
const event = (title: string, from: number, to: number) => ({ title, start: new Date(2026, 11, 28, from), end: new Date(2026, 11, 28, to) });

describe("what isn't for today", () => {
  it("is said, next to what is", () => {
    const { commitments, unscheduled } = plan("dentist tomorrow, gym at 6");
    expect(commitments.map((c) => c.title)).toEqual(["Gym"]);
    expect(unscheduled).toEqual([{ title: "Dentist", reason: "you said tomorrow" }]);
  });

  it("is said when it's all there is", () => {
    expect(plan("dentist tomorrow")).toMatchObject({ commitments: [], timeline: [], unscheduled: [{ title: "Dentist", reason: "you said tomorrow" }], status: "draft" });
  });
});

describe("what they asked Forge to protect", () => {
  it("is known by what it's about, in whole words", () => {
    expect(isAbout({ title: "Gym" }, ["health"])).toBe(true);
    expect(isAbout({ title: "Exam Prep", label: "Physics mock" }, ["studies"])).toBe(true);
    expect(isAbout({ title: "Brunch" }, ["health"])).toBe(false);
    expect(isAbout({ title: "Groceries" }, ["health", "studies"])).toBe(false);
  });

  it("can be something they wrote themselves", () => {
    expect(isAbout({ title: "Practice guitar" }, ["my guitar"])).toBe(true);
    expect(isAbout({ title: "Fix my bike" }, ["my guitar"])).toBe(false);
  });

  it("keeps its place when not everything fits", () => {
    const evening = { currentTime: new Date(2026, 11, 28, 22, 40) };
    expect(on("gaming and gym", evening)).toEqual(["Gaming 10:45 PM – 11:45 PM"]);
    expect(on("gaming and gym", { ...evening, priorities: ["health"] })).toEqual(["Gym 10:45 PM – 11:45 PM"]);
  });
});

describe("a time of day that works for them", () => {
  const preferredWindows = { gym: "evening" as const };

  it("is used when they didn't say", () => {
    expect(on("gym", { preferredWindows })).toEqual(["Gym 5:00 PM – 6:00 PM"]);
    expect(on("gym in the morning", { preferredWindows })).toEqual(["Gym 9:00 AM – 10:00 AM"]);
  });

  it("gives way when there's no room then", () => {
    expect(on("office 10am to 11:30pm, gym", { preferredWindows })[0]).toMatch(/^Gym \d+:\d+ AM/);
  });
});

describe("what's on their calendar", () => {
  const sync = [event("Team sync", 14, 15)];
  /** Name, time, and a star when it's the calendar's. */
  const shown = (said: string, calendarEvents: BrainInput["calendarEvents"]) =>
    plan(said, { calendarEvents }).commitments.map((c) => `${displayTitle(c)} ${c.startTime} – ${c.endTime}${isOnCalendar(c) ? " *" : ""}`);

  it("is planned around", () => {
    expect(shown("study 1 hour after 2pm", sync)).toEqual(["Team sync 2:00 PM – 3:00 PM *", "Study 3:00 PM – 4:00 PM"]);
  });

  it("isn't a plan on its own", () => {
    expect(shown("i'm so tired", sync)).toEqual([]);
  });

  it("isn't planned twice when they mention it too", () => {
    expect(shown("team sync at 2pm, gym at 6", sync)).toEqual(["Team sync 2:00 PM – 3:00 PM", "Gym 6:00 PM – 7:00 PM"]);
    expect(shown("meeting with sara at 2pm", [event("Meeting with raj", 14, 15)])).toHaveLength(2);
  });

  it("knows when, for something they only named", () => {
    expect(shown("gym, dsa", [event("Gym", 18, 19)])).toEqual(["DSA Practice 9:00 AM – 10:00 AM", "Gym 6:00 PM – 7:00 PM"]);
    // Three hours of studying isn't the study group.
    expect(shown("study 3 hours", [event("Study group", 18, 19)])).toEqual(["Study 9:00 AM – 12:00 PM", "Study group 6:00 PM – 7:00 PM *"]);
  });

  it("is part of college when it's one of the day's classes", () => {
    expect(shown("college 9 to 4, gym", [event("DBMS lecture", 10, 11), event("Interview", 14, 15)])).toEqual([
      "College 9:00 AM – 2:00 PM", "Interview 2:00 PM – 3:00 PM *", "College 3:00 PM – 4:00 PM", "Gym 4:30 PM – 5:30 PM",
    ]);
  });

  it("can be what something goes after", () => {
    expect(shown("gym after class", [event("DBMS lecture", 10, 11)])).toEqual(["DBMS lecture 10:00 AM – 11:00 AM *", "Gym 11:00 AM – 12:00 PM"]);
    expect(shown("dsa", [event("Lunch with Sam", 12, 13)])).toEqual(["DSA Practice 9:00 AM – 10:00 AM", "Lunch with Sam 12:00 PM – 1:00 PM *"]);
  });

  it("stays the calendar's when something goes in the middle of it", () => {
    expect(shown("lunch at 1", [event("Workshop", 10, 17)])).toEqual(["Workshop 10:00 AM – 1:00 PM *", "Lunch 1:00 PM – 2:00 PM", "Workshop 2:00 PM – 5:00 PM *"]);
  });
});

describe("a day planned for after they sleep", () => {
  it("says what they'd sleep through", () => {
    const { unscheduled } = plan("gym at 6:30am, finish assignment by 7am, dsa", { afterSleep: true });
    expect(unscheduled).toEqual([{ title: "Gym", reason: "6:30 am – 7:30 am is before you wake up" }, { title: "Assignment", reason: "7:00 am is before you wake up" }]);
  });
});
