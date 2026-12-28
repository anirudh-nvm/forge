import { describe, expect, it } from "vitest";
import { changesFromText, readLine } from "../src/day/ChangesFromText";
import { mergeChanges, placeChanges } from "../src/day/PlaceChanges";
import { day } from "./helpers/day";

const NOW = 15 * 60 + 10;
const EVENING = () => day(["Gym", "6:00 PM", "7:00 PM"], ["DSA Practice", "7:00 PM", "9:00 PM", { id: "dsa", label: "dsa" }], ["Call mom", "9:00 PM", "9:30 PM"]);
const read = (text: string) => changesFromText(text, EVENING(), NOW);

describe("simple changes, read on the phone", () => {
  it.each([
    ["add groceries for 30 minutes", [{ type: "add", title: "groceries", minutes: 30 }]],
    ["add dinner with priya at 8pm", [{ type: "add", title: "dinner with priya", start: 1200 }]],
    ["Add dinner with priya and sam at 8", [{ type: "add", title: "dinner with priya and sam", start: 1200 }]],
    ["add a 15 min walk at 5", [{ type: "add", title: "walk", start: 1020, minutes: 15 }]],
    ["add reading from 4 to 5:30", [{ type: "add", title: "reading", start: 960, minutes: 90 }]],
    ["add reading for an hour and a half", [{ type: "add", title: "reading", minutes: 90 }]],
    ["add reading this evening", [{ type: "add", title: "reading", part: "evening" }]],
    ["i need to buy milk at 5", [{ type: "add", title: "buy milk", start: 1020 }]],
    ["add groceries and laundry", [{ type: "add", title: "groceries" }, { type: "add", title: "laundry" }]],
    ["move gym to 5pm", [{ type: "move", id: "gym", start: 1020 }]],
    ["can you move gym to 5?", [{ type: "move", id: "gym", start: 1020 }]],
    ["gym at 5", [{ type: "move", id: "gym", start: 1020 }]],
    ["move gym to 5 and dsa to 7:30", [{ type: "move", id: "gym", start: 1020 }, { type: "move", id: "dsa", start: 1170 }]],
    ["push gym by 30 minutes", [{ type: "move", id: "gym", shift: 30 }]],
    ["do gym an hour earlier", [{ type: "move", id: "gym", shift: -60 }]],
    ["move gym", [{ type: "move", id: "gym" }]],
    ["make dsa 1 hour", [{ type: "resize", id: "dsa", minutes: 60 }]],
    ["make dsa 30 minutes shorter", [{ type: "resize", id: "dsa", minutes: 90 }]],
    ["extend call mom by 15 mins", [{ type: "resize", id: "call-mom", minutes: 45 }]],
    ["skip gym and add reading for 20 minutes", [{ type: "drop", id: "gym" }, { type: "add", title: "reading", minutes: 20 }]],
    ["skip gym and dsa", [{ type: "drop", id: "gym" }, { type: "drop", id: "dsa" }]],
    ["move gym to tomorrow", [{ type: "drop", id: "gym", tomorrow: true }]],
    ["can't do the gym today", [{ type: "drop", id: "gym" }]],
    ["cancel everything", [{ type: "drop", id: "gym" }, { type: "drop", id: "dsa" }, { type: "drop", id: "call-mom" }]],
    ["actually keep the gym", [{ type: "keep", id: "gym" }]],
    ["meeting at 5", [{ type: "add", title: "meeting", start: 1020 }]],
    ["i have a dentist appointment at 5:30", [{ type: "add", title: "dentist appointment", start: 1050 }]],
    ["there's a meeting from 4 to 5", [{ type: "add", title: "meeting", start: 960, minutes: 60 }]],
    ["dinner with priya at 8 and a movie at 10", [{ type: "add", title: "dinner with priya", start: 1200 }, { type: "add", title: "movie", start: 1320 }]],
    ["move gym to 5 and skip dsa, also dinner with priya at 8", [{ type: "move", id: "gym", start: 1020 }, { type: "drop", id: "dsa" }, { type: "add", title: "dinner with priya", start: 1200 }]],
  ])("%s", (text, expected) => expect(read(text)).toEqual(expected));

  it.each(["i'm exhausted", "should i skip gym?", "don't skip gym", "what's next", "add tea tomorrow", "i have to think about it", "i'm free at 5", "a movie sounds nice", "maybe a movie at 9",
    "i had a meeting at 4", "the meeting ends at 5", "meeting till 5", "home by 7", "the meeting moved to 5", "interview at 5 if i'm lucky", "how was gym", "skip the drama", "", "ok"])(
    "changes nothing for %j", (text) => expect(read(text)).toEqual([])
  );

  it("picks the one that is still ahead", () => {
    const plan = day(["DSA", "10:00 AM", "11:00 AM", { completed: true, outcome: "completed" }], ["DSA", "8:00 PM", "9:00 PM", { id: "dsa-2" }]);
    expect(changesFromText("skip dsa", plan, NOW)).toEqual([{ type: "drop", id: "dsa-2" }]);
  });

  it("puts right what the old page got wrong", () => {
    const after = (text: string) => placeChanges(EVENING(), mergeChanges([], read(text)), NOW).rows[0];
    expect(after("add groceries for 30 minutes").time).toBe("3:10 PM – 3:40 PM");
    expect(placeChanges(EVENING(), read("add dinner with priya at 8pm"), NOW).rows.find((r) => r.kind === "added")?.time).toBe("8:00 PM – 9:00 PM");
    expect(after("move gym to 5pm").time).toBe("5:00 PM – 6:00 PM");
    expect(after("make dsa 1 hour").time).toBe("7:00 PM – 8:00 PM");
  });
});

describe("ends, lengths and everything at once", () => {
  const MORNING = 7 * 60;
  const WEEKDAY = () => {
    const plan = day(["Run", "7:30 AM", "8:00 AM"], ["College", "9:00 AM", "5:00 PM", { locked: true }], ["Gym", "5:30 PM", "6:30 PM"], ["Reading", "8:30 PM", "9:00 PM"]);
    plan.timeline.push(
      { id: "meal-dinner", kind: "meal", title: "Dinner", startTime: "7:00 PM", endTime: "8:00 PM", locked: true },
      { id: "anchor-bedtime", kind: "anchor", title: "bedtime", startTime: "11:00 PM", endTime: "11:00 PM", locked: true, anchorType: "bedtime" }
    );
    return plan;
  };
  const say = (text: string, now = MORNING) => readLine(text, WEEKDAY(), now);

  it.each([
    ["college till 2", [{ type: "resize", id: "college", minutes: 300 }]],
    ["college until 2:30 today", [{ type: "resize", id: "college", minutes: 330 }]],
    ["college ends at 4", [{ type: "resize", id: "college", minutes: 420 }]],
    ["college gets over at 3", [{ type: "resize", id: "college", minutes: 360 }]],
    ["i'm leaving college at 4", [{ type: "resize", id: "college", minutes: 420 }]],
    ["extend gym to 7", [{ type: "resize", id: "gym", minutes: 90 }]],
    ["gym till 7:15", [{ type: "resize", id: "gym", minutes: 105 }]],
    ["push gym till 8", [{ type: "move", id: "gym", start: 20 * 60 }]],
    ["leave college an hour early", [{ type: "resize", id: "college", minutes: 420 }]],
    ["college ends 30 minutes later today", [{ type: "resize", id: "college", minutes: 510 }]],
    ["finish reading by 8", [{ type: "move", id: "reading", start: 19 * 60 + 30 }]],
    ["leave gym at 5:30", [{ type: "keep", id: "gym" }]],
  ])("knows an end from a start: %s", (text, expected) => expect(say(text)).toEqual({ changes: expected, ask: "" }));

  it.each([
    ["gym at 7", 19 * 60],
    ["move gym to 7:30", 19 * 60 + 30],
    ["move gym to 7am", 7 * 60],
    ["move run to 8", 8 * 60],
    ["move reading to 10", 22 * 60],
  ])("takes the half of the day it is already in: %s", (text, start) => expect(say(text).changes).toMatchObject([{ type: "move", start }]));

  it.each([
    ["make gym longer", "how long do you want gym to be?"],
    ["shorten college", "how long do you want college to be?"],
    ["i want more time for reading", "how long do you want reading to be?"],
    ["i want to leave college early", "what time do you want college to end?"],
    ["move everything later", "how much later do you want everything?"],
    ["push it all earlier", "how much earlier do you want everything?"],
    ["cancel everything except the fun stuff", "what do you want to keep?"],
  ])("asks for what is missing: %s", (text, ask) => expect(say(text)).toEqual({ changes: [], ask }));

  it.each(["start gym later today", "i'll do gym later"])("asks when: %s", (text) => expect(say(text).changes).toEqual([{ type: "move", id: "gym" }]));

  it.each(["no gym today", "gym cancelled today", "gym is off", "gym got called off", "take gym off today"])("lets it go: %s", (text) =>
    expect(say(text).changes).toEqual([{ type: "drop", id: "gym" }])
  );

  it.each(["no gym tomorrow", "no idea", "no more excuses", "i've had more than enough of college", "is gym off today?", "the light is off"])("leaves the day alone: %s", (text) =>
    expect(say(text)).toEqual({ changes: [], ask: "" })
  );

  it("keeps what they asked to keep", () => {
    const left = ["run", "college", "reading"].map((id) => ({ type: "drop", id }));
    expect(say("cancel everything except gym").changes).toEqual(left);
    expect(say("cancel everything but gym").changes).toEqual(left);
    expect(say("cancel everything except gym and reading").changes).toEqual(left.slice(0, 2));
  });

  it("moves everything they can move, and nothing that has started", () => {
    const later = (...ids: string[]) => ids.map((id) => ({ type: "move", id, shift: 60 }));
    expect(say("move everything back an hour").changes).toEqual(later("run", "gym", "reading"));
    expect(say("push everything by an hour", 8 * 60 + 30).changes).toEqual(later("gym", "reading"));
    expect(say("push it all to the evening").changes).toEqual([{ type: "move", id: "run", part: "evening" }]);
    expect(say("push everything to tomorrow").changes).toEqual(["run", "gym", "reading"].map((id) => ({ type: "drop", id, tomorrow: true })));
  });

  it("finds the first and the last of the day", () => {
    expect(say("remove my last commitment").changes).toEqual([{ type: "drop", id: "reading" }]);
    expect(say("skip the first thing").changes).toEqual([{ type: "drop", id: "run" }]);
  });

  it("puts things next to meals and bedtime", () => {
    expect(say("add a walk after dinner").changes).toEqual([{ type: "add", title: "walk", after: "meal-dinner" }]);
    expect(say("add journaling before bed").changes).toEqual([{ type: "add", title: "journaling", before: "anchor-bedtime" }]);
    const rows = placeChanges(WEEKDAY(), mergeChanges([], say("add a walk after dinner and add journaling for 20 minutes before bed").changes), MORNING).rows;
    expect(rows.map((r) => [r.name, r.time])).toEqual([["walk", "9:00 PM – 10:00 PM"], ["journaling", "10:40 PM – 11:00 PM"]]);
  });

  it("knows 'by 15' is minutes", () => {
    expect(say("delay gym by 15").changes).toEqual([{ type: "move", id: "gym", shift: 15 }]);
    expect(say("push gym by 30").changes).toEqual([{ type: "move", id: "gym", shift: 30 }]);
    expect(say("move gym by 7").changes).toEqual([{ type: "move", id: "gym", start: 19 * 60 }]);
  });
});
