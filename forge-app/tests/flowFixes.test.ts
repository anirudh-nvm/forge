import { describe, it, expect, vi } from "vitest";

import { scheduleDay } from "../src/brain/Scheduler";
import { generatePlan } from "../src/brain/Brain";
import { extractTimes } from "../src/brain/pipeline/TimeExtractor";
import { extractQuantity } from "../src/brain/pipeline/QuantityExtractor";
import { classifySentence } from "../src/brain/pipeline/IntentClassifier";
import { splitSentences } from "../src/brain/pipeline/SentenceSplitter";
import { generateLiveBrief } from "../src/day/LiveBriefEngine";
import { timeToMinutes } from "../src/day/DayStateEngine";
import { DailyReflectionEngine } from "../src/reflection/DailyReflectionEngine";
import { isKept, outcomeLabel, type Commitment } from "../src/types/commitment";
import type { TodayPlan } from "../src/types/todayPlan";
import type { FixedEvent, FlexibleTask } from "../src/brain/types";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() },
}));

// Found by running the app in the simulator at 10:40 PM.

const at = (h: number, m = 0) => new Date(2026, 11, 8, h, m);

function fixed(title: string, startTime: string, endTime: string): FixedEvent {
  return { title, startTime, endTime, confidence: 0.95 };
}

function task(overrides: Partial<FlexibleTask>): FlexibleTask {
  return { title: "Task", constraints: [], confidence: 0.8, ...overrides };
}

function commitment(overrides: Partial<Commitment>): Commitment {
  return {
    id: "c1",
    title: "Gym",
    startTime: "7:00 AM",
    endTime: "8:00 AM",
    completed: false,
    locked: true,
    priority: "high",
    ...overrides,
  };
}

describe("fixed events that already passed", () => {
  it("reports a passed event instead of moving it to now", () => {
    const { plan } = scheduleDay([fixed("Gym", "7:00 AM", "8:00 AM")], [], [], [], at(22, 40));
    expect(plan.commitments.find((c) => c.title === "Gym")).toBeUndefined();
    const gym = plan.unscheduled.find((u) => u.title === "Gym");
    expect(gym?.reason).toBe("7:00 AM – 8:00 AM has already passed today");
  });

  it("keeps the remaining part of an event that is in progress", () => {
    const { plan } = scheduleDay([fixed("College", "9:00 AM", "5:00 PM")], [], [], [], at(13, 30));
    const college = plan.commitments.find((c) => c.title === "College");
    expect(college?.startTime).toBe("1:30 PM");
    expect(college?.endTime).toBe("5:00 PM");
  });

  it("does not treat an overnight event as passed", () => {
    const { plan } = scheduleDay([fixed("Sleep", "11:30 PM", "7:00 AM")], [], [], [], at(22, 40));
    expect(plan.unscheduled.find((u) => u.title === "Sleep")).toBeUndefined();
    expect(plan.commitments.find((c) => c.title === "Sleep")?.startTime).toBe("11:30 PM");
  });

  it("leaves future events where the user put them", () => {
    const { plan } = scheduleDay([fixed("Gym", "7:00 PM", "8:00 PM")], [], [], [], at(9));
    expect(plan.commitments.find((c) => c.title === "Gym")?.startTime).toBe("7:00 PM");
  });

  it("plans the walkthrough sentence honestly late in the evening", async () => {
    const out = await generatePlan({
      conversation: "gym at 7am for an hour, college 9 to 5, then 2 hours of dsa and read for 30 min before bed",
      priorities: [],
      currentTime: at(22, 40),
    });
    const titles = out.todayPlan.unscheduled.map((u) => u.title);
    expect(titles).toEqual(expect.arrayContaining(["Gym", "College"]));
    expect(out.todayPlan.commitments.find((c) => c.title === "Gym")).toBeUndefined();
    for (const u of out.todayPlan.unscheduled) {
      expect(u.reason).not.toMatch(/constraints:|anytime/);
    }
  });
});

describe("readable reasons for tasks that don't fit", () => {
  it("says how much time is missing", () => {
    const { plan } = scheduleDay([], [task({ title: "DSA", estimatedMinutes: 120 })], [], [], at(22, 40));
    expect(plan.unscheduled[0].reason).toBe("needs 2h but the longest free gap left is 1h 15m");
  });
});

describe("bare time ranges", () => {
  it('reads "college 9 to 5" as 9 AM – 5 PM', () => {
    expect(extractTimes("college 9 to 5")).toEqual({ startTime: "9:00 AM", endTime: "5:00 PM" });
  });

  it("keeps the college block in a longer sentence", async () => {
    const out = await generatePlan({
      conversation: "gym at 7am for an hour, college 9 to 5, then 2 hours of dsa",
      priorities: [],
      currentTime: at(6),
    });
    const college = out.todayPlan.commitments.find((c) => c.title === "College");
    expect(college?.startTime).toBe("9:00 AM");
    expect(college?.endTime).toBe("5:00 PM");
  });

  it.each(["study 2 to 3 hours", "do 1 to 2 sessions of dsa", "run 5 to 10 km"])(
    "does not read %s as a time range",
    (text) => {
      expect(extractTimes(text)).toEqual({});
    }
  );
});

describe("kept commitments", () => {
  it("counts only completed and mostly completed outcomes as kept", () => {
    expect(isKept({ completed: true, outcome: "completed" })).toBe(true);
    expect(isKept({ completed: true, outcome: "mostlyCompleted" })).toBe(true);
    expect(isKept({ completed: true, outcome: "notCompleted" })).toBe(false);
    expect(isKept({ completed: true, outcome: "skipped" })).toBe(false);
    expect(isKept({ completed: false })).toBe(false);
    // Plans saved before outcomes were recorded.
    expect(isKept({ completed: true })).toBe(true);
  });

  it("the day-complete brief counts real completions", () => {
    const plan = {
      commitments: [
        commitment({ id: "a", completed: true, outcome: "completed" }),
        commitment({ id: "b", title: "Read", completed: true, outcome: "mostlyCompleted" }),
        commitment({ id: "c", title: "DSA", completed: true, outcome: "skipped" }),
      ],
      timeline: [],
      summary: [],
    } as unknown as TodayPlan;
    const brief = generateLiveBrief({ phase: "day_complete" }, plan);
    expect(brief.subheadline).toBe("2 commitments kept.");
  });
});

describe("reflection without AI", () => {
  const input = {
    date: "2026-12-08",
    commitments: [
      { title: "Gym", startTime: "7:00 AM", endTime: "8:00 AM", completed: true, outcome: "completed" as const },
      { title: "DSA", startTime: "6:00 PM", endTime: "8:00 PM", completed: true, outcome: "skipped" as const },
    ],
  };

  it("builds stats and a summary from local data", () => {
    const r = DailyReflectionEngine.buildLocal(input, at(23));
    expect(r.completedCount).toBe(1);
    expect(r.totalCount).toBe(2);
    expect(r.completedTitles).toEqual(["Gym"]);
    expect(r.skippedTitles).toEqual(["DSA"]);
    expect(r.plannedMinutes).toBe(180);
    expect(r.aiSummary).toBe("you kept 1 of 2 promises today. carry dsa into tomorrow.");
  });

  it("handles an empty day", () => {
    const r = DailyReflectionEngine.buildLocal({ date: "2026-12-08", commitments: [] }, at(23));
    expect(r.totalCount).toBe(0);
    expect(r.aiSummary.length).toBeGreaterThan(0);
  });
});

describe("short duration words", () => {
  it.each([
    ["read for 30 min", 30],
    ["read for 30min", 30],
    ["read for 45 mins", 45],
    ["read for 20 minutes", 20],
    ["study for 1 hour", 60],
    ["study for 1.5 hours", 90],
    ["code for 2 hrs", 120],
    ["code for 2h", 120],
  ])("reads %s as %i minutes", (text, minutes) => {
    expect(extractQuantity(text)).toMatchObject({ value: minutes, unit: "minutes" });
  });

  it("keeps counts as counts", () => {
    expect(extractQuantity("solve 20 math problems")).toMatchObject({ value: 20, unit: "problems" });
  });

  it("does not read clock times as durations", () => {
    expect(extractQuantity("gym at 7 am")).toBeNull();
    expect(extractQuantity("meeting at 5 then lunch")).toBeNull();
  });

  it("gives the same answer when called twice", () => {
    expect(extractQuantity("read for 30 min")?.value).toBe(30);
    expect(extractQuantity("read for 30 min")?.value).toBe(30);
  });

  it("schedules 30 minutes of reading before bed, not an hour", async () => {
    const out = await generatePlan({
      conversation: "read for 30 min before bed",
      priorities: [],
      currentTime: at(6),
    });
    const reading = out.todayPlan.commitments.find((c) => c.title === "Reading");
    expect(reading?.startTime).toBe("9:00 PM");
    expect(reading?.endTime).toBe("9:30 PM");
  });
});

describe("answered commitments", () => {
  it("has no result text until the commitment is answered", () => {
    expect(outcomeLabel({ completed: false })).toBeNull();
  });

  it.each([
    ["completed", "you kept this promise."],
    ["mostlyCompleted", "you mostly kept this promise."],
    ["notCompleted", "not this time. that's okay."],
    ["skipped", "you let this one go."],
  ] as const)("describes %s", (outcome, text) => {
    expect(outcomeLabel({ completed: true, outcome })).toBe(text);
  });

  it("treats plans saved before outcomes existed as kept", () => {
    expect(outcomeLabel({ completed: true })).toBe("you kept this promise.");
  });
});

// Found by replaying whole days through the planner at set times.

describe("activities the entity list doesn't know", () => {
  it.each([
    ["45 mins of guitar", "Guitar", 45],
    ["write blog post for 90 minutes", "Write blog post", 90],
    ["i need to practice violin for 30 min in the evening", "Practice violin", 30],
  ])("keeps %s as a task", (text, title, minutes) => {
    const c = classifySentence(text, text);
    expect(c.intent).toBe("task");
    expect(c.entity).toBe(title);
    expect(c.quantity).toBe(minutes);
  });

  it.each(["2 hours", "for like 20 minutes or so", "how are you"])("still ignores %s", (text) => {
    expect(classifySentence(text, text).intent).toBe("ignore");
  });

  it("schedules them instead of dropping them", async () => {
    const out = await generatePlan({
      conversation: "office 10 to 6, 45 mins of guitar, write blog post for 90 minutes",
      priorities: [],
      currentTime: at(6, 30),
    });
    const titles = out.todayPlan.commitments.map((c) => c.title);
    expect(titles).toEqual(expect.arrayContaining(["Office", "Guitar", "Write blog post"]));
    const guitar = out.todayPlan.commitments.find((c) => c.title === "Guitar")!;
    expect(timeToMinutes(guitar.endTime) - timeToMinutes(guitar.startTime)).toBe(45);
  });
});

describe("tasks placed relative to another activity", () => {
  it("does not split off the reference activity", () => {
    expect(splitSentences("groceries after work")).toEqual(["groceries after work"]);
    expect(splitSentences("gym before my meeting")).toEqual(["gym before my meeting"]);
  });

  it("keeps the first activity when a sentence names two", () => {
    expect(splitSentences("groceries at 5 gym at 7")).toEqual(["groceries at 5", "gym at 7"]);
  });

  it("plans groceries after work, not an extra office block", async () => {
    const out = await generatePlan({
      conversation: "office 9 to 5, groceries after work",
      priorities: [],
      currentTime: at(6, 30),
    });
    const titles = out.todayPlan.commitments.map((c) => c.title);
    expect(titles.filter((t) => t === "Office")).toHaveLength(1);
    const groceries = out.todayPlan.commitments.find((c) => c.title === "Groceries");
    expect(timeToMinutes(groceries!.startTime)).toBeGreaterThanOrEqual(17 * 60);
  });
});

describe("live brief wording", () => {
  const plan = {
    commitments: [commitment({ id: "a", title: "Office", startTime: "10:00 AM", endTime: "6:00 PM", completed: false })],
    timeline: [],
    summary: [],
  } as unknown as TodayPlan;

  it("greets by time of day and uses the user's name", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(12));
    const brief = generateLiveBrief(
      { phase: "before_day", nextCommitment: { id: "a", title: "Office", startTime: "10:00 AM", endTime: "6:00 PM" } } as never,
      plan,
      "supportive",
      "anirudh"
    );
    expect(brief.headline).toBe("good afternoon, anirudh.");
    vi.useRealTimers();
  });

  it("shows long sessions in hours", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(12));
    const brief = generateLiveBrief(
      { phase: "active_commitment", currentCommitment: { id: "a", title: "Office", startTime: "10:00 AM", endTime: "6:00 PM" } } as never,
      plan
    );
    expect(brief.subheadline).toBe("6 hours remaining.");
    vi.setSystemTime(at(12, 35));
    expect(generateLiveBrief(
      { phase: "active_commitment", currentCommitment: { id: "a", title: "Office", startTime: "10:00 AM", endTime: "6:00 PM" } } as never,
      plan
    ).subheadline).toBe("5h 25m remaining.");
    vi.useRealTimers();
  });
});

describe("fixed events inside a longer block", () => {
  const span = (c: { title: string; startTime: string; endTime: string }) => [c.title, c.startTime, c.endTime];

  it("splits the office block around lunch", () => {
    const { plan } = scheduleDay(
      [fixed("Office", "10:00 AM", "6:00 PM"), fixed("Lunch", "1:00 PM", "2:00 PM")],
      [], [], [], at(6, 30)
    );
    expect(plan.commitments.map(span)).toEqual([
      ["Office", "10:00 AM", "1:00 PM"],
      ["Lunch", "1:00 PM", "2:00 PM"],
      ["Office", "2:00 PM", "6:00 PM"],
    ]);
    expect(new Set(plan.commitments.map((c) => c.id)).size).toBe(3);
    expect(plan.warnings).toEqual([]);
  });

  it("splits around several nested events", () => {
    const { plan } = scheduleDay(
      [fixed("College", "9:00 AM", "5:00 PM"), fixed("Meeting", "11:00 AM", "12:00 PM"), fixed("Lunch", "1:00 PM", "2:00 PM")],
      [], [], [], at(6, 30)
    );
    expect(plan.commitments.map(span)).toEqual([
      ["College", "9:00 AM", "11:00 AM"],
      ["Meeting", "11:00 AM", "12:00 PM"],
      ["College", "12:00 PM", "1:00 PM"],
      ["Lunch", "1:00 PM", "2:00 PM"],
      ["College", "2:00 PM", "5:00 PM"],
    ]);
  });

  it("does not leave a tiny piece at the edge", () => {
    const { plan } = scheduleDay(
      [fixed("Office", "10:00 AM", "6:00 PM"), fixed("Lunch", "10:00 AM", "11:00 AM")],
      [], [], [], at(6, 30)
    );
    expect(plan.commitments.map(span)).toEqual([
      ["Lunch", "10:00 AM", "11:00 AM"],
      ["Office", "11:00 AM", "6:00 PM"],
    ]);
  });

  it("still reports a partial overlap", () => {
    const { plan } = scheduleDay(
      [fixed("Office", "10:00 AM", "6:00 PM"), fixed("Meeting", "5:30 PM", "6:30 PM")],
      [], [], [], at(6, 30)
    );
    expect(plan.warnings.join(" ")).toMatch(/Office overlaps Meeting/);
  });
});

describe("meal times without am/pm", () => {
  const meal = async (text: string) => {
    const out = await generatePlan({ conversation: text, priorities: [], currentTime: at(6) });
    const c = out.todayPlan.commitments[0];
    return [c.title, c.startTime, c.endTime];
  };

  it.each([
    ["lunch at 10", ["Lunch", "10:00 AM", "11:00 AM"]],
    ["lunch at 1", ["Lunch", "1:00 PM", "2:00 PM"]],
    ["lunch at 12", ["Lunch", "12:00 PM", "1:00 PM"]],
    ["breakfast at 8", ["Breakfast", "8:00 AM", "8:30 AM"]],
    ["dinner at 8", ["Dinner", "8:00 PM", "9:00 PM"]],
  ])("places %s sensibly", async (text, expected) => {
    expect(await meal(text)).toEqual(expected);
  });

  it("respects am/pm when the user writes it", async () => {
    expect(await meal("lunch at 10pm")).toEqual(["Lunch", "10:00 PM", "11:00 PM"]);
    expect(await meal("breakfast at 8pm")).toEqual(["Breakfast", "8:00 PM", "8:30 PM"]);
  });

  it("keeps the minutes of the start when adding the default length", async () => {
    expect(await meal("lunch at 11:30")).toEqual(["Lunch", "11:30 AM", "12:30 PM"]);
    expect(await meal("breakfast at 7:30")).toEqual(["Breakfast", "7:30 AM", "8:00 AM"]);
  });
});
