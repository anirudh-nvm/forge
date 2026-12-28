/** Where things land in the day. */
import { describe, expect, it } from "vitest";
import { scheduleDay } from "../src/brain/Scheduler";
import type { DayEdges, FixedEvent, FlexibleTask } from "../src/brain/types";
import { howItFits, whyHere } from "../src/day/WhyHere";

const HOUR = 60;
const fixed = (title: string, startTime: string, endTime: string): FixedEvent => ({ title, startTime, endTime });
const task = (title: string, more: Partial<FlexibleTask> = {}): FlexibleTask => ({ title, constraints: [], ...more });
const after = (target: string) => ({ type: "after" as const, target });
const before = (target: string) => ({ type: "before" as const, target });
const lunch = task("Lunch", { estimatedMinutes: 60, after: 12 * HOUR, before: 17 * HOUR });
const college = fixed("College", "9:00 AM", "5:00 PM");
const lunchAtOne = fixed("Lunch", "1:00 PM", "2:00 PM");

function plan(events: FixedEvent[], tasks: FlexibleTask[], { at = 7, ...edges }: Partial<DayEdges> & { at?: number } = {}) {
  return scheduleDay(events, tasks, { now: new Date(2026, 11, 28, at), ...edges });
}
/** "Gym 6:00 PM – 7:00 PM", in the order of the day. */
const on = (...args: Parameters<typeof plan>) => plan(...args).commitments.map((c) => `${c.title} ${c.startTime} – ${c.endTime}`);
const out = (...args: Parameters<typeof plan>) => plan(...args).unscheduled.map((u) => `${u.title}: ${u.reason}`);

describe("a meal they mention", () => {
  it("goes at its usual time, and isn't a promise to answer for", () => {
    const { commitments, timeline } = plan([fixed("Maths", "10:00 AM", "11:00 AM"), fixed("Lab", "2:00 PM", "5:00 PM")], [lunch]);
    expect(commitments[1]).toMatchObject({ title: "Lunch", startTime: "1:00 PM", endTime: "2:00 PM", locked: true });
    expect(timeline.filter((t) => t.title === "Lunch")).toHaveLength(1);
  });

  it("goes as close to that as there's room, later rather than earlier", () => {
    expect(on([fixed("Gym", "1:00 PM", "2:00 PM")], [lunch])).toEqual(["Gym 1:00 PM – 2:00 PM", "Lunch 2:00 PM – 3:00 PM"]);
    expect(on([fixed("Gym", "12:30 PM", "1:00 PM"), fixed("Lab", "2:00 PM", "4:30 PM")], [lunch])[1]).toBe("Lunch 1:00 PM – 2:00 PM");
  });

  it("goes inside a day at the office", () => {
    expect(on([fixed("Office", "10:00 AM", "6:00 PM")], [lunch])).toEqual(["Office 10:00 AM – 1:00 PM", "Lunch 1:00 PM – 2:00 PM", "Office 2:00 PM – 6:00 PM"]);
  });

  it("never makes something shorter disappear", () => {
    expect(on([fixed("Meeting", "10:00 AM", "11:00 AM"), fixed("Call", "10:05 AM", "10:55 AM")], [])).toEqual(["Meeting 10:00 AM – 11:00 AM", "Call 10:05 AM – 10:55 AM"]);
  });

  it("goes after a morning at college, not in its last hour", () => {
    expect(on([fixed("College", "9:00 AM", "2:00 PM")], [lunch])).toEqual(["College 9:00 AM – 2:00 PM", "Lunch 2:00 PM – 3:00 PM"]);
  });

  it("is left out once its hours have gone", () => {
    expect(out([], [lunch], { at: 18 })).toEqual(["Lunch: 1:00 pm – 2:00 pm has already passed today"]);
  });

  it("leaves its usual hour free when it's at another time", () => {
    expect(on([fixed("Lunch", "12:00 PM", "1:00 PM")], [task("Study", { after: 13 * HOUR })])[1]).toBe("Study 1:00 PM – 2:00 PM");
  });
});

describe("where they said it goes", () => {
  it("is a rule, and Forge says so when there's no room", () => {
    const gym = task("Gym", { after: 17 * HOUR, before: 18 * HOUR });
    expect(on([], [gym])).toEqual(["Gym 5:00 PM – 6:00 PM"]);
    expect(out([fixed("Meeting", "5:00 PM", "5:30 PM")], [gym])).toEqual(["Gym: no room between 5:00 pm and 6:00 pm"]);
    expect(out([fixed("Shift", "4:00 PM", "11:45 PM")], [task("Gym", { constraints: [{ type: "evening" }] })])).toEqual(["Gym: no room in the evening"]);
  });

  it("is only a wish when they didn't insist", () => {
    const gym = task("Gym", { prefers: [{ type: "evening" }] });
    expect(on([], [gym])).toEqual(["Gym 5:00 PM – 6:00 PM"]);
    expect(on([fixed("Shift", "4:00 PM", "11:45 PM")], [gym])[0]).toMatch(/^Gym \d+:\d+ [AP]M/);
  });

  it("is soon after what they named, with a break after a long day", () => {
    expect(on([college], [task("Gym", { constraints: [after("College")] })])[1]).toBe("Gym 5:30 PM – 6:30 PM");
    expect(on([fixed("Gym", "6:00 PM", "7:00 PM")], [task("Study", { constraints: [after("Gym")] })])[1]).toBe("Study 7:00 PM – 8:00 PM");
    expect(on([], [task("Study", { constraints: [after("lunch")] })])).toEqual(["Study 2:00 PM – 3:00 PM"]);
  });

  it("knows what they mean by it", () => {
    const meeting = { ...fixed("Meeting", "3:00 PM", "4:00 PM"), label: "Team meeting" };
    expect(on([meeting], [task("Call", { constraints: [after("Meeting")] })])[1]).toBe("Call 4:00 PM – 5:00 PM");
    expect(on([fixed("Office", "10:00 AM", "4:00 PM")], [task("Gym", { constraints: [after("Work")] })])[1]).toBe("Gym 4:30 PM – 5:30 PM");
    const classes = [{ ...college, label: "Maths class", endTime: "11:00 AM" }, { ...college, label: "Physics class", startTime: "2:00 PM", endTime: "3:00 PM" }];
    expect(on(classes, [task("Gym", { constraints: [after("Class")] })])[2]).toBe("Gym 3:00 PM – 4:00 PM");
  });

  it("is after work's usual hours when work isn't on the plan, and anywhere after something unknown", () => {
    expect(on([], [task("Gym", { constraints: [after("Work")] })])).toEqual(["Gym 5:00 PM – 6:00 PM"]);
    expect(out([], [task("Gym", { constraints: [after("The thing")] })])).toEqual([]);
  });

  it("can be next to something Forge finds the time for", () => {
    expect(on([], [task("Study", { constraints: [after("Gym")] }), task("Gym", { after: 17 * HOUR })])).toEqual(["Gym 5:00 PM – 6:00 PM", "Study 6:00 PM – 7:00 PM"]);
    expect(on([], [task("Gym", { after: 17 * HOUR }), task("Call", { constraints: [before("Gym")] })]).map((line) => line.split(" ")[0])).toEqual(["Call", "Gym"]);
  });

  it("still plans both when they go round in a circle", () => {
    expect(on([], [task("Gym", { constraints: [after("Study")] }), task("Study", { constraints: [after("Gym")] })])).toHaveLength(2);
  });

  it("is on the half hour when it can be, and to the five minutes when it can't", () => {
    expect(on([fixed("Meeting", "4:00 PM", "5:10 PM")], [task("Gym", { after: 17 * HOUR })])[1]).toBe("Gym 5:30 PM – 6:30 PM");
    expect(on([fixed("Meeting", "4:00 PM", "5:10 PM"), fixed("Party", "6:10 PM", "11:59 PM")], [task("Gym", { after: 17 * HOUR })])[1]).toBe("Gym 5:10 PM – 6:10 PM");
  });
});

describe("where things go when they didn't say", () => {
  it("is in the daytime while there's room there", () => {
    const [project] = on([], [task("Project", { estimatedMinutes: 180 })]);
    expect(project).toMatch(/[AP]M – (?:\d:\d\d PM|12:00 PM)$/);
    expect(on([fixed("Sport", "7:00 PM", "8:00 PM")], [task("Coding", { estimatedMinutes: 120 }), task("Project", { estimatedMinutes: 180 })])[2]).toBe("Sport 7:00 PM – 8:00 PM");
  });

  it("isn't gym in the hour between two classes, or just before a day at the office", () => {
    const classes = [fixed("College", "10:00 AM", "11:00 AM"), fixed("College", "12:00 PM", "1:00 PM")];
    expect(on(classes, [task("Gym")], { at: 9 }).findIndex((line) => line.startsWith("Gym"))).toBe(2);
    expect(on([fixed("Office", "10:00 AM", "7:00 PM")], [task("Gym", { constraints: [before("Office")] })])[0]).toBe("Gym 7:15 AM – 8:15 AM");
  });

  it("isn't the last half hour before college", () => {
    expect(on([fixed("Gym", "7:00 AM", "8:00 AM"), college], [task("Reading", { estimatedMinutes: 30 })], { at: 6 })[2]).toMatch(/^Reading .* PM –/);
  });

  it("is as early as it can be in the part of the day they asked for", () => {
    expect(on([lunchAtOne], [task("Gym", { constraints: [{ type: "morning" }] })], { at: 8 })[0]).toBe("Gym 9:00 AM – 10:00 AM");
    expect(on([fixed("Dinner", "8:00 PM", "9:00 PM")], [task("Study", { estimatedMinutes: 180, constraints: [{ type: "afternoon" }] })])[0]).toBe("Study 2:00 PM – 5:00 PM");
  });

  it("makes room for something long by moving what could go elsewhere", () => {
    const tuition = fixed("Tuition", "5:00 PM", "6:00 PM");
    const both = [task("Assignment"), task("Revision", { estimatedMinutes: 120 })];
    expect(out([tuition], both, { at: 15, bed: 22.5 * HOUR })).toEqual([]);
  });

  it("makes room before dinner by having it a little later", () => {
    const gym = task("Gym", { prefers: [before("Dinner")] });
    const dinner = task("Dinner", { after: 17 * HOUR, before: 29 * HOUR });
    expect(on([fixed("Office", "10:00 AM", "7:00 PM")], [gym, dinner], { at: 9 })).toEqual(["Office 10:00 AM – 7:00 PM", "Gym 7:30 PM – 8:30 PM", "Dinner 8:30 PM – 9:30 PM"]);
    expect(on([college], [gym, dinner], { at: 8 })[2]).toBe("Dinner 8:00 PM – 9:00 PM");
  });

  it("isn't squeezed in before work, or late at night, when dinner can wait a little", () => {
    const breakfast = fixed("Breakfast", "8:30 AM", "9:00 AM");
    expect(on([breakfast, fixed("Office", "10:00 AM", "7:00 PM")], [task("Gym")], { at: 8 })[2]).toBe("Gym 7:30 PM – 8:30 PM");
    expect(on([fixed("Errand", "4:15 PM", "5:15 PM"), fixed("Study", "5:30 PM", "7:30 PM")], [task("Gym")], { at: 16 })[2]).toBe("Gym 8:00 PM – 9:00 PM");
  });

  it("isn't late at night when the morning is free", () => {
    expect(on([fixed("Shift", "2:00 PM", "10:00 PM")], [task("Groceries")], { at: 8 })[0]).toMatch(/^Groceries .* (?:AM|12:\d\d PM|1:00 PM)$/);
  });

  it("is soon, on a day with nothing else in it", () => {
    expect(on([], [task("Guitar", { estimatedMinutes: 120 }), task("French"), task("Walk", { estimatedMinutes: 30 })], { at: 8 })).toEqual([
      "Guitar 9:00 AM – 11:00 AM", "French 11:00 AM – 12:00 PM", "Walk 12:00 PM – 12:30 PM",
    ]);
  });

  it("is before the thing they're getting ready for, not after it", () => {
    expect(on([fixed("Interview", "4:00 PM", "5:00 PM")], [task("Prep", { estimatedMinutes: 180 }), task("Aptitude")], { at: 8 })).toEqual([
      "Prep 9:00 AM – 12:00 PM", "Aptitude 12:00 PM – 1:00 PM", "Interview 4:00 PM – 5:00 PM",
    ]);
  });

  it("can be early for a workout, but not for a call", () => {
    expect(on([], [task("Gym")], { at: 6 })).toEqual(["Gym 6:15 AM – 7:15 AM"]);
    expect(on([], [task("Call")], { at: 6 })).toEqual(["Call 9:00 AM – 10:00 AM"]);
    expect(on([college], [task("Gym")], { at: 6 })[1]).toBe("Gym 5:30 PM – 6:30 PM");
  });

  it("isn't gym straight after a meal", () => {
    expect(on([lunchAtOne, fixed("Dentist", "10:00 AM", "1:00 PM")], [task("Gym")], { at: 9 })[2]).toBe("Gym 3:00 PM – 4:00 PM");
  });

  it("doesn't give up what they protect to make that room", () => {
    const evening = { at: 17, free: [{ start: 18 * HOUR, end: 20 * HOUR }] };
    expect(on([], [task("Gaming", { estimatedMinutes: 120 }), task("Gym", { priority: true })], evening)).toEqual(["Gym 6:00 PM – 7:00 PM"]);
  });
});

describe("the day itself", () => {
  const everywhere = [task("Study", { estimatedMinutes: 90 }), task("Gym"), task("Call"), task("Walk"), task("Coding")];
  const hours = (edges: Parameters<typeof plan>[2]) => plan([], everywhere, edges).commitments.map((c) => [c.startTime, c.endTime]).flat();

  it("starts when they wake and ends when they sleep", () => {
    const [first] = on([], [task("Meditation", { constraints: [{ type: "first_thing" }] })], { wake: 9 * HOUR, bed: 23 * HOUR });
    expect(first).toBe("Meditation 9:00 AM – 10:00 AM");
    expect(on([college], [task("Study", { estimatedMinutes: 120 })], { bed: 22 * HOUR })).toEqual(["College 9:00 AM – 5:00 PM", "Study 5:30 PM – 7:30 PM"]);
    expect(out([college, fixed("Gym", "6:00 PM", "7:00 PM")], [task("Study", { estimatedMinutes: 120 })], { at: 9, bed: 21 * HOUR })).toEqual(["Study: needs 2h but the longest free gap left is 1h"]);
  });

  it("goes past midnight only when they will", () => {
    const study = task("Study", { estimatedMinutes: 180, after: 21 * HOUR + 30 });
    expect(on([], [study])).toEqual([]);
    expect(on([], [study], { bed: 25 * HOUR })).toEqual(["Study 9:30 PM – 12:30 AM"]);
  });

  it("keeps to the time they have, and out of the time they don't", () => {
    expect(on([], [task("Gym"), task("Study")], { free: [{ start: 18 * HOUR, end: 20 * HOUR }] })).toEqual(["Gym 6:00 PM – 7:00 PM", "Study 7:00 PM – 8:00 PM"]);
    const busy = { start: 12 * HOUR, end: 19 * HOUR };
    for (const time of plan([], everywhere, { busy: [busy] }).commitments) expect(time.startTime).not.toMatch(/^(?:12|[1-6]):\d\d PM/);
    expect(hours({ busy: [busy] })).toHaveLength(10);
  });
});

describe("the last thing before bed", () => {
  const reading = task("Reading", { estimatedMinutes: 30, constraints: [before("Bedtime")] });

  it("comes after dinner, and after everything else that evening", () => {
    expect(on([], [reading])).toEqual(["Reading 9:00 PM – 9:30 PM"]);
    expect(on([college, fixed("Gym", "6:30 PM", "7:30 PM")], [reading, task("Study", { estimatedMinutes: 120 })], { at: 8 }).slice(2)).toEqual(["Study 9:00 PM – 11:00 PM", "Reading 11:00 PM – 11:30 PM"]);
  });

  it("has its time kept for it", () => {
    const [, study, last] = on([fixed("Shift", "9:00 AM", "9:00 PM")], [task("Study", { estimatedMinutes: 90 }), reading], { bed: 23.5 * HOUR });
    expect([study, last]).toEqual(["Study 9:30 PM – 11:00 PM", "Reading 11:00 PM – 11:30 PM"]);
    expect(out([fixed("Shift", "9:00 AM", "9:00 PM")], [task("Study", { estimatedMinutes: 120 }), reading], { at: 9, bed: 23 * HOUR })).toEqual(["Study: needs 2h but the longest free gap left is 1h 10m"]);
  });

  it("goes before a late night out when there's no time after", () => {
    expect(on([fixed("Movie", "10:00 PM", "1:00 AM")], [reading])).toEqual(["Reading 9:30 PM – 10:00 PM", "Movie 10:00 PM – 1:00 AM"]);
  });

  it("never ends up in the morning", () => {
    expect(out([fixed("Shift", "4:00 PM", "11:45 PM")], [reading])).toEqual(["Reading: no room before bed"]);
  });

  it("isn't how a piece of work is treated", () => {
    const finish = task("Assignment", { constraints: [before("Bedtime")] });
    expect(on([], [finish, reading])).toEqual(["Assignment 9:00 PM – 10:00 PM", "Reading 10:00 PM – 10:30 PM"]);
  });
});

describe("when not everything fits", () => {
  const evening = { at: 17, free: [{ start: 18 * HOUR, end: 19 * HOUR }] };

  it("keeps what they asked Forge to protect", () => {
    expect(on([], [task("Gaming"), task("Gym", { priority: true })], evening)).toEqual(["Gym 6:00 PM – 7:00 PM"]);
  });

  it("gives what can only go in one place its place first", () => {
    expect(on([], [task("Gaming"), task("Gym", { before: 19 * HOUR })], { at: 17, free: [{ start: 18 * HOUR, end: 20 * HOUR }] })).toEqual(["Gym 6:00 PM – 7:00 PM", "Gaming 7:00 PM – 8:00 PM"]);
  });

  it("uses their own words for what's left out", () => {
    expect(out([], [task("Call", { label: "Call mom", estimatedMinutes: 90 })], evening)).toEqual(["Call mom: needs 1h 30m but the longest free gap left is 1h"]);
    expect(out([], [task("Study", { label: "Physics" })], { at: 23 })).toEqual(["Physics: needs 1h but the longest free gap left is 45 min"]);
    expect(out([], [task("Gym")], { at: 23, bed: 23 * HOUR })).toEqual(["Gym: no time left today"]);
  });
});

describe("the reason under it", () => {
  it("never points at a meal that isn't on their screen", () => {
    const day = plan([fixed("College", "9:00 AM", "12:00 PM")], [task("Gym", { after: 14 * HOUR })]);
    expect(whyHere(day.commitments[1])).toBeNull();
    expect(howItFits(day)).toBeNull();
  });

  it("isn't said when it's only that something comes before it", () => {
    const day = plan([fixed("Meeting", "4:00 PM", "5:00 PM")], [task("Gym", { after: 17 * HOUR })]);
    expect(day.commitments[1].startTime).toBe("5:00 PM");
    expect(whyHere(day.commitments[1])).toBeNull();
    expect(howItFits(day)).toBeNull();
  });
});
