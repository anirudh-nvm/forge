import { describe, expect, it } from "vitest";
import { dayAhead, nextTime } from "../src/day/DayAhead";
import { day } from "./helpers/day";

const NOW = 15 * 60 + 10;
const EVENING = () => day(["Gym", "6:00 PM", "7:00 PM"], ["DSA", "7:00 PM", "9:00 PM"], ["Call mom", "9:00 PM", "9:30 PM"]);

describe("the top lines", () => {
  it("says how long is free, and what is ahead", () => {
    expect(dayAhead(EVENING(), NOW)).toEqual({ now: "3:10 pm · 2h 50m free before gym", next: "gym 6:00 · dsa 7:00 · call mom 9:00" });
    expect(dayAhead(EVENING(), 17 * 60 + 15).now).toBe("5:15 pm · 45m free before gym");
    expect(dayAhead(EVENING(), 16 * 60).now).toBe("4:00 pm · 2h free before gym");
  });

  it("says what they are in the middle of", () => {
    const plan = day(["DSA", "3:00 PM", "5:00 PM"], ["Gym", "6:00 PM", "7:00 PM"], ["Call mom", "9:00 PM", "9:30 PM"]);
    expect(dayAhead(plan, NOW, "dsa")).toEqual({ now: "dsa until 5:00 · then gym 6:00", next: "gym 6:00 · call mom 9:00" });
    expect(dayAhead(plan, NOW).now).toBe("dsa until 5:00 · then gym 6:00");
    expect(dayAhead(plan, 17 * 60 + 20, "dsa").now).toBe("still in dsa · then gym 6:00");
    expect(dayAhead(day(["DSA", "3:00 PM", "5:00 PM"]), NOW, "dsa")).toEqual({ now: "dsa until 5:00 · then nothing else planned", next: "" });
  });

  it("says when nothing is left, and never lists finished things", () => {
    const over = { completed: true, outcome: "skipped" as const };
    expect(dayAhead(day(["Gym", "6:00 PM", "7:00 PM", over]), NOW)).toEqual({ now: "3:10 pm · nothing else planned today", next: "" });
    expect(dayAhead(day(["Gym", "1:00 PM", "2:00 PM"]), NOW).next).toBe("");
  });

  it("keeps the list short, and sorts after midnight last", () => {
    const six = day(["A", "4:00 PM", "4:30 PM"], ["B", "5:00 PM", "5:30 PM"], ["C", "6:00 PM", "6:30 PM"], ["D", "7:00 PM", "7:30 PM"], ["E", "8:00 PM", "8:30 PM"], ["F", "12:30 AM", "1:00 AM"]);
    expect(dayAhead(six, NOW).next).toBe("a 4:00 · b 5:00 · c 6:00 · d 7:00 · + 2 more");
    expect(dayAhead(six, 1450).now).toBe("12:10 am · 20m free before f");
  });
});

it.each([
  ["5", NOW, 1020], ["at 8pm", NOW, 1200], ["8", NOW, 1200], ["at 8:30", NOW, 1230], ["17:30", NOW, 1050],
  ["2", NOW, 840], ["2am", NOW, 1560], ["at 2 am", NOW, 1560], ["2", 1510, 1560], ["at 1", 23 * 60, 1500],
  ["noon", NOW, 720], ["midnight", NOW, 1440], ["12", 11 * 60, 720], ["12", 22 * 60, 1440],
  ["8", 7 * 60, 480], ["8", 9 * 60, 1200], ["7", 22 * 60, 1140], ["8 in the evening", 7 * 60, 1200], ["8 baje", NOW, 1200],
  ["1 at night", NOW, 1500], ["seven", NOW, 1140], ["in an hour", NOW, 970], ["in 30 minutes", NOW, 940],
  ["soon", NOW, null], ["30 minutes", NOW, null], ["for 2 hours", NOW, null], ["25", NOW, null], ["", NOW, null],
])("reads %j at %i as %s", (said, now, expected) => {
  expect(nextTime(said, now)).toBe(expected);
});
