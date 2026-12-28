/** The end of a day: what was kept, and what they say about it. */
import { beforeEach, describe, expect, it } from "vitest";
import { given, newPhone, openForge, saved, someoneBack, type App } from "../helpers/app";
import { day } from "../helpers/day";
import type { DailyReflection } from "../../src/reflection/DailyReflection";
import type { TodayPlan } from "../../src/types/todayPlan";

const at = (h: number, m = 0) => new Date(2026, 11, 28, h, m);
const kept = { completed: true, outcome: "completed" } as const;
const evening = () =>
  day(["College", "9:00 AM", "1:00 PM", { locked: true }], ["DSA Practice", "3:00 PM", "4:00 PM", { label: "Dsa graphs", ...kept }], ["Gym", "6:00 PM", "7:00 PM", { completed: true, outcome: "skipped" }]);
const written = () => saved.get<DailyReflection>("forge:daily_reflection:2026-12-28");
const FELT = "long one. my head was elsewhere.";

beforeEach(() => newPhone(at(21)));

async function reflect(plan: TodayPlan = evening()): Promise<App> {
  someoneBack({ plan });
  const app = await openForge();
  await app.tap("reflect on today");
  return app;
}

describe("looking back on the day", () => {
  it("counts their promises, not college or meetings", async () => {
    const app = await reflect();
    expect(app.lines()).toEqual(expect.arrayContaining([
      "monday, december 28", "1 of 2 promises kept today.", "carry gym into tomorrow.", "dsa graphs", "gym",
    ]));
    expect(app.sees("college")).toBe(false);
  });

  it("counts once, and says what that was toward", async () => {
    someoneBack({ plan: evening(), lifeDirection: "interview ready" });
    const app = await openForge();
    await app.tap("reflect on today");
    expect(app.lines().slice(0, 4)).toEqual([
      "monday, december 28", "1 of 2 promises kept today.", "it was toward becoming interview ready.", "carry gym into tomorrow.",
    ]);
  });

  it("still means the day they're ending, after midnight", async () => {
    await newPhone(new Date(2026, 11, 29, 0, 30));
    someoneBack({ plan: evening(), lastHere: "2026-12-28" });
    const app = await openForge();
    await app.tap("reflect on today");
    expect(app.sees("monday, december 28")).toBe(true);
  });

  it("asks about what they haven't answered instead of calling it missed", async () => {
    const app = await reflect(day(["DSA Practice", "3:00 PM", "4:00 PM", kept], ["Gym", "6:00 PM", "7:00 PM"]));
    expect(app.lines()).toEqual(expect.arrayContaining(["1 of 1 promise kept so far.", "i don't know yet how gym went.", "how did it go?"]));
    await app.tap("gym");
    await app.tap("Yes, completed");
    await app.tap("not now");
    expect(app.open).toEqual(["Today", "Reflection"]);
    expect(app.lines()).toEqual(expect.arrayContaining(["2 of 2 promises kept today.", "that's what trusting yourself looks like."]));
  });

  it("has a kind word for a day without promises", async () => {
    const app = await reflect(day(["College", "9:00 AM", "1:00 PM", { locked: true }]));
    expect(app.lines().join(" ")).not.toMatch(/\d of \d/);
    expect(app.lines()).toEqual(expect.arrayContaining(["nothing to weigh tonight.", "nothing of your own was promised today."]));
  });

  it("doesn't put a zero in big letters", async () => {
    const app = await reflect(day(["Gym", "6:00 PM", "7:00 PM", { completed: true, outcome: "notCompleted" }]));
    expect(app.lines()).toEqual(expect.arrayContaining(["today didn't go to plan.", "that happens. pick one thing to protect tomorrow."]));
    expect(app.sees("0 of")).toBe(false);
  });

  it("asks once about something it noticed", async () => {
    const everyOtherDay = Array.from({ length: 13 }, (_, i) => `2026-12-${String(2 * i + 2).padStart(2, "0")}`);
    saved.put("forge:day_archives", everyOtherDay.map((date) => ({
      date, trustScoreAtEnd: 50, plan: day(["Gym", "6:00 PM", "7:00 PM", { completed: true, outcome: "notCompleted", missReason: "too_tired" }]),
    })));
    const app = await reflect();
    await app.waitFor("one thing i noticed");
    await app.tap("not now");
    expect(app.sees("okay. i won't bring this up again.")).toBe(true);
    await app.close();
    const again = await openForge();
    await again.tap("reflect on today");
    await again.wait(1000);
    expect(again.sees("one thing i noticed")).toBe(false);
  });
});

describe("what they say about it", () => {
  it("is kept on the phone, and that's all without the mentor", async () => {
    const app = await reflect();
    await app.type(FELT);
    await app.tap("done reflecting");
    expect(app.open).toEqual(["Today"]);
    expect(written()?.userResponse).toBe(FELT);
    expect(given.questions).toEqual([]);
  });

  it("gets a word back from the mentor", async () => {
    given.mentor("a mixed day, and an honest one.", "that sounds draining. rest now.");
    const app = await reflect();
    await app.waitFor("a mixed day, and an honest one.");
    await app.type(FELT);
    await app.tap("done reflecting");
    await app.waitFor("that sounds draining. rest now.");
    expect(given.questions[1]).toContain(FELT);
    expect(written()).toMatchObject({ userResponse: FELT, aiFollowUp: "that sounds draining. rest now." });
    await app.tap("close");
    expect(app.open).toEqual(["Today"]);
  });

  it("isn't lost when the mentor doesn't answer, and they can still leave", async () => {
    given.mentor("a mixed day.");
    const app = await reflect();
    await app.waitFor("a mixed day.");
    await app.type(FELT);
    await app.tap("done reflecting");
    await app.waitFor("got it. that's saved.");
    expect(written()?.userResponse).toBe(FELT);
    await app.tap("close");
    expect(app.open).toEqual(["Today"]);
  });

  it("is saved before the mentor is asked", async () => {
    given.mentor("a mixed day.", "rest now.");
    const app = await reflect();
    await app.waitFor("a mixed day.");
    given.slowMentor(60_000);
    await app.type(FELT);
    await app.tap("done reflecting");
    expect(written()?.userResponse).toBe(FELT);
    await app.close();
  });

  it("doesn't have to wait for the mentor to finish looking at the day", async () => {
    given.mentor("a mixed day.", "rest now.");
    given.slowMentor(3000);
    const app = await reflect();
    await app.type(FELT);
    await app.tap("done reflecting");
    await app.waitFor("rest now.");
  });

  it("never leaves the phone when they're in danger, and they're told who to call", async () => {
    given.mentor("a mixed day.", "rest now.");
    const app = await reflect();
    await app.waitFor("a mixed day.");
    await app.type("i don't want to be alive anymore");
    await app.tap("done reflecting");
    await app.waitFor("please call someone you trust or your local emergency number now.");
    expect(given.questions.join()).not.toContain("alive");
    expect(app.buttons).toContain("close");
  });

  it("is still there when they come back to it", async () => {
    given.mentor("a mixed day.", "rest now.", "a mixed day.");
    const app = await reflect();
    await app.type(FELT);
    await app.tap("done reflecting");
    await app.waitFor("rest now.");
    await app.tap("close");
    await app.tap("reflect on today");
    await app.wait(500);
    expect(app.lines()).toEqual(expect.arrayContaining([FELT, "rest now."]));
    expect(written()).toMatchObject({ userResponse: FELT, aiFollowUp: "rest now." });
  });

  it("can be nothing at all", async () => {
    const app = await reflect();
    await app.tap("skip reflection");
    expect(app.open).toEqual(["Today"]);
    expect(written()).toBeNull();
  });
});
