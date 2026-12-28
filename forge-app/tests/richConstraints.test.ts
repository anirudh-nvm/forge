import { describe, it, expect } from "vitest";
import { readPlace } from "../src/brain/pipeline/Place";
import { scheduleDay } from "../src/brain/Scheduler";
import type { FlexibleTask } from "../src/brain/types";

const EARLY = new Date(2026, 11, 28, 6);

function makeTask(overrides: Partial<FlexibleTask>): FlexibleTask {
  return { title: "Task", constraints: [], ...overrides };
}

function endHour24(time: string): number {
  const match = time.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/i);
  if (!match) return 0;
  let h = parseInt(match[1], 10);
  const p = match[3]?.toUpperCase();
  if (p === "PM" && h !== 12) h += 12;
  if (p === "AM" && h === 12) h = 0;
  return h;
}

function startHour24(time: string): number {
  return endHour24(time);
}

describe("Rich Constraints", () => {
  describe("reading them", () => {
    it("maps 'before sleeping' to the bedtime anchor", () => {
      const [c] = readPlace("journal before sleeping").where;
      expect(c).toEqual({ type: "before", target: "Bedtime" });
    });

    it("maps 'before bed' to the bedtime anchor", () => {
      const [c] = readPlace("read before bed").where;
      expect(c).toEqual({ type: "before", target: "Bedtime" });
    });

    it("maps 'before bedtime' to the bedtime anchor", () => {
      const [c] = readPlace("stretch before bedtime").where;
      expect(c).toEqual({ type: "before", target: "Bedtime" });
    });

    it("maps 'after waking up' to the wake anchor", () => {
      const [c] = readPlace("meditate after waking up").where;
      expect(c).toEqual({ type: "after", target: "Wake" });
    });

    it("maps 'after waking' to the wake anchor", () => {
      const [c] = readPlace("run after waking").where;
      expect(c).toEqual({ type: "after", target: "Wake" });
    });

    it("maps 'this evening' to evening constraint", () => {
      const [c] = readPlace("call parents this evening").where;
      expect(c).toEqual({ type: "evening" });
    });

    it("maps 'later tonight' to evening constraint", () => {
      const [c] = readPlace("study later tonight").where;
      expect(c).toEqual({ type: "evening" });
    });

    it("maps 'after lunch' to after lunch constraint", () => {
      const [c] = readPlace("read after lunch").where;
      expect(c).toEqual({ type: "after", target: "Lunch" });
    });

    it("maps 'before class' to before class constraint", () => {
      const [c] = readPlace("review notes before class").where;
      expect(c).toEqual({ type: "before", target: "Class" });
    });

    it("maps 'after work' to after work constraint", () => {
      const [c] = readPlace("gym after work").where;
      expect(c).toEqual({ type: "after", target: "Work" });
    });

    it("deduplicates overlapping before/bedtime matches", () => {
      const constraints = readPlace("read before bed").where;
      const before = constraints.filter(c => c.type === "before");
      expect(before).toHaveLength(1);
      expect(before[0].target).toBe("Bedtime");
    });

    it("finds nothing when they didn't say", () => {
      expect(readPlace("finish assignment")).toEqual({ where: [], rest: "finish assignment" });
    });
  });

  describe("scheduling against anchors", () => {
    it("places a task before bedtime (11 PM)", () => {
      const plan = scheduleDay(
        [],
        [makeTask({ title: "Journal", constraints: [{ type: "before", target: "Bedtime" }] })], { now: EARLY });
      const journal = plan.commitments.find(c => c.title === "Journal");
      expect(journal).toBeDefined();
      expect(endHour24(journal!.endTime)).toBeLessThanOrEqual(23);
    });

    it("places a task after waking first thing: they're up", () => {
      const plan = scheduleDay(
        [],
        [makeTask({ title: "Meditation", constraints: [{ type: "after", target: "Wake" }] })], { now: EARLY });
      const meditation = plan.commitments.find(c => c.title === "Meditation");
      expect(meditation).toBeDefined();
      expect(meditation!.startTime).toBe("6:15 AM");
    });

    it("places a task before dinner using the dinner anchor", () => {
      const plan = scheduleDay(
        [],
        [makeTask({ title: "Exercise", constraints: [{ type: "before", target: "dinner" }] })], { now: EARLY });
      const exercise = plan.commitments.find(c => c.title === "Exercise");
      expect(exercise).toBeDefined();
      expect(endHour24(exercise!.endTime)).toBeLessThanOrEqual(20);
    });
  });
});

describe("how people say where something goes", () => {
  it.each([
    ["gym after my office meeting", [{ type: "after", target: "Office meeting" }]],
    ["call mom once i'm done with college", [{ type: "after", target: "College" }]],
    ["gym when i get back from work", [{ type: "after", target: "Work" }]],
    ["read before i go to bed", [{ type: "before", target: "Bedtime" }]],
    ["dsa after the party", [{ type: "after", target: "Party" }]],
    ["gym after that", [{ type: "after", target: "that" }]],
    ["gym after", [{ type: "after", target: "that" }]],
    ["gym afterwards", [{ type: "after", target: "that" }]],
    ["walk after lunch before college", [{ type: "after", target: "Lunch" }, { type: "before", target: "College" }]],
    ["dsa at night", [{ type: "night" }]],
    ["late night study", [{ type: "night" }]],
    ["morning run", [{ type: "morning" }]],
    ["call mom during lunch", []],
    ["look after kids", []],
    ["finish it before he comes", []],
  ])("%s", (text, where) => expect(readPlace(text).where).toEqual(where));

  it("leaves the words for what it is", () => {
    expect(readPlace("after college gym").rest.trim()).toBe("·  gym");
    expect(readPlace("groceries after work").rest.trim()).toBe("groceries  ·");
  });
});
