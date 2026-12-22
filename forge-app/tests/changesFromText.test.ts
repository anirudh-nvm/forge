import { describe, expect, it } from "vitest";
import { changesFromText } from "../src/day/ChangesFromText";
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
  ])("%s", (text, expected) => expect(read(text)).toEqual(expected));

  it.each(["i'm exhausted", "should i skip gym?", "don't skip gym", "what's next", "add tea tomorrow", "i have to think about it", "how was gym", "skip the drama", "", "ok"])(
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
