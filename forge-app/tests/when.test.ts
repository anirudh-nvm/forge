/** When and for how long: what one part of a sentence says about time. */
import { describe, expect, it } from "vitest";
import { extractEntities } from "../src/brain/pipeline/EntityExtractor";
import { readWhen } from "../src/brain/pipeline/When";
import { asClock } from "../src/utils/spokenTime";
import { formatTime, parseTimeToMinutes } from "../src/utils/timeUtils";

const clock = (minutes: number) => formatTime(minutes / 60);

/** "9:00 AM to 5:00 PM, 60 min, after 4:00 PM" */
function when(text: string, { at = "8:00 AM", after }: { at?: string; after?: string } = {}): string {
  const said = asClock(text);
  const w = readWhen(said, {
    entity: extractEntities(said)[0]?.normalized ?? null,
    now: parseTimeToMinutes(at),
    previous: after ? parseTimeToMinutes(after) : undefined,
  });
  return [
    w.start !== undefined && (w.end !== undefined ? `${clock(w.start)} to ${clock(w.end)}` : `at ${clock(w.start)}`),
    w.start === undefined && w.end !== undefined && `until ${clock(w.end)}`,
    w.after !== undefined && `after ${clock(w.after)}`,
    w.before !== undefined && `before ${clock(w.before)}`,
    w.minutes !== undefined && `${w.minutes} min`,
  ].filter(Boolean).join(", ");
}

const words = (text: string) => readWhen(asClock(text), { entity: extractEntities(text)[0]?.normalized ?? null, now: 480 }).rest.replace(/\s+/g, " ").trim();

describe("a time", () => {
  it.each([
    ["gym at 6", "at 6:00 PM"],
    ["gym 6pm", "at 6:00 PM"],
    ["gym 6", "at 6:00 PM"],
    ["gym 6 today", "at 6:00 PM"],
    ["6pm gym", "at 6:00 PM"],
    ["gym @6", "at 6:00 PM"],
    ["gym at 6ish", "at 6:00 PM"],
    ["gym around 6", "at 6:00 PM"],
    ["gym at 6.30", "at 6:30 PM"],
    ["gym at 6:15am", "at 6:15 AM"],
    ["gym at half past six", "at 6:30 PM"],
    ["gym at 18:00", "at 6:00 PM"],
    ["gym at 7 in the evening", "at 7:00 PM"],
    ["lunch at noon", "at 12:00 PM"],
    ["movie at midnight", "at 12:00 AM"],
    ["gym from 6", "at 6:00 PM"],
    ["gym starting at 6", "at 6:00 PM"],
    ["gym at 5 or 6", "at 5:00 PM"],
    ["gym shaam 6 baje", "at 6:00 PM"],
  ])("%s is %s", (text, expected) => expect(when(text)).toBe(expected));

  it.each([
    ["gym at 9", "8:00 AM", undefined, "at 9:00 AM"],
    ["call mom around 8", "8:00 AM", undefined, "at 8:00 PM"],
    ["dsa at 8", "7:00 AM", "7:00 PM", "at 8:00 PM"],
    ["meeting at 10", "8:00 AM", "7:00 PM", "at 10:00 AM"],
    ["meeting at 8", "3:00 PM", undefined, "at 8:00 PM"],
    ["class at 7", "8:00 AM", undefined, "at 7:00 PM"],
    ["standup at 9", "9:30 AM", undefined, "at 9:00 AM"],
    ["office at 10", "10:30 AM", undefined, "at 10:00 AM"],
    ["gym at 6", "7:00 PM", undefined, "at 6:00 PM"],
    ["dinner at 8", "7:00 AM", undefined, "at 8:00 PM"],
    ["breakfast at 8", "7:00 AM", undefined, "at 8:00 AM"],
    ["breakfast at 8", "1:00 PM", undefined, "at 8:00 AM"],
    ["lunch at 11:30", "7:00 AM", undefined, "at 11:30 AM"],
    ["movie at 12", "10:00 PM", undefined, "at 12:00 AM"],
    ["movie at 1", "8:00 AM", undefined, "at 1:00 PM"],
  ])("without am or pm, %s said at %s (after %s) is %s", (text, at, after, expected) => expect(when(text, { at, after })).toBe(expected));
});

describe("from and to", () => {
  it.each([
    ["college 9 to 5", "9:00 AM to 5:00 PM"],
    ["college from 9:30 to 4:45", "9:30 AM to 4:45 PM"],
    ["college 10-2", "10:00 AM to 2:00 PM"],
    ["college 10am-2", "10:00 AM to 2:00 PM"],
    ["college 9 till 1", "9:00 AM to 1:00 PM"],
    ["lab from 2 to 4", "2:00 PM to 4:00 PM"],
    ["lab from 14:00 to 17:30", "2:00 PM to 5:30 PM"],
    ["shift from 9pm to 5", "9:00 PM to 5:00 AM"],
    ["dsa 9 to 10pm", "9:00 PM to 10:00 PM"],
    ["office 9 to 6pm", "9:00 AM to 6:00 PM"],
    ["study 11 to 1pm", "11:00 AM to 1:00 PM"],
    ["movie 7 to 10", "7:00 PM to 10:00 PM"],
    ["meeting between 3 and 4", "3:00 PM to 4:00 PM"],
    ["college 9 se 4 tak", "9:00 AM to 4:00 PM"],
    ["college starts at 9 and ends at 4", "9:00 AM to 4:00 PM"],
  ])("%s is %s", (text, expected) => expect(when(text)).toBe(expected));

  it("keeps what is already going on", () => {
    expect(when("college 9 to 5", { at: "11:00 AM" })).toBe("9:00 AM to 5:00 PM");
    expect(when("study 10 to 1", { at: "11:00 AM" })).toBe("10:00 AM to 1:00 PM");
  });

  it("stays in the evening after something in the evening", () => {
    expect(when("dsa 8 to 10", { at: "7:00 AM", after: "7:00 PM" })).toBe("8:00 PM to 10:00 PM");
  });

  it.each(["study chapters 4 to 6", "do 1 to 2 sessions of dsa", "run 5 to 10 km", "read chapter 4", "solve 20 problems", "run 5k", "pages 10 to 20 of the book"])(
    "%s holds no time", (text) => expect(when(text)).toBe("")
  );
});

describe("when it's over", () => {
  it.each([
    ["college till 5", "until 5:00 PM"],
    ["work until 5:30", "until 5:30 PM"],
    ["college ends at 4", "until 4:00 PM"],
    ["college is over by 4", "until 4:00 PM"],
    ["back from college at 4", "until 4:00 PM"],
    ["office off at 6", "until 6:00 PM"],
    ["leave for college at 9", "at 9:00 AM"],
    ["reach office by 10", "at 10:00 AM"],
    ["go back to college at 4", "at 4:00 PM"],
  ])("%s is %s", (text, expected) => expect(when(text)).toBe(expected));
});

describe("limits", () => {
  it.each([
    ["gym after 5", "after 5:00 PM"],
    ["gym after 5pm", "after 5:00 PM"],
    ["gym before 9", "before 9:00 PM"],
    ["gym but not before 5", "after 5:00 PM"],
    ["gym no later than 8", "before 8:00 PM"],
    ["finish assignment by 6", "before 6:00 PM"],
    ["get gym done by 7", "before 7:00 PM"],
    ["gym between 5 and 8", "after 5:00 PM, before 8:00 PM"],
    ["gym after 5 before 8", "after 5:00 PM, before 8:00 PM"],
    ["1 hour of gym between 5 and 8", "after 5:00 PM, before 8:00 PM, 60 min"],
    ["2 hours of dsa from 4 to 8", "after 4:00 PM, before 8:00 PM, 120 min"],
    ["gym 6 baje ke baad", "after 6:00 PM"],
  ])("%s is %s", (text, expected) => expect(when(text)).toBe(expected));

  it("turns round for what they don't want", () => {
    const at = (text: string, now: string) => readWhen(text, { entity: "Gym", now: parseTimeToMinutes(now), no: true });
    expect(at("no gym before 5", "8:00 AM")).toMatchObject({ after: 17 * 60 });
    expect(at("no gym after 9", "7:00 AM")).toMatchObject({ before: 21 * 60 });
  });
});

describe("how long", () => {
  it.each([
    ["read for 30 min", 30],
    ["read for 30min", 30],
    ["read for 45 mins", 45],
    ["read for 20 minutes", 20],
    ["study for 1 hour", 60],
    ["study for 1.5 hours", 90],
    ["code for 2 hrs", 120],
    ["code for 2h", 120],
    ["dsa for an hour and a half", 90],
    ["2 and a half hours of dsa", 150],
    ["a couple of hours of dsa", 120],
    ["half an hour of reading", 30],
    ["90-minute study session", 90],
    ["study 2 to 3 hours", 150],
    ["do ghante dsa", 120],
    ["at least 2 hours of dsa", 120],
  ])("%s is %i minutes", (text, minutes) => expect(when(text)).toBe(`${minutes} min`));

  it("goes with a start or an end", () => {
    expect(when("movie at 8pm for 2 hours")).toBe("8:00 PM to 10:00 PM, 120 min");
    expect(when("dsa for 2 hours till 8")).toBe("6:00 PM to 8:00 PM, 120 min");
    expect(when("gym at 6 for an hour")).toBe("6:00 PM to 7:00 PM, 60 min");
  });

  it("isn't read out of a clock time", () => {
    expect(when("gym at 7 am")).toBe("at 7:00 AM");
    expect(when("meeting at 5 then lunch")).toBe("at 5:00 PM");
  });
});

describe("the words that are left", () => {
  it.each([
    ["study physics from 7 to 9", "study physics ·"],
    ["6pm gym", "· gym"],
    ["2 hours of dsa after 5", "· dsa ·"],
    ["read chapters 4 to 6 at 8pm", "read chapters 4 to 6 ·"],
    ["solve 20 problems for an hour", "solve 20 problems ·"],
  ])("%s leaves %s", (text, expected) => expect(words(text)).toBe(expected));
});

describe("sessions", () => {
  const read = (text: string) => {
    const { sessions, minutes } = readWhen(text, { entity: extractEntities(text)[0]?.normalized ?? null, now: 8 * 60 });
    return [sessions, minutes];
  };

  it.each([
    ["study 3 hours in 2 sessions", [2, 180]],
    ["dsa split into three blocks", [3, undefined]],
    ["2 sessions of dsa 90 minutes each", [2, 180]],
    ["2 sessions of dsa", [2, 120]],
    ["study for 2 hours", [undefined, 120]],
    ["study in 1 session", [undefined, undefined]],
  ])("%s", (text, expected) => expect(read(text)).toEqual(expected));
});
