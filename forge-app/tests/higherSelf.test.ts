/** The voice of their higher self: rare, true, and never twice in a week. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saved, wipePhone } from "./helpers/phone";
import { higherSelfSpoke, loadHigherSelf, whatItSees } from "../src/memory/HigherSelf";
import { updateTrustScore } from "../src/engine/TrustEngine";
import type { SessionOutcome, TrustScore } from "../src/types/todayPlan";

process.env.TZ = "Asia/Kolkata";

const NOW = new Date(2026, 11, 28, 9);
const DAY = 24 * 60 * 60 * 1000;

/** Promises answered twice a day, the last of them `daysAgo`. */
function answers(outcomes: SessionOutcome[], daysAgo = 0): TrustScore {
  let score: TrustScore = { current: 50, history: [] };
  outcomes.forEach((outcome, i) => {
    vi.setSystemTime(new Date(NOW.getTime() - daysAgo * DAY - ((outcomes.length - 1 - i) * DAY) / 2));
    score = updateTrustScore(score, `p${i}`, outcome, false);
  });
  vi.setSystemTime(NOW);
  return score;
}
const times = (n: number, outcome: SessionOutcome) => Array.from({ length: n }, () => outcome);

beforeEach(async () => {
  await wipePhone();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("what it sees", () => {
  it("says nothing to someone it hardly knows", () => {
    expect(whatItSees(answers(times(9, "completed")), NOW)).toBeNull();
  });

  it("sees someone keeping more of their promises than before", () => {
    const score = answers([...times(10, "notCompleted"), ...times(10, "completed")]);
    expect(whatItSees(score, NOW)).toBe("i've been watching quietly. you're keeping more of your promises than you were a little while ago. don't lose that.");
  });

  it("sees a hard few days", () => {
    const score = answers([...times(12, "completed"), ...times(4, "skipped")]);
    expect(whatItSees(score, NOW)).toBe("the last few days have been hard. that's okay. one small promise today changes the direction.");
  });

  it("doesn't call it the last few days when it was weeks ago", () => {
    expect(whatItSees(answers([...times(12, "completed"), ...times(4, "skipped")], 14), NOW)).toBeNull();
  });

  it("sees someone who can be trusted", () => {
    const score = answers([...times(3, "completed"), "skipped", ...times(8, "completed")]);
    expect(whatItSees(score, NOW)).toBe("you kept 9 of your last 10 promises. that's someone you can trust.");
  });

  it("remembers how long it has been", () => {
    const old = answers(times(6, "completed"), 62);
    expect(whatItSees(old, NOW)).toBe("it's been 2 months since you started. look how far you've come.");
  });
});

describe("when it speaks", () => {
  beforeEach(() => saved.put("forge:trust_score", answers(times(10, "completed"))));
  const after = (days: number) => vi.setSystemTime(new Date(NOW.getTime() + days * DAY));

  it("speaks once, then stays quiet for a week", async () => {
    const message = await loadHigherSelf();
    expect(message).not.toBeNull();
    await higherSelfSpoke(message!);
    after(1);
    expect(await loadHigherSelf()).toBeNull();
    after(6);
    expect(await loadHigherSelf()).toBeNull();
    after(7);
    expect(await loadHigherSelf()).not.toBeNull();
  });

  it("is still there when they come back the same day", async () => {
    const message = await loadHigherSelf();
    await higherSelfSpoke(message!);
    expect(await loadHigherSelf()).toBe(message);
  });

  it("hasn't spoken until it was seen", async () => {
    await loadHigherSelf();
    after(1);
    expect(await loadHigherSelf()).not.toBeNull();
  });
});
