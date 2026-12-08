import { describe, it, expect } from "vitest";
import { extractConstraints } from "../src/brain/pipeline/ConstraintExtractor";
import { detectDayExpression, isForToday } from "../src/brain/pipeline/TimeExpressions";
import { preprocessConversation } from "../src/brain/Preprocessor";
import { extractTimes } from "../src/brain/pipeline/TimeExtractor";

describe("Time Expressions", () => {
  describe("day detection", () => {
    it("detects tomorrow", () => {
      expect(detectDayExpression("finish cat tomorrow morning")).toEqual({ daysFromNow: 1, label: "tomorrow" });
    });

    it("detects the day after tomorrow", () => {
      expect(detectDayExpression("dentist the day after tomorrow")).toEqual({ daysFromNow: 2, label: "day after tomorrow" });
    });

    it("treats unqualified items as today", () => {
      expect(detectDayExpression("gym at 5")).toEqual({ daysFromNow: 0, label: "today" });
    });

    it("isForToday returns false for tomorrow", () => {
      expect(isForToday("first thing tomorrow gym")).toBe(false);
      expect(isForToday("study this evening")).toBe(true);
    });
  });

  describe("first thing / late afternoon constraints", () => {
    it("extracts first_thing", () => {
      const [c] = extractConstraints("first thing tomorrow cat");
      expect(c).toEqual({ type: "first_thing", target: undefined, tight: undefined });
    });

    it("extracts late_afternoon", () => {
      const [c] = extractConstraints("study late afternoon");
      expect(c.type).toBe("late_afternoon");
    });
  });

  describe("right after coupling", () => {
    it("adds tight after constraint for right after an entity", () => {
      const constraints = extractConstraints("decompress right after college");
      const after = constraints.find(c => c.type === "after" && c.target === "College");
      expect(after).toBeDefined();
      expect(after!.tight).toBe(true);
    });

    it("keeps plain after loose", () => {
      const constraints = extractConstraints("decompress after college");
      const after = constraints.find(c => c.type === "after" && c.target === "College");
      expect(after).toBeDefined();
      expect(after!.tight).not.toBe(true);
    });
  });

  describe("natural phrase understanding", () => {
    it("understands after lunch", () => {
      const [c] = extractConstraints("dsa anytime after lunch");
      const after = c.type === "after" && c.target === "Lunch" ? c : undefined;
      expect(after).toBeDefined();
    });

    it("understands before bed", () => {
      const [c] = extractConstraints("finish cat before bed");
      expect(c).toEqual({ type: "before", target: "Bedtime", tight: undefined });
    });

    it("understands after dinner", () => {
      const [c] = extractConstraints("cat after dinner");
      expect(c).toEqual({ type: "after", target: "Dinner", tight: undefined });
    });
  });

  describe("preprocessor deferral", () => {
    it("defers tomorrow items out of today's plan", () => {
      const { output } = preprocessConversation({
        conversation: "college from 9 to 5. gym tomorrow afternoon.",
        priorities: [],
        currentTime: new Date("2026-08-11T09:00:00"),
      });
      const todays = output.extractedItems.filter(i => i.name === "Gym");
      expect(todays).toHaveLength(0);
      expect(output.deferredItems.some(i => i.name === "Gym")).toBe(true);
    });

    it("keeps today items in plan", () => {
      const { output } = preprocessConversation({
        conversation: "gym at 5pm. college 9 to 5.",
        priorities: [],
        currentTime: new Date("2026-08-11T09:00:00"),
      });
      expect(output.extractedItems.some(i => i.name === "Gym")).toBe(true);
      expect(output.deferredItems).toHaveLength(0);
    });
  });

  describe("time ranges without am/pm", () => {
    it("reads 'from 9 to 5' as a working day, not 9 PM to 5 PM", () => {
      expect(extractTimes("college from 9 to 5")).toEqual({ startTime: "9:00 AM", endTime: "5:00 PM" });
    });

    it("reads a hyphenated range the same way", () => {
      expect(extractTimes("college 10-2")).toEqual({ startTime: "10:00 AM", endTime: "2:00 PM" });
    });

    it("keeps an afternoon range in the afternoon", () => {
      expect(extractTimes("lab from 2 to 4")).toEqual({ startTime: "2:00 PM", endTime: "4:00 PM" });
    });

    it("respects an explicit period on the start", () => {
      expect(extractTimes("shift from 9pm to 5")).toEqual({ startTime: "9:00 PM", endTime: "5:00 PM" });
    });
  });

  describe("minutes and 24-hour times", () => {
    it("keeps minutes in a range", () => {
      expect(extractTimes("college from 9:30 to 4:45")).toEqual({ startTime: "9:30 AM", endTime: "4:45 PM" });
    });

    it("keeps minutes with an explicit period", () => {
      expect(extractTimes("gym at 6:15am")).toEqual({ startTime: "6:15 AM" });
    });

    it("keeps minutes on until/around", () => {
      expect(extractTimes("work until 5:30")).toEqual({ endTime: "5:30 PM" });
      expect(extractTimes("done around 7:45")).toEqual({ endTime: "7:45 PM", approximate: true });
    });

    it("compares minutes when inferring AM for a range start", () => {
      // 11:30 PM is still before 11:45 PM, so the start stays PM
      expect(extractTimes("from 11:30 to 11:45")).toEqual({ startTime: "11:30 PM", endTime: "11:45 PM" });
    });

    it("converts 24-hour input instead of mislabelling it", () => {
      expect(extractTimes("lab from 14:00 to 17:30")).toEqual({ startTime: "2:00 PM", endTime: "5:30 PM" });
    });

    it("schedules a minute-precise fixed event end to end", async () => {
      const { output } = preprocessConversation({
        conversation: "college from 9:30 to 4:45.",
        priorities: [],
        currentTime: new Date("2026-08-11T08:00:00"),
      });
      const college = output.extractedItems.find(i => i.name === "College");
      expect(college).toMatchObject({ startTime: "9:30 AM", endTime: "4:45 PM" });
    });
  });

  describe("constraint reference points", () => {
    it("does not turn 'after college' into a second College task", () => {
      const { output } = preprocessConversation({
        conversation: "college from 9 to 5. i want to decompress right after college.",
        priorities: [],
        currentTime: new Date("2026-08-11T09:00:00"),
      });
      expect(output.extractedItems.filter(i => i.name === "College")).toHaveLength(1);
    });

    it("still finds the activity when it names a reference point", () => {
      const { output } = preprocessConversation({
        conversation: "dsa after lunch.",
        priorities: [],
        currentTime: new Date("2026-08-11T09:00:00"),
      });
      expect(output.extractedItems.map(i => i.name)).toEqual(["DSA Practice"]);
    });
  });
});