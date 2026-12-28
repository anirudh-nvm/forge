/** When they get up, go to bed, and have time: about the day, not things to do in it. */
import { describe, expect, it } from "vitest";
import { readDay } from "../src/brain/pipeline/DayEdges";
import { asClock } from "../src/utils/spokenTime";
import { formatTime, parseTimeToMinutes } from "../src/utils/timeUtils";

const read = (text: string, at = "8:00 AM") => readDay(asClock(text), parseTimeToMinutes(at));
const clock = (minutes: number | undefined) => (minutes === undefined ? undefined : Number.isFinite(minutes) ? formatTime(minutes / 60) : "any");
const spans = (slots: { start: number; end: number }[]) => slots.map((s) => `${clock(s.start)} – ${clock(s.end)}`);

describe("bed", () => {
  it.each([
    ["sleep at 11", "11:00 PM"],
    ["i'll sleep at around 2:30 a.m.", "2:30 AM"],
    ["read before sleeping at 2:30am", "2:30 AM"],
    ["in bed by 10", "10:00 PM"],
    ["staying up till 2", "2:00 AM"],
    ["awake until 1am", "1:00 AM"],
    ["i have to go to bed at 9:30", "9:30 PM"],
    ["sleep at midnight", "12:00 AM"],
    ["sleep at 12", "12:00 AM"],
    ["sleep from 11 to 7", "11:00 PM"],
    ["bedtime is 11", "11:00 PM"],
    ["i want to sleep early, by 10", undefined],
    ["gym at 1am", undefined],
  ])("%s: %s", (text, bed) => expect(clock(read(text).bed)).toBe(bed));

  it("isn't one when it has already passed", () => expect(read("sleep at 11", "11:30 PM").bed).toBeUndefined());

  it("leaves what they do before it", () => {
    expect(read("read before sleeping at 2:30am").rest).toBe("read before bed");
    expect(read("gym at 8pm, read before bed, sleep at midnight").rest).toBe("gym at 8pm, read before bed,");
  });

  it.each(["sleep for 8 hours, gym", "8 hours of sleep, gym", "8 hours sleep, gym", "at least 7 hours sleep, gym"])("isn't in how long they want to sleep: %s", (text) => {
    expect(read(text)).toMatchObject({ bed: undefined, rest: ", gym" });
  });

  it("leaves a nap to be planned", () => expect(read("sleep from 2 to 4")).toMatchObject({ bed: undefined, rest: "sleep from 2 to 4" }));
});

describe("getting up", () => {
  it("is when the day starts", () => {
    expect(clock(read("wake up at 7 gym at 8", "6:00 AM").wake)).toBe("7:00 AM");
    expect(read("wake up at 7 gym at 8", "6:00 AM").rest).toBe(", gym at 8");
  });

  it("means nothing once they're up", () => {
    expect(read("woke up at 7, gym")).toMatchObject({ wake: undefined, rest: ", gym" });
    expect(read("wake up at 7, gym").wake).toBeUndefined();
  });
});

describe("time they have", () => {
  it.each([
    ["i'm free after 6. gym", ["6:00 PM – any"]],
    ["free from 6 to 10", ["6:00 PM – 10:00 PM"]],
    ["free between 4 and 8", ["4:00 PM – 8:00 PM"]],
    ["i'm home by 6, then gym and dsa", ["6:00 PM – any"]],
    ["back home at 6", ["6:00 PM – any"]],
    ["i get home around 6:30", ["6:30 PM – any"]],
    ["reach home at 6", ["6:00 PM – any"]],
    ["i have time from 4 to 6", ["4:00 PM – 6:00 PM"]],
    ["busy till 4", ["4:00 PM – any"]],
    ["not free till 6", ["6:00 PM – any"]],
    ["i'm free till 2", ["8:00 AM – 2:00 PM"]],
    ["busy after 8pm", ["8:00 AM – 8:00 PM"]],
    ["free 2 to 4 and 6 to 8", ["2:00 PM – 4:00 PM", "6:00 PM – 8:00 PM"]],
  ])("%s", (text, free) => {
    expect(spans(read(text).free)).toEqual(free);
    expect(read(text).rest).not.toMatch(/\d/);
  });

  it("knows when they're busy", () => {
    expect(spans(read("busy from 2 to 4, gym").busy)).toEqual(["2:00 PM – 4:00 PM"]);
    expect(read("busy from 2 to 4, gym").free).toEqual([]);
  });

  it("isn't given by leaving home", () => {
    expect(read("leave home at 3")).toMatchObject({ free: [], rest: "leave home at 3" });
  });

  it("says nothing about a day it wasn't told about", () => {
    expect(read("gym at 6, dsa for 2 hours")).toEqual({ free: [], busy: [], bed: undefined, wake: undefined, rest: "gym at 6, dsa for 2 hours" });
  });
});
