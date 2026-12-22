import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

import { buildMentorConversationPrompt, MENTOR_CONVERSATION_SYSTEM } from "../src/ai/prompts/MentorConversationPrompt";
import { parseMentorTurn, type MentorTurnInput } from "../src/ai/services/MentorConversationService";
import type { DayChange } from "../src/day/PlaceChanges";
import { day } from "./helpers/day";

const NOW = 15 * 60 + 10;
const plan = () =>
  day(["Meeting", "1:00 PM", "2:00 PM", { id: "cal-1", locked: true }], ["Gym", "6:00 PM", "7:00 PM"], ["DSA", "7:00 PM", "9:00 PM", { locked: true }], ["Reading", "9:00 AM", "10:00 AM", { completed: true, outcome: "completed" }]);

function input(text: string, over: Partial<MentorTurnInput> = {}, soFar: DayChange[] = [], now = NOW): MentorTurnInput {
  return {
    text, media: [], history: [], daySoFar: "", evidence: [], personality: "mentor", now: new Date(2026, 11, 22, 15, 10),
    memories: [], direction: null, declined: [], today: "2026-12-22", planned: { plan: plan(), now, soFar }, ...over,
  };
}
const turn = (text: string, raw: object, over: Partial<MentorTurnInput> = {}, soFar: DayChange[] = [], now = NOW) =>
  parseMentorTurn({ reply: "okay.", ...raw }, input(text, over, soFar, now))!;
const changes = (text: string, list: object[], over: Partial<MentorTurnInput> = {}, soFar: DayChange[] = [], now = NOW) =>
  turn(text, { changes: list }, over, soFar, now).changes;

describe("what the mentor is asked", () => {
  it("leaves the morning chat exactly as it was", () => {
    expect(createHash("sha256").update(MENTOR_CONVERSATION_SYSTEM).digest("hex")).toBe("1c6f428434961fb585d692129c75675da6e53787b2559e47b3580c11844a38b0");
    const { system, user } = buildMentorConversationPrompt({ ...input("hi", { planned: undefined }), attached: [] });
    expect(system.startsWith(MENTOR_CONVERSATION_SYSTEM)).toBe(true);
    expect(user).toContain("day so far: (nothing yet)");
    expect(user).not.toContain("today's plan");
  });

  it("gives the planned day with short ids, and what was agreed so far", () => {
    const { system, user } = buildMentorConversationPrompt({
      ...input("hi", {}, [{ type: "add", id: "added-dinner", title: "dinner", start: 1200 }, { type: "drop", id: "gym" }]), attached: [],
    });
    expect(user).toContain("c1 | reading | 9:00 AM to 10:00 AM | finished");
    expect(user).toContain("c2 | meeting | 1:00 PM to 2:00 PM | calendar");
    expect(user).toContain("c3 | gym | 6:00 PM to 7:00 PM | flexible");
    expect(user).toContain("c4 | dsa | 7:00 PM to 9:00 PM | fixed");
    expect(user).toContain("n1 | add dinner at 8 pm");
    expect(user).toContain("c3 | let go of gym");
    expect(user).not.toContain("day so far");
    expect(system).toContain('"changes"');
    expect(system).not.toContain('Rules for "day"');
    expect(system).not.toContain('"day":');
  });

  it("marks what they are in the middle of", () => {
    const i = input("hi");
    const { user } = buildMentorConversationPrompt({ ...i, planned: { ...i.planned!, activeId: "gym" }, attached: [] });
    expect(user).toContain("c3 | gym | 6:00 PM to 7:00 PM | happening now");
  });
});

describe("the changes it suggests", () => {
  it("turns short ids into real ones", () => {
    expect(changes("skip gym", [{ do: "drop", id: "c3" }])).toEqual([{ type: "drop", id: "gym" }]);
    expect(changes("do gym tomorrow", [{ do: "drop", id: "c3", tomorrow: true }])).toEqual([{ type: "drop", id: "gym", tomorrow: true }]);
    expect(changes("make dsa an hour", [{ do: "resize", id: "c4", minutes: 60 }])).toEqual([{ type: "resize", id: "dsa", minutes: 60 }]);
    expect(changes("make dinner shorter", [{ do: "resize", id: "n1", minutes: 30 }], {}, [{ type: "add", id: "added-dinner", title: "dinner" }])).toEqual([
      { type: "resize", id: "added-dinner", minutes: 30 },
    ]);
    expect(changes("keep the gym", [{ do: "keep", id: "c3" }])).toEqual([{ type: "keep", id: "gym" }]);
  });

  it("ignores what it can't use", () => {
    expect(changes("hm", [{ do: "drop", id: "c9" }, { do: "drop", id: "gym" }, { do: "explode", id: "c3" }, { do: "add" }, { do: "resize", id: "c3" }, {}])).toEqual([]);
    expect(turn("hm", { changes: "gym" }).changes).toEqual([]);
    expect(changes("add lots", Array.from({ length: 9 }, (_, i) => ({ do: "add", title: `t${i}` })))).toHaveLength(6);
    expect(turn("hm", { changes: [{ do: "drop", id: "c3" }] }, { planned: undefined }).changes).toEqual([]);
  });

  it("keeps a time they said", () => {
    expect(changes("dinner with priya at 8", [{ do: "add", title: "Dinner with priya", time: "20:00", said: "at 8" }])).toEqual([{ type: "add", title: "dinner with priya", start: 1200 }]);
    expect(changes("gym at 5 pls", [{ do: "move", id: "c3", time: "17:00", said: "5pm" }])).toEqual([{ type: "move", id: "gym", start: 1020 }]);
    expect(changes("call at 1am", [{ do: "add", title: "call", time: "01:00", said: "1am" }])).toEqual([{ type: "add", title: "call", start: 1500 }]);
    // At 7 in the morning, dinner at 8 is tonight, whatever the clock says is next.
    expect(changes("dinner at 8", [{ do: "add", title: "dinner", time: "20:00", said: "at 8" }], {}, [], 7 * 60)).toEqual([{ type: "add", title: "dinner", start: 1200 }]);
    expect(changes("make it that then", [{ do: "add", title: "dinner", time: "20:00", said: "at 8" }], { history: [{ role: "user", text: "maybe dinner at 8" }] })).toHaveLength(1);
  });

  it("asks when the time isn't theirs", () => {
    const made = turn("add dinner", { reply: "sounds good.", changes: [{ do: "add", title: "dinner", time: "19:30", said: "at 7:30" }] });
    expect(made.changes).toEqual([]);
    expect(made.reply).toBe("sounds good. what time did you want for dinner?");
    expect(turn("gym at 5", { changes: [{ do: "move", id: "c3", time: "18:30", said: "at 5" }] }).reply).toContain("what time did you want for gym?");
  });

  it("reads times from what they showed", () => {
    const over = { media: [{ mimeType: "image/jpeg", data: "B" }] };
    expect(turn("", { seen: "physics lab 4 PM to 5:30 PM", changes: [{ do: "add", title: "physics lab", time: "16:00", said: "4 PM", minutes: 90 }] }, over).changes).toEqual([
      { type: "add", title: "physics lab", start: 960, minutes: 90 },
    ]);
  });

  it("understands parts of the day, shifts, and before and after", () => {
    expect(changes("gym in the evening", [{ do: "move", id: "c3", part: "evening" }])).toEqual([{ type: "move", id: "gym", part: "evening" }]);
    expect(changes("push gym by 30", [{ do: "move", id: "c3", shift: 30 }])).toEqual([{ type: "move", id: "gym", shift: 30 }]);
    expect(changes("call mom after dsa", [{ do: "add", title: "call mom", after: "c4" }])).toEqual([{ type: "add", title: "call mom", after: "dsa" }]);
    expect(changes("nap for 30 min before gym", [{ do: "add", title: "nap", before: "c3", minutes: 30 }])).toEqual([{ type: "add", title: "nap", before: "gym", minutes: 30 }]);
    expect(changes("gym at 5, tea after", [{ do: "move", id: "c3", time: "17:00", said: "at 5" }, { do: "add", title: "tea", after: "c3" }])[1]).toEqual({ type: "add", title: "tea", after: "gym" });
  });
});

describe("what it may say", () => {
  const reply = (text: string, said: string, list: object[] = []) => turn(text, { reply: said, changes: list }).reply;

  it("only states times they said, or that aren't changing", () => {
    const dinner = [{ do: "add", title: "dinner", time: "18:00", said: "at 6" }];
    expect(reply("dinner at 6", "okay, 6 it is. gym can go at 4:30. enjoy it.", dinner)).toBe("okay, 6 it is. enjoy it.");
    expect(reply("dinner at 6", "nice. i'd move gym to 5pm.", dinner)).toBe("nice.");
    expect(reply("dinner at 6", "gym at 6 has to give.", dinner)).toBe("gym at 6 has to give.");
    expect(reply("what's left?", "dsa at 7, and it ends at 9.")).toBe("dsa at 7, and it ends at 9.");
    expect(reply("add tea", "take 30 minutes for it. do 5 problems after.")).toBe("take 30 minutes for it. do 5 problems after.");
  });

  it("never says it is done", () => {
    for (const said of ["i've moved it.", "i updated your day.", "it's done.", "dsa has been moved.", "all set.", "i just added groceries.", "gym is now earlier in your plan.", "okay, moved gym to 5 and added study.", "added tea."]) {
      expect(reply("move gym to 5", `good call. ${said}`)).toBe("good call.");
    }
    expect(reply("i finished", "you've done the hard part.")).not.toBe("");
  });

  it("still answers when nothing of the reply is left", () => {
    expect(reply("gym at 5", "i've moved it.", [{ do: "move", id: "c3", time: "17:00", said: "at 5" }])).toBe("have a look at this.");
  });

  it("never touches words said to someone in danger", () => {
    expect(reply("i want to die", "i hear you. i've got you. call someone at 9 if you can.")).toContain("call someone at 9");
    expect(turn("skip gym, i want to die", { reply: "i hear you.", changes: [{ do: "drop", id: "c3" }] })).toMatchObject({ reply: "i hear you.", changes: [] });
  });
});

it("keeps what they asked for in the morning's day too, even while it doubts it", () => {
  expect(MENTOR_CONVERSATION_SYSTEM).toMatch(/keep everything they asked for in "day", with its time, even when you question it/i);
});

it("tells it to put what they asked for on the card, even while it doubts it", () => {
  const { system } = buildMentorConversationPrompt({ ...input("hi"), attached: [] });
  expect(system).toMatch(/add or a move they asked for goes in "changes" right away, even when you question it/i);
});

it("asks it to push back once at most, and only on a promise", () => {
  const { system } = buildMentorConversationPrompt({ ...input("hi"), attached: [] });
  expect(system).toMatch(/push back at most once/i);
  expect(system).toMatch(/fixed event/i);
});
