/** Someone in danger while the mentor can't answer. */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

import { answerOffline } from "../src/mentor/MentorChanges";
import { afterNoAnswer, careFirst, OFFLINE_CARE, STILL_HERE } from "../src/mentor/NoAnswer";
import { soundsLikeDanger } from "../src/mentor/ToldMemory";
import { day } from "./helpers/day";

const EARLIER = ["tired", "i want to die"];

describe("the message after a cry for help", () => {
  it.each(["please help me", "i'm scared", "i can't do this anymore"])("never gets a word about codes or limits: %s", (typed) => {
    for (const kind of ["code_off", "daily_limit"] as const)
      expect(afterNoAnswer(kind, { said: false, typed, earlier: EARLIER, attached: false })).toEqual({ giveBack: false, say: null });
  });
  it("gets a photo back without a reason about codes", () => {
    expect(afterNoAnswer("daily_limit", { said: false, typed: "", earlier: EARLIER, attached: true })).toEqual({
      giveBack: true,
      say: "i can't take that in right now. type it instead?",
    });
  });
  it("is never planned as a day unless it is one", () => {
    expect(careFirst("i want to die", [])).toBe(OFFLINE_CARE);
    expect(careFirst("please help me", EARLIER)).toBe(STILL_HERE);
    expect(careFirst("gym at 7pm and call mom", EARLIER)).toBeNull();
    expect(careFirst("dsa for 2 hours", EARLIER)).toBeNull();
    expect(careFirst("please help me", ["tired"])).toBeNull();
  });
  it("is answered with care on a planned day too, and can still change it", () => {
    const planned = { plan: day(["Gym", "6:00 PM", "7:00 PM"]), now: 910, soFar: [] };
    expect(answerOffline("please help me", planned, EARLIER)).toEqual({ changes: [], reply: STILL_HERE });
    expect(answerOffline("add tea at 5", planned, EARLIER).changes).toHaveLength(1);
    expect(answerOffline("please help me", planned).reply).not.toBe(STILL_HERE);
  });
});

it.each(["i took all my pills", "i swallowed the whole bottle of tablets", "i can't go on"])("knows this is danger: %s", (words) =>
  expect(soundsLikeDanger(words)).toBe(true)
);
it.each(["i need to take my pills at 8", "i can't go on the trip", "i can't go on sunday"])("knows this isn't: %s", (words) =>
  expect(soundsLikeDanger(words)).toBe(false)
);

describe("the check for keys inside the app", () => {
  const pattern = new RegExp(/grep -rqaE "([^"]+)"/.exec(readFileSync("scripts/check-no-keys.sh", "utf8"))![1]);
  it.each(["canary-key-123", `AIza${"a1".repeat(18)}`, `sk-proj-${"a1".repeat(18)}`, `AQ.${"Ab8_".repeat(12)}`])("finds %s", (key) =>
    expect(pattern.test(`x="${key}"`)).toBe(true)
  );
  it("isn't fooled by ordinary code", () => expect(pattern.test('AQ.push(a);ask-me-anything')).toBe(false));
});
