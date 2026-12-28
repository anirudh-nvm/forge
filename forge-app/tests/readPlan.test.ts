/** From what they said to the things to plan: whose time is whose, what's for another day, and what's only talk. */
import { describe, expect, it } from "vitest";
import { readPlan } from "../src/brain/ReadPlan";
import { formatTime } from "../src/utils/timeUtils";

/** Monday 28 December 2026. */
const at = (hour: number, minute = 0) => new Date(2026, 11, 28, hour, minute);
const clock = (minutes: number) => formatTime(minutes / 60);

/** "gym 6:00 PM – 7:00 PM", "dsa 120 min after 5:00 PM" */
function read(said: string, now = at(8), options: { agreed?: boolean; afterSleep?: boolean } = {}) {
  const { fixed, tasks, left } = readPlan(said, { now, ...options });
  return [
    ...fixed.map((f) => `${(f.label ?? f.title).toLowerCase()} ${f.startTime ? `${f.startTime} – ${f.endTime}` : "whenever it fits"}`),
    ...tasks.map((t) =>
      [
        (t.label ?? t.title).toLowerCase(),
        `${t.estimatedMinutes} min`,
        t.after !== undefined && `after ${clock(t.after)}`,
        t.before !== undefined && `before ${clock(t.before)}`,
        ...t.constraints.map((c) => [c.type, c.target?.toLowerCase()].filter(Boolean).join(" ")),
        ...(t.prefers ?? []).map((c) => `maybe ${[c.type, c.target?.toLowerCase()].filter(Boolean).join(" ")}`),
      ].filter(Boolean).join(", ")
    ),
    ...left.map((l) => `${l.title.toLowerCase()}: ${l.reason}`),
  ];
}

describe("how long something quick takes", () => {
  it.each([
    ["take medicine at 9", ["take medicine 9:00 AM – 9:30 AM"]],
    ["take medicine after lunch", ["take medicine, 30 min, after lunch"]],
    ["buy milk, eggs, bread, gym at 6", ["gym 6:00 PM – 7:00 PM", "buy milk, eggs, bread, 30 min"]],
  ])("%s", (said, expected) => expect(read(said)).toEqual(expected));
});

describe("other days", () => {
  it.each([
    ["dentist tomorrow, gym at 6", ["gym 6:00 PM – 7:00 PM", "dentist: you said tomorrow"]],
    ["tomorrow college 9 to 5, gym and dsa", ["college: you said tomorrow", "gym: you said tomorrow", "dsa practice: you said tomorrow"]],
    ["haircut on friday, gym", ["gym, 60 min", "haircut: you said friday"]],
    ["call the bank next week", ["call the bank: you said next week"]],
    ["college 9 to 5. gym tomorrow afternoon.", ["college 9:00 AM – 5:00 PM", "gym: you said tomorrow"]],
    ["dentist the day after tomorrow", ["dentist: you said the day after tomorrow"]],
    ["finish cat tomorrow morning", ["cat prep: you said tomorrow"]],
    ["gym at 5pm. college from 9:30 to 4:45.", ["gym 5:00 PM – 6:00 PM", "college 9:30 AM – 4:45 PM"]],
    ["gym and dsa tomorrow", ["gym: you said tomorrow", "dsa practice: you said tomorrow"]],
    ["gym at 6 and dsa tomorrow", ["gym 6:00 PM – 7:00 PM", "dsa practice: you said tomorrow"]],
    ["gym today, dsa tomorrow", ["gym, 60 min", "dsa practice: you said tomorrow"]],
    ["tomorrow: college, gym", ["college: you said tomorrow", "gym: you said tomorrow"]],
    ["exam on friday so 3 hours of study", ["study, 180 min", "exam: you said friday"]],
    ["3 hours of study because exam on friday", ["study, 180 min"]],
    ["gym at 6 because college ends at 5", ["gym 6:00 PM – 7:00 PM", "college 9:00 AM – 5:00 PM"]],
    ["no gym tomorrow, dsa", ["dsa practice, 60 min"]],
  ])("%s", (said, items) => expect(read(said)).toEqual(items));

  it("aren't what today's work is for", () => {
    expect(read("finish assignment due tomorrow")).toEqual(["assignment, 60 min"]);
    expect(read("prep for tomorrow's interview")).toEqual(["prep for tomorrow's interview, 60 min"]);
    expect(read("submit the report by friday")).toEqual(["submit the report, 60 min"]);
  });

  it("know what day it is", () => {
    expect(read("gym on monday at 6")).toEqual(["gym 6:00 PM – 7:00 PM"]);
    // Planned at 2:30 AM for after they sleep: that is the day they call tomorrow.
    expect(read("college 9 to 5 tomorrow", at(8), { afterSleep: true })).toEqual(["college 9:00 AM – 5:00 PM"]);
  });
});

describe("words that go with what's around them", () => {
  it.each([
    ["college 9 to 4. after college, gym and dsa", ["college 9:00 AM – 4:00 PM", "gym, 60 min, after college", "dsa practice, 60 min, after college"]],
    ["after college gym and dsa", ["gym, 60 min, after college", "dsa practice, 60 min, after college"]],
    ["gym and dsa after college", ["gym, 60 min, after college", "dsa practice, 60 min, after college"]],
    ["gym and dsa in the evening", ["gym, 60 min, evening", "dsa practice, 60 min, evening"]],
    ["run, stretch and journal before work", ["run, 60 min, before work", "stretch, 15 min, before work", "journal, 15 min, before work"]],
    ["after college gym, dsa and read", ["gym, 60 min, after college", "dsa practice, 60 min, after college", "reading, 60 min, after college"]],
    ["college 9 to 4, gym, dsa and read after college", ["college 9:00 AM – 4:00 PM", "gym, 60 min, after college", "dsa practice, 60 min, after college", "reading, 60 min, after college"]],
    ["finish assignment and call mom before 6", ["assignment, 60 min, before 6:00 PM", "call mom, 60 min, before 6:00 PM"]],
    ["gym and dsa at 8", ["dsa practice 8:00 PM – 9:00 PM", "gym, 60 min"]],
    ["gym, dsa after college", ["gym, 60 min", "dsa practice, 60 min, after college"]],
    ["lunch and gym after 5", ["lunch, 60 min, after 10:00 AM, before 6:00 PM", "gym, 60 min, after 5:00 PM"]],
    ["gym but not before 5, dsa", ["gym, 60 min, after 5:00 PM", "dsa practice, 60 min"]],
    ["gym, dsa and read, all after 6", ["gym, 60 min, after 6:00 PM", "dsa practice, 60 min, after 6:00 PM", "reading, 60 min, after 6:00 PM"]],
    ["i have gym today. it's at 6", ["gym 6:00 PM – 7:00 PM"]],
    ["back by 4, gym and dsa", ["gym, 60 min, after 4:00 PM", "dsa practice, 60 min, after 4:00 PM"]],
    ["morning\ngym\nevening\ndsa\nread", ["gym, 60 min, morning", "dsa practice, 60 min, evening", "reading, 60 min, evening"]],
    ["in the evening, gym at 6 and dsa", ["gym 6:00 PM – 7:00 PM", "dsa practice, 60 min, evening"]],
    ["morning run, dsa", ["run, 60 min, morning", "dsa practice, 60 min"]],
    ["at 6, gym, dsa", ["gym 6:00 PM – 7:00 PM", "dsa practice, 60 min"]],
    ["gym, at 6pm, dsa, for 2 hours", ["gym 6:00 PM – 7:00 PM", "dsa practice, 120 min"]],
    ["gym at 6, then dsa", ["gym 6:00 PM – 7:00 PM", "dsa practice, 60 min, maybe after gym"]],
    ["gym at 6, dsa after that", ["gym 6:00 PM – 7:00 PM", "dsa practice, 60 min, after gym"]],
  ])("%s", (said, items) => expect(read(said)).toEqual(items));
});

describe("pointing back at what they just said", () => {
  it.each([
    ["exam at 2. revise till then. chill after", ["exam 2:00 PM – 3:00 PM", "revision, 60 min, before exam"]],
    ["interview at 11, prepare for it before that", ["interview 11:00 AM – 12:00 PM", "prepare for interview, 60 min, before interview"]],
    ["mock test at 10, then analyse it", ["mock test 10:00 AM – 11:00 AM", "analyse mock test, 60 min, maybe after mock test"]],
    ["submit the report by 5pm, still need 3 hours on it", ["submit the report, 180 min, before 5:00 PM"]],
    ["dsa, it'll take 2 hours", ["dsa practice, 120 min"]],
    ["prepare for the interview", ["prepare for the interview, 60 min"]],
    ["make it a good day, gym at 6", ["gym 6:00 PM – 7:00 PM"]],
    ["finish assignment and submit it", ["assignment, 60 min"]],
    ["write the report and submit it by 5", ["write the report, 60 min, before 5:00 PM"]],
    ["dsa, finish it by 5. gym", ["dsa practice, 60 min, before 5:00 PM", "gym, 60 min"]],
    ["i have gym today. do it at 6", ["gym 6:00 PM – 7:00 PM"]],
    ["write the report, then review it", ["write the report, 60 min", "review the report, 60 min, maybe after write the report"]],
    ["submit the report, still need 3 hours on it", ["submit the report, 180 min"]],
  ])("%s", (said, items) => expect(read(said)).toEqual(items));
});

describe("as much as they said", () => {
  it.each([
    ["revise all day", ["revision, 360 min"]],
    ["study all morning", ["study, 180 min, morning"]],
    ["read all evening", ["reading, 180 min, evening"]],
    ["half day at office", ["office 9:00 AM – 1:00 PM"]],
    ["college all day, gym", ["college 9:00 AM – 5:00 PM", "gym, 60 min"]],
    ["read a bit before dinner", ["reading, 30 min, before dinner"]],
    ["2 assignments, gym", ["2 assignments, 120 min", "gym, 60 min"]],
    ["i'm free all day, gym", ["gym, 60 min"]],
  ])("%s", (said, items) => expect(read(said)).toEqual(items));

  it("is in sessions when it's a whole day of it", () => {
    expect(readPlan("revise all day", { now: at(8) }).tasks[0].sessionCount).toBe(3);
  });
});

describe("getting around", () => {
  it.each([
    ["leave home at 3", ["leave home 3:00 PM – 3:30 PM"]],
    ["leave for the airport at 3, pack", ["leave for the airport 3:00 PM – 3:30 PM", "pack, 30 min, maybe before leave for the airport"]],
    ["leave home by 9, college 10 to 4", ["leave home 9:00 AM – 9:30 AM", "college 10:00 AM – 4:00 PM"]],
    ["office 9 to 6, traffic so home by 7:30, dsa", ["office 9:00 AM – 6:00 PM", "dsa practice, 60 min"]],
  ])("%s", (said, items) => expect(read(said)).toEqual(items));
});

describe("college and work", () => {
  it.each([
    ["college", ["college 9:00 AM – 5:00 PM"]],
    ["college till 2", ["college 9:00 AM – 2:00 PM"]],
    ["college at 10", ["college 10:00 AM – 6:00 PM"]],
    ["leave for college at 9, back by 4", ["college 9:00 AM – 4:00 PM"]],
    ["reach office by 10, leave at 7", ["office 10:00 AM – 7:00 PM"]],
    ["i have college today. college ends at 4", ["college 9:00 AM – 4:00 PM"]],
    ["office for 6 hours", ["office 9:00 AM – 3:00 PM"]],
    ["class", ["class, 60 min"]],
  ])("%s", (said, items) => expect(read(said)).toEqual(items));

  it("are over once they're back", () => {
    expect(read("got back from college at 2. gym at 6", at(15))).toEqual(["gym 6:00 PM – 7:00 PM"]);
    expect(read("back from college at 4. gym at 6")).toEqual(["college 9:00 AM – 4:00 PM", "gym 6:00 PM – 7:00 PM"]);
  });
});

describe("the same thing said twice", () => {
  it.each([
    ["gym at 6pm, gym after 12pm", ["gym 6:00 PM – 7:00 PM"]],
    ["2 hours of dsa, dsa before 5pm", ["dsa practice, 120 min, before 5:00 PM"]],
    ["no dsa after 9, 2 hours of dsa", ["dsa practice, 120 min, before 9:00 PM"]],
    ["meeting at 10, meeting at 3pm", ["meeting 10:00 AM – 11:00 AM", "meeting 3:00 PM – 4:00 PM"]],
    ["dsa 1 hour, gym, dsa 2 hours", ["dsa practice, 60 min", "gym, 60 min", "dsa practice, 120 min"]],
    ["study physics, study maths", ["study physics, 60 min", "study maths, 60 min"]],
    ["dsa, gym, dsa again", ["dsa practice, 60 min", "gym, 60 min", "dsa practice, 60 min"]],
  ])("%s", (said, items) => expect(read(said)).toEqual(items));
});

describe("ending something", () => {
  it.each([
    ["gym at 6, study till 10", 8, ["gym 6:00 PM – 7:00 PM", "study 7:00 PM – 10:00 PM"]],
    ["study till 10", 8, ["study 8:00 AM – 10:00 AM"]],
    ["study till 10pm", 8, ["study, 60 min, before 10:00 PM"]],
    ["meeting till 4", 15, ["meeting 3:00 PM – 4:00 PM"]],
  ] as const)("%s", (said, hour, items) => expect(read(said, at(hour))).toEqual(items));
});

describe("once they've left", () => {
  const away = (said: string) => readPlan(said, { now: at(8) }).busy.map(({ start, end }) => [start / 60, end / 60]);

  it("nothing else goes in until they're there", () => {
    expect(away("leave home at 6pm, interview at 8pm")).toEqual([[18.5, 20]]);
    expect(away("flight at 9pm, leave for the airport at 6pm, pack")).toEqual([[22, 26], [18.5, 21]]);
    expect(away("flight at 7am, meeting at 10")).toEqual([[8, 10]]);
    expect(away("flight at 9am, meeting at 1, gym")).toEqual([[10, 13]]);
  });

  it("the day isn't over when nothing comes after it", () => {
    expect(away("leave home at 3")).toEqual([]);
    expect(away("leave home at 9am, dinner with friends at 9pm")).toEqual([]);
  });
});

describe("what has a usual time of day", () => {
  it.each([
    ["cook", "cooking, 60 min, maybe evening, maybe before dinner"],
    ["movie", "movie, 60 min, maybe after dinner"],
    ["movie at 4", "movie 4:00 PM – 5:00 PM"],
    ["movie in the afternoon", "movie, 60 min, afternoon"],
    ["family time", "family time, 60 min, maybe evening"],
  ])("%s", (said, item) => expect(read(said)).toEqual([item]));
});

describe("getting there and back", () => {
  it.each([
    ["work 9-5, commute 1 hour each way, gym", ["commute 8:00 AM – 9:00 AM", "work 9:00 AM – 5:00 PM", "commute 5:00 PM – 6:00 PM", "gym, 60 min"]],
    ["1 hour commute, college 10 to 4", ["commute 9:00 AM – 10:00 AM", "college 10:00 AM – 4:00 PM", "commute 4:00 PM – 5:00 PM"]],
    ["commute 30 min", ["commute, 30 min"]],
  ])("%s", (said, items) => expect(read(said, at(7)).sort()).toEqual([...items].sort()));
});

describe("a deadline", () => {
  it.each([
    ["assignment due at midnight", ["assignment, 60 min, before 12:00 AM"]],
    ["rent due by 5", ["rent, 60 min, before 5:00 PM"]],
    ["report due 6pm, gym", ["report, 60 min, before 6:00 PM", "gym, 60 min"]],
  ])("%s", (said, items) => expect(read(said)).toEqual(items));
});

describe("a time said along the way", () => {
  it.each([
    ["work from 9 to 6, gym after work, meet riya at 8", ["work 9:00 AM – 6:00 PM", "meet riya 8:00 PM – 9:00 PM", "gym, 60 min, after work"]],
    ["finish the presentation before the 3pm meeting", ["meeting 3:00 PM – 4:00 PM", "presentation, 60 min, before meeting"]],
    ["after my 10am class, gym", ["class 10:00 AM – 11:00 AM", "gym, 60 min, after class"]],
    ["after 5 gym", ["gym, 60 min, after 5:00 PM"]],
    ["work 9 to 6 with lunch at 1", ["work 9:00 AM – 6:00 PM", "lunch 1:00 PM – 2:00 PM"]],
    ["gym with friends at 6", ["gym with friends 6:00 PM – 7:00 PM"]],
    ["dinner by 8, gym", ["dinner, 60 min, after 5:00 PM, before 8:00 PM", "gym, 60 min"]],
  ])("%s", (said, items) => expect(read(said, at(6))).toEqual(items));
});

describe("more than one time", () => {
  it.each([
    ["classes at 9, 11 and 2", ["classes 9:00 AM – 10:00 AM", "classes 11:00 AM – 12:00 PM", "classes 2:00 PM – 3:00 PM"]],
    ["3 meetings: 10, 12 and 4", ["meeting 10:00 AM – 11:00 AM", "meeting 12:00 PM – 1:00 PM", "meeting 4:00 PM – 5:00 PM"]],
    ["take medicine at 9am and 9pm, gym", ["take medicine 9:00 AM – 9:30 AM", "take medicine 9:00 PM – 9:30 PM", "gym, 60 min"]],
    ["meeting at 10 and 2 hours of dsa", ["meeting 10:00 AM – 11:00 AM", "dsa practice, 120 min"]],
    ["free between 10 and 2, gym", ["gym, 60 min"]],
    ["gym at 6 and dinner at 8", ["gym 6:00 PM – 7:00 PM", "dinner 8:00 PM – 9:00 PM"]],
  ])("%s", (said, items) => expect(read(said)).toEqual(items));
});

describe("in hinglish", () => {
  it.each([
    ["kal exam hai, aaj 4 ghante padhna hai aur shaam ko gym", ["padhna, 240 min", "gym, 60 min, evening", "exam: you said kal"]],
    ["9 se 4 college, uske baad gym aur dsa", ["college 9:00 AM – 4:00 PM", "gym, 60 min, after college", "dsa practice, 60 min, after college"]],
    ["subah gym phir 2 ghante dsa", ["gym, 60 min, morning", "dsa practice, 120 min, maybe after gym"]],
  ])("%s", (said, items) => expect(read(said)).toEqual(items));
});

describe("a meal in the list", () => {
  it.each([
    ["gym, dinner", ["gym, 60 min, maybe before dinner", "dinner, 60 min, after 5:00 PM, before 5:00 AM"]],
    ["dsa, lunch at 1, gym", ["lunch 1:00 PM – 2:00 PM", "dsa practice, 60 min, maybe before lunch", "gym, 60 min"]],
    ["gym after 5, dinner", ["gym, 60 min, after 5:00 PM", "dinner, 60 min, after 5:00 PM, before 5:00 AM"]],
  ])("comes after what they said before it: %s", (said, items) => expect(read(said)).toEqual(items));
});

describe("a list they agreed to with the mentor", () => {
  it("keeps every line, whether Forge knows the thing or not", () => {
    expect(read("college 9am to 5pm, haircut, unwind, gym at 6pm", at(8), { agreed: true })).toEqual([
      "college 9:00 AM – 5:00 PM", "gym 6:00 PM – 7:00 PM", "haircut, 60 min", "unwind, 60 min",
    ]);
  });
});

describe("changing their mind", () => {
  it.each([
    ["gym at 6. actually skip gym", []],
    ["no gym. actually gym at 6", ["gym 6:00 PM – 7:00 PM"]],
    ["gym at 6, i skipped gym yesterday", ["gym 6:00 PM – 7:00 PM"]],
    ["no gym in the morning, gym at 6", ["gym 6:00 PM – 7:00 PM"]],
    ["no meetings before 10, gym at 6", ["gym 6:00 PM – 7:00 PM"]],
    ["no haircut at 5, gym", ["gym, 60 min"]],
    ["no rush, gym at 6", ["gym 6:00 PM – 7:00 PM"]],
  ])("%s", (said, items) => expect(read(said)).toEqual(items));
});

describe("sessions", () => {
  it.each([
    ["study 3 hours in 2 sessions", { count: 2, minutes: 180 }],
    ["dsa split into three blocks", { count: 3, minutes: 60 }],
    ["2 sessions of dsa 90 minutes each", { count: 2, minutes: 180 }],
    ["study for 2 hours", { count: undefined, minutes: 120 }],
    ["study in 1 session", { count: undefined, minutes: 60 }],
  ])("%s", (said, { count, minutes }) => {
    const [task] = readPlan(said, { now: at(8) }).tasks;
    expect([task.sessionCount, task.estimatedMinutes]).toEqual([count, minutes]);
  });
});
