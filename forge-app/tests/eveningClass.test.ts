import { describe, expect, it, vi } from "vitest";
import { generatePlan } from "../src/brain/Brain";
import { displayTitle } from "../src/types/commitment";
import { parseTimeToDecimal } from "../src/utils/timeUtils";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() },
}));

const evening = new Date(2026, 11, 23, 18, 46);

async function plan(conversation: string, now = evening) {
  const { todayPlan } = await generatePlan({ conversation, priorities: [], currentTime: now });
  const find = (name: RegExp) => todayPlan.commitments.filter((c) => name.test(`${c.title} ${c.label ?? ""}`));
  return { todayPlan, find };
}

const SAID = [
  "class at 7pm, read before sleeping at 2:30am",
  "class at 7pm, reading before sleep at 2:30am",
  "class at 7pm, reading before bed, sleep at 2:30am",
  "class at 7pm, read before sleeping, sleep around 2:30am",
  "so i have a class at 7:00 p.m. and then i have to read before sleeping and i'll sleep at around 2:30 a.m.",
];

describe("an evening class, then reading before bed", () => {
  it.each(SAID)("%s", async (said) => {
    const { todayPlan, find } = await plan(said);
    expect(find(/college|class/i).map((c) => [c.startTime, c.endTime])).toEqual([["7:00 PM", "8:00 PM"]]);
    const reading = find(/reading/i);
    expect(reading).toHaveLength(1);
    expect(parseTimeToDecimal(reading[0].startTime)).toBeGreaterThanOrEqual(20);
    expect(parseTimeToDecimal(reading[0].endTime)).toBeLessThanOrEqual(26.5);
    expect(todayPlan.commitments).toHaveLength(2);
    expect(todayPlan.unscheduled).toEqual([]);
    expect(todayPlan.warnings.join(" ")).not.toMatch(/overlap/i);
  });

  it("calls it a class, as they did", async () => {
    const { find } = await plan(SAID[0]);
    expect(displayTitle(find(/college|class/i)[0]).toLowerCase()).toBe("class");
  });

  it.each(["sleep at midnight", "sleep at 12am", "bed at 1am"])("%s ends the day, it isn't something to do", async (bed) => {
    const { todayPlan } = await plan(`gym at 8pm, read before bed, ${bed}`);
    expect(todayPlan.commitments.map((c) => c.title)).toEqual(["Gym", "Reading"]);
  });

  it("still gives a morning of college the whole day", async () => {
    const { find } = await plan("college at 9am", new Date(2026, 11, 23, 7, 0));
    expect(find(/college/i).map((c) => [c.startTime, c.endTime])).toEqual([["9:00 AM", "5:00 PM"]]);
  });

  it("doesn't run college past midnight on a guess", async () => {
    const { find } = await plan("college at 7pm");
    expect(find(/college/i)[0].endTime).toBe("8:00 PM");
  });

  it("keeps a class the AI understood without an end time", async () => {
    const contract = {
      fixedEvents: [{ title: "Class", startTime: "7:00 PM" }], flexibleTasks: [], deadlines: [], constraints: [],
      questions: [], assumptions: [], clarifications: [], missing: [], preferences: [], confidence: 0.95,
    };
    const { todayPlan } = await generatePlan(
      { conversation: "class at 7pm", priorities: [], currentTime: evening },
      { ai: { isConfigured: () => true, chat: async () => ({ data: contract }) } } as never
    );
    expect(todayPlan.commitments.map((c) => [c.startTime, c.endTime])).toEqual([["7:00 PM", "8:00 PM"]]);
  });
});

it("says a clash in plain words", async () => {
  const { todayPlan } = await plan("office 9am to 1pm, meeting 12pm to 2pm", new Date(2026, 11, 23, 7, 0));
  expect(todayPlan.warnings.find((w) => /overlap/.test(w))).toMatch(/^office overlaps meeting from 12:00 PM to 1:00 PM$/i);
});
