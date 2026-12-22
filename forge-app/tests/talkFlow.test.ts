import { describe, expect, it } from "vitest";
import type { DayChange } from "../src/day/PlaceChanges";
import { agree, answerOffline, withQuestion, type PlannedDay } from "../src/mentor/MentorChanges";
import { day } from "./helpers/day";

const planned = (soFar: DayChange[] = [], now = 15 * 60 + 10): PlannedDay => ({
  plan: day(["Meeting", "4:00 PM", "5:00 PM", { id: "cal-1", locked: true }], ["Gym", "6:00 PM", "7:00 PM"], ["DSA", "7:00 PM", "9:00 PM", { locked: true }]),
  now, soFar,
});

describe("what is agreed after a message", () => {
  it("adds to what was agreed before", () => {
    const first = agree(planned(), [{ type: "add", title: "tea", minutes: 15 }]);
    expect(first).toEqual({ changes: [{ type: "add", title: "tea", minutes: 15, id: "added-tea" }], question: null });
    expect(agree(planned(first.changes), [{ type: "drop", id: "gym" }]).changes.map((c) => c.type)).toEqual(["add", "drop"]);
  });

  it("asks about what can't be done, and leaves it out so it isn't asked forever", () => {
    const soFar: DayChange[] = [{ type: "drop", id: "gym" }];
    expect(agree(planned(soFar), [{ type: "add", title: "dinner", start: 1200 }])).toEqual({
      changes: soFar, question: "dsa is at 7 pm and you set that time. which one gives?",
    });
    expect(agree(planned(), [{ type: "drop", id: "cal-1" }, { type: "add", title: "tea" }])).toMatchObject({
      changes: [{ title: "tea" }], question: "meeting is on your calendar, so i can't change it here.",
    });
  });
});

it("asks one question, and the phone's comes first", () => {
  expect(withQuestion("nice. what time suits you?", "2 pm has gone. when instead?")).toBe("nice. 2 pm has gone. when instead?");
  expect(withQuestion("nice. really?", null)).toBe("nice. really?");
  expect(withQuestion("really?", "when do you want gym?")).toBe("when do you want gym?");
});

describe("without a connection", () => {
  it("still makes simple changes", () => {
    const { changes, reply } = answerOffline("move gym to 5 and add tea for 10 minutes", planned());
    expect(changes).toHaveLength(2);
    expect(reply).toBe("here's what i can do.");
  });

  it("can change something added a moment ago, or take a change back", () => {
    const soFar: DayChange[] = [{ type: "add", id: "added-tea", title: "tea", minutes: 10 }, { type: "drop", id: "gym" }];
    expect(answerOffline("skip tea", planned(soFar)).changes).toEqual([{ type: "drop", id: "gym" }]);
    expect(answerOffline("actually keep gym", planned(soFar)).changes).toEqual([soFar[0], { type: "keep", id: "gym" }]);
  });

  it("says what it can't do", () => {
    const soFar: DayChange[] = [{ type: "drop", id: "gym" }];
    expect(answerOffline("i feel stuck", planned(soFar))).toEqual({
      changes: soFar, reply: "i can't think that through offline, but i can still add, move or skip something.",
    });
    expect(answerOffline("add tea at 2", planned())).toEqual({ changes: [], reply: "2 pm has gone. when instead?" });
  });

  it("never talks about the schedule to someone in danger", () => {
    const { changes, reply } = answerOffline("skip gym, i want to die", planned());
    expect(changes).toEqual([]);
    expect(reply).toMatch(/someone you trust or your local emergency number/);
  });
});
