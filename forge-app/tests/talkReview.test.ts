/** Problems a fresh review of "talk to forge" found, each as the person would meet it. */
import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

import { buildMentorConversationPrompt } from "../src/ai/prompts/MentorConversationPrompt";
import { parseMentorTurn, type MentorTurnInput } from "../src/ai/services/MentorConversationService";
import { unkeptPromises } from "../src/day/CarryOver";
import { cardLines, placeChanges, type DayChange } from "../src/day/PlaceChanges";
import { agree, answerOffline, planLines, type PlannedDay } from "../src/mentor/MentorChanges";
import type { TodayPlan } from "../src/types/todayPlan";
import { day } from "./helpers/day";

const NOW = 15 * 60 + 10;
const EVENING = () => day(["Gym", "6:00 PM", "7:00 PM"], ["DSA", "7:00 PM", "9:00 PM"]);
const TWO = () => day(["DSA", "5:00 PM", "6:00 PM"], ["DSA", "8:00 PM", "9:00 PM", { id: "dsa-2" }]);
const planned = (plan: TodayPlan, soFar: DayChange[] = [], now = NOW): PlannedDay => ({ plan, now, soFar });
/** Several messages in one chat; what the card shows at the end. */
function chat(plan: TodayPlan, ...steps: DayChange[][]) {
  let soFar: DayChange[] = [];
  let question: string | null = null;
  for (const next of steps) ({ changes: soFar, question } = agree(planned(plan, soFar), next));
  return { soFar, question, card: cardLines(placeChanges(plan, soFar, NOW)).map((l) => `${l.mark} ${l.name} ${l.time}`) };
}
function typed(plan: TodayPlan, ...lines: string[]) {
  let soFar: DayChange[] = [];
  let reply = "";
  for (const line of lines) ({ changes: soFar, reply } = answerOffline(line, planned(plan, soFar)));
  return { reply, card: cardLines(placeChanges(plan, soFar, NOW)).map((l) => `${l.mark} ${l.name} ${l.time}`) };
}
function mentor(text: string, raw: object, over: Partial<MentorTurnInput> = {}, plan = EVENING()) {
  return parseMentorTurn({ reply: "okay.", ...raw }, {
    text, media: [], history: [], daySoFar: "", evidence: [], personality: "mentor", now: new Date(2026, 11, 22, 15, 10),
    memories: [], direction: null, declined: [], today: "2026-12-22", planned: planned(plan), ...over,
  })!;
}

describe("two things with one name", () => {
  it("says which one is let go", () => {
    expect(cardLines(placeChanges(TWO(), [{ type: "drop", id: "dsa-2" }], NOW))).toEqual([{ mark: "–", name: "dsa", time: "let go", was: "8:00 pm" }]);
  });
  it("picks the one they point at by its time", () => {
    expect(cardLines(placeChanges(TWO(), answerOffline("skip the 8pm dsa", planned(TWO())).changes, NOW))[0].was).toBe("8:00 pm");
    expect(typed(TWO(), "move the 8pm dsa to 10pm").card).toEqual(["~ dsa 10:00 pm, 1 hour"]);
    expect(typed(EVENING(), "move my 6 pm gym to 9 pm").card).toEqual(["~ gym 9:00 pm, 1 hour"]);
    expect(typed(TWO(), "skip dsa at 8").card).toEqual(["– dsa let go"]);
    expect(answerOffline("skip dsa at 8", planned(TWO())).changes).toEqual([{ type: "drop", id: "dsa-2" }]);
  });
  it("asks when it can't tell", () => {
    expect(typed(TWO(), "skip dsa")).toEqual({ reply: "which dsa, the one at 5 pm or 8 pm?", card: [] });
  });
});

describe("keep it where it is", () => {
  const dinner: DayChange[] = [{ type: "add", title: "dinner", start: 1200 }];
  it("holds something Forge had moved", () => {
    const { question, card } = chat(EVENING(), dinner, [{ type: "keep", id: "dsa" }]);
    expect(card).toEqual([]);
    expect(question).toBe("dsa stays at 7 pm, so dinner can't be at 8 pm. when instead for dinner?");
  });
  it("lets their next word win", () => {
    expect(chat(EVENING(), dinner, [{ type: "keep", id: "dsa" }], dinner).card).toContain("+ dinner 8:00 pm, 1 hour");
    expect(chat(EVENING(), [{ type: "keep", id: "dsa" }], [{ type: "move", id: "dsa", start: 1230 }]).card).toEqual(["~ dsa 8:30 pm, 2 hours"]);
  });
  it("works offline, and says nothing changed when nothing did", () => {
    expect(typed(EVENING(), "add dinner at 8", "no, keep dsa where it is").card).toEqual([]);
    expect(typed(EVENING(), "keep the gym")).toEqual({ reply: "okay.", card: [] });
  });
});

describe("following up on something", () => {
  const tea: DayChange = { type: "add", title: "tea", minutes: 30 };
  it("nudges from where the card shows it", () => {
    expect(chat(EVENING(), [tea], [{ type: "move", id: "added-tea", shift: 30 }]).card).toEqual(["+ tea 3:40 pm, 30 min"]);
    const day1 = day(["Gym", "4:00 PM", "5:00 PM"]);
    expect(chat(day1, [{ type: "move", id: "gym", part: "evening" }], [{ type: "move", id: "gym", shift: 30 }]).card).toEqual(["~ gym 5:30 pm, 1 hour"]);
  });
  it("takes a new place over the old one", () => {
    expect(chat(EVENING(), [{ ...tea, start: 1020 }], [{ ...tea, after: "dsa" }]).card).toEqual(["+ tea 9:00 pm, 30 min"]);
  });
  it("adds the same thing twice when asked to", () => {
    const study = (start: number): DayChange => ({ type: "add", title: "study", start });
    expect(chat(day(), [study(960), study(1260)]).card).toEqual(["+ study 4:00 pm, 1 hour", "+ study 9:00 pm, 1 hour"]);
    expect(chat(day(), [study(960)], [study(1260)]).card).toEqual(["+ study 9:00 pm, 1 hour"]);
  });
});

describe("what was agreed first stays", () => {
  const dinner: DayChange[] = [{ type: "add", title: "dinner", start: 1200 }];
  it("when two times land on each other", () => {
    const { question, card } = chat(EVENING(), dinner, [{ type: "move", id: "gym", start: 1200 }]);
    expect(question).toMatch(/land on each other. which one gives\?$/);
    expect(card).toContain("+ dinner 8:00 pm, 1 hour");
    expect(card.some((l) => l.includes("gym"))).toBe(false);
  });
  it("when the space runs out", () => {
    const full = () => day(["Work", "3:00 PM", "7:00 PM", { locked: true }], ["Exam", "8:00 PM", "11:00 PM", { locked: true }]);
    const { question, card } = chat(full(), [{ type: "add", title: "groceries" }], [{ type: "add", title: "dinner", start: 1140 }]);
    expect(card).toEqual(["+ groceries 7:00 pm, 1 hour"]);
    expect(question).toBe("there's no room left for groceries if dinner is at 7 pm. which one gives?");
  });
});

describe("before and after", () => {
  it("waits for the other one to have a place", () => {
    const { plan } = placeChanges(EVENING(), [{ type: "add", id: "g", title: "groceries", minutes: 30, part: "evening" }, { type: "move", id: "gym", after: "g" }], NOW);
    expect(plan.commitments.find((c) => c.id === "gym")!.startTime).toBe("5:30 PM");
  });
  it("asks when they go round in a circle", () => {
    const placed = placeChanges(EVENING(), [{ type: "move", id: "gym", after: "dsa" }, { type: "move", id: "dsa", after: "gym" }], NOW);
    expect(placed.question).toBe("gym and dsa can't both come after each other. which one is first?");
    expect(placed.left).toEqual([{ type: "move", id: "dsa", after: "gym" }]);
  });
  it("uses the old slot of something cancelled", () => {
    const plan = day(["Class", "5:00 PM", "6:00 PM", { locked: true }], ["DSA", "7:00 PM", "9:00 PM"]);
    expect(placeChanges(plan, [{ type: "drop", id: "class" }, { type: "move", id: "dsa", after: "class" }], NOW).plan.commitments[0].startTime).toBe("6:00 PM");
  });
  it("asks when the other one isn't there", () => {
    expect(placeChanges(EVENING(), [{ type: "add", title: "tea", after: "gone" }], NOW).question).toBe("when do you want tea?");
  });
});

describe("ordinary ways to say a time", () => {
  it.each([
    ["i want to do gym now", "15:10"], ["start gym right now", "15:15"], ["gym in 30 minutes", "15:40"], ["gym in an hour", "16:10"],
    ["gym an hour from now", "16:10"], ["gym at half past seven", "19:30"], ["gym half 7", "19:30"], ["gym at quarter to 8", "19:45"],
    ["gym at quarter past 8", "20:15"], ["gym at seven thirty", "19:30"], ["gym at 730", "19:30"], ["gym at 1930", "19:30"],
    ["gym saat baje", "19:00"], ["gym saadhe saat baje", "19:30"],
  ])("%s", (text, time) => {
    const { changes, reply } = mentor(text, { changes: [{ do: "move", id: "c1", time, said: text }] });
    expect(changes).toHaveLength(1);
    expect(reply).not.toContain("what time");
  });
  it("still refuses one they never said", () => {
    expect(mentor("gym in 30 minutes", { changes: [{ do: "move", id: "c1", time: "17:30" }] }).changes).toEqual([]);
    expect(mentor("add study for half an hour", { changes: [{ do: "add", title: "study", time: "19:30" }] }).changes).toEqual([]);
  });
  it.each([
    ["do gym in 30 minutes", ["~ gym 3:40 pm, 1 hour"]], ["move gym in 30 minutes", ["~ gym 3:40 pm, 1 hour"]], ["move gym now", ["~ gym 3:10 pm, 1 hour"]],
    ["do gym an hour from now", ["~ gym 4:10 pm, 1 hour"]], ["gym at half past 4", ["~ gym 4:30 pm, 1 hour"]], ["i'm at the gym now", []],
  ])("offline: %s", (text, card) => expect(typed(EVENING(), text).card).toEqual(card));
});

describe("promises are not events", () => {
  const fixed = (title: string) => day([title, "6:00 PM", "7:00 PM", { id: "x", locked: true }]);
  it.each(["Train legs", "Work out", "Exam prep", "Study for exam", "Lab report", "Work on my portfolio", "Prepare for interview"])("%s is let go", (title) =>
    expect(placeChanges(fixed(title), [{ type: "drop", id: "x" }], NOW).rows[0].kind).toBe("let_go")
  );
  it.each(["College", "Maths class", "Dinner with priya", "Team meeting", "Physics lab", "Doctor's appointment", "Flight to Delhi", "Work"])("%s is removed", (title) =>
    expect(placeChanges(fixed(title), [{ type: "drop", id: "x" }], NOW).rows[0].kind).toBe("removed")
  );
  it("always brings back what they moved to tomorrow", () => {
    const placed = placeChanges(fixed("Dinner with priya"), [{ type: "drop", id: "x", tomorrow: true }], NOW);
    expect(placed.because).toContain("tomorrow");
    expect(unkeptPromises(placed.plan, "2026-12-22")).toHaveLength(1);
  });
});

describe("picking something up again", () => {
  const LET_GO = () => day(["Gym", "6:00 PM", "7:00 PM", { completed: true, outcome: "skipped", missReason: "too_tired" }], ["DSA", "9:00 PM", "10:00 PM"]);
  it("never calls it finished", () => {
    expect(planLines(planned(LET_GO()))).toContain("c1 | gym | 6:00 PM to 7:00 PM | let go");
  });
  it("puts it back", () => {
    const placed = placeChanges(LET_GO(), [{ type: "move", id: "gym", start: 1200 }], NOW);
    expect(placed.question).toBeNull();
    expect(cardLines(placed)).toEqual([{ mark: "+", name: "gym", time: "8:00 pm, 1 hour" }]);
    const gym = placed.plan.commitments.find((c) => c.id === "gym")!;
    expect([gym.completed, gym.outcome, gym.missReason]).toEqual([false, undefined, undefined]);
    expect(placeChanges(placed.plan, [{ type: "move", id: "gym", start: 1200 }], NOW).rows).toEqual([]);
    expect(cardLines(placeChanges(LET_GO(), [{ type: "keep", id: "gym" }], NOW))).toEqual([{ mark: "+", name: "gym", time: "6:00 pm, 1 hour" }]);
    expect(placeChanges(LET_GO(), [{ type: "keep", id: "gym" }], 19 * 60).question).toBe("6 pm has gone. when instead?");
    expect(typed(LET_GO(), "actually i'll do gym at 8").card).toEqual(["+ gym 8:00 pm, 1 hour"]);
  });
});

describe("someone in danger", () => {
  const history = [{ role: "user" as const, text: "honestly i want to die" }, { role: "forge" as const, text: "i hear you." }];
  it("can still change their day afterwards", () => {
    const turn = mentor("add a walk at 5", { reply: "good idea. have a look at this.", changes: [{ do: "add", title: "walk", time: "17:00", said: "at 5" }] }, { history });
    expect(turn.changes).toHaveLength(1);
  });
  it("isn't pointed at a card that isn't there", () => {
    const turn = mentor("i want to die, skip gym", { reply: "i'm here. have a look at this.", changes: [{ do: "drop", id: "c1" }] });
    expect(turn).toMatchObject({ changes: [], reply: "i'm here." });
  });
});

it("starts an early day when they wake, not in the middle of the night", () => {
  const plan = day(["Gym", "9:00 AM", "10:00 AM"]);
  expect(placeChanges(plan, [{ type: "add", title: "groceries" }], 120).rows[0].time).toBe("8:00 AM – 9:00 AM");
  const early = day(["Gym", "7:00 AM", "8:00 AM"]);
  expect(placeChanges(early, [{ type: "add", title: "groceries" }], 120).rows[0].time).toBe("8:00 AM – 9:00 AM");
  expect(placeChanges(plan, [{ type: "add", title: "tea", start: 125 }], 120).question).toBe("that's before you wake up. when instead?");
});

describe("offline, it does what they typed or nothing", () => {
  it.each([
    ["i won't skip gym", []], ["i can't skip gym", []], ["i might skip gym", []], ["maybe skip gym", []], ["i already did gym at 5", []],
    ["move gym from 6 to 8", ["~ gym 8:00 pm, 1 hour", "~ dsa 6:00 pm, 2 hours"]],
    ["extend dsa to 3 hours", ["~ dsa 7:00 pm, 3 hours"]],
    ["skip gym but keep dsa", ["– gym let go"]],
    ["add call mom after dsa", ["+ call mom 9:00 pm, 1 hour"]],
    ["add tea after lunch", []],
  ])("%s", (text, card) => expect([...typed(EVENING(), text).card].sort()).toEqual([...card].sort()));
});

it("tells the mentor about all of this", () => {
  const { system } = buildMentorConversationPrompt({
    text: "hi", history: [], daySoFar: "", evidence: [], personality: "mentor", now: new Date(2026, 11, 22, 15, 10),
    memories: [], direction: null, declined: [], today: "2026-12-22", planned: planned(EVENING()), attached: [],
  });
  expect(system).toMatch(/"now" and "in 30 minutes" are times/i);
  expect(system).toMatch(/let go can be picked up again/i);
  expect(system).toMatch(/stay where it is/i);
});
