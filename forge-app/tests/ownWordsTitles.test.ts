import { describe, it, expect } from "vitest";

import { generatePlan } from "../src/brain/Brain";
import { readPlan } from "../src/brain/ReadPlan";
import { liveBrief } from "../src/day/LiveBrief";
import { displayTitle } from "../src/types/commitment";

const morning = new Date("2026-12-13T07:00:00");

async function plan(conversation: string) {
  const out = await generatePlan({ conversation, priorities: [], currentTime: morning });
  return out.todayPlan;
}

function label(sentence: string): string | undefined {
  const { fixed, tasks } = readPlan(sentence, { now: morning });
  return [...fixed, ...tasks][0].label;
}

describe("labels keep the user's own words", () => {
  it("keeps the person in a call", () => {
    expect(label("call mom at 6pm")).toBe("Call mom");
    expect(label("talk to parents at 7pm")).toBe("Talk to parents");
  });

  it("keeps the subject after a study word", () => {
    expect(label("study physics for 2 hours")).toBe("Study physics");
    expect(label("revise chapter 4 for an hour")).toBe("Revise chapter 4");
  });

  it("adds nothing for a lone keyword or a plain match", () => {
    expect(label("read for 30 min before bed")).toBeUndefined();
    expect(label("2 hours of dsa after college")).toBeUndefined();
    expect(label("gym at 7am for an hour")).toBeUndefined();
    expect(label("college 9 to 5")).toBeUndefined();
    expect(label("study 3 hours")).toBeUndefined();
  });

  it("stops at time and connector words", () => {
    expect(label("study physics tonight")).toBe("Study physics");
    expect(label("dinner with family at 8")).toBe("Dinner with family");
  });
});

describe("plans keep the canonical title and add the label", () => {
  it("schedules study physics as Study, shown as Study physics", async () => {
    const p = await plan("study physics for 2 hours");
    const c = p.commitments.find((x) => x.title === "Study");
    expect(c?.label).toBe("Study physics");
    expect(displayTitle(c!)).toBe("Study physics");
    expect(p.timeline.find((t) => t.id === c!.id)?.label).toBe("Study physics");
  });

  it("numbers split sessions in the label too", async () => {
    const p = await plan("study physics for 4 hours in 2 sessions");
    expect(p.commitments.map((c) => c.label)).toEqual(["Study physics (session 1/2)", "Study physics (session 2/2)"]);
  });

  it("says it in their words at the top of the day", async () => {
    const p = await plan("call mom at 6pm");
    const { headline } = liveBrief(p, new Date("2026-12-13T17:30:00"), { personality: "supportive", lifeDirection: null, priorities: [] });
    expect(headline).toBe("first up: call mom at 6:00 pm.");
  });

  it("falls back to the title when there is no label", () => {
    expect(displayTitle({ title: "Gym" })).toBe("Gym");
    expect(displayTitle({ title: "Gym", label: "  " })).toBe("Gym");
  });
});

describe("timed events without a default length", () => {
  it("keeps call mom at 6pm as a one-hour event", async () => {
    const p = await plan("call mom at 6pm");
    const c = p.commitments.find((x) => x.title === "Call Parents");
    expect(c?.startTime).toBe("6:00 PM");
    expect(c?.endTime).toBe("7:00 PM");
  });
});
