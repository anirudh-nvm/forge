/** Reminders on the lock screen: asked for once, true to the plan, and a tap opens the right thing. */
import { beforeEach, describe, expect, it } from "vitest";
import { given, newPhone, openForge, saved, someoneBack } from "../helpers/app";
import { day } from "../helpers/day";

const at = (h: number, m = 0, date = 28) => new Date(2026, 11, date, h, m);
const plan = () => day(["College", "9:00 AM", "1:00 PM", { locked: true }], ["Gym", "6:00 PM", "7:00 PM"]);
const REMINDERS = ["9:00 AM it's time. college starts now.", "6:00 PM it's time. gym starts now.", "7:00 PM how did it go? did you complete gym?"];
const about = (commitmentId: string, day = "2026-12-28") => ({ title: "", body: "", data: { commitmentId, day } });

beforeEach(() => newPhone(at(8)));

describe("reminders", () => {
  it("are asked for when they say the day looks good, and not before", async () => {
    someoneBack({ plan: { ...plan(), status: "draft" } });
    const app = await openForge();
    await app.wait(5000);
    expect(given.asked).toEqual([]);
    expect(given.reminders).toEqual([]);
    await app.tap("looks good");
    expect(given.asked).toEqual(["notifications"]);
    expect(given.reminders).toEqual(REMINDERS);
  });

  it("stay away when they said no, and never ask again", async () => {
    given.theyAnswer("notifications", false);
    someoneBack({ plan: { ...plan(), status: "draft" } });
    const app = await openForge();
    await app.tap("looks good");
    await app.close();
    await openForge();
    expect(given.asked).toEqual(["notifications"]);
    expect(given.reminders).toEqual([]);
  });

  it("stop for something they've answered", async () => {
    await newPhone(at(18, 0));
    someoneBack({ plan: plan() });
    const app = await openForge();
    await app.tap("begin");
    expect(given.reminders).toEqual(["7:00 PM how did it go? did you complete gym?"]);
    await app.tap("i'm done");
    await app.tap("Yes, completed");
    expect(given.reminders).toEqual([]);
  });

  it("land tonight, not tomorrow night, after midnight", async () => {
    await newPhone(at(1, 0, 29));
    someoneBack({ plan: day(["Reading", "1:30 AM", "2:00 AM"]), lastHere: "2026-12-28" });
    await openForge();
    expect(given.lit.map((r) => r.at)).toEqual([at(1, 30, 29), at(2, 0, 29)]);
  });

  it("go when they start over", async () => {
    someoneBack({ plan: plan() });
    const app = await openForge();
    expect(given.reminders).toEqual(REMINDERS);
    await app.tap("what forge knows");
    await app.tap("reset forge");
    await app.tap("reset");
    await app.waitFor("hello.");
    expect(given.reminders).toEqual([]);
  });
});

describe("tapping one", () => {
  it("opens what's starting, ready to begin", async () => {
    someoneBack({ plan: plan() });
    const app = await openForge();
    const [, atSix] = given.lit;
    await app.wait(10 * 60 * 60_000);
    await app.tapReminder(atSix);
    expect(app.open).toEqual(["Today", "Commitment"]);
    expect(app.lines()).toEqual(expect.arrayContaining(["it's time.", "gym", "begin"]));
  });

  it("asks how it went, right away", async () => {
    await newPhone(at(19, 5));
    someoneBack({ plan: plan() });
    const app = await openForge();
    await app.tapReminder(about("gym"));
    expect(app.open).toEqual(["Today", "Session"]);
    expect(app.sees("did you keep this promise?")).toBe(true);
  });

  it("works when it's what opened the app, once", async () => {
    await newPhone(at(19, 5));
    someoneBack({ plan: plan() });
    given.openedFrom("gym");
    const app = await openForge();
    expect(app.sees("did you keep this promise?")).toBe(true);
    await app.close();
    const again = await openForge();
    expect(again.open).toEqual(["Today"]);
  });

  it("shows how it went when they've already said", async () => {
    await newPhone(at(19, 5));
    someoneBack({ plan: day(["Gym", "6:00 PM", "7:00 PM", { completed: true, outcome: "completed" }]) });
    const app = await openForge();
    await app.tapReminder(about("gym"));
    expect(app.sees("you kept this promise.")).toBe(true);
    expect(saved.get<{ history: unknown[] }>("forge:trust_score")?.history ?? []).toEqual([]);
  });

  it("does nothing for a promise that's gone", async () => {
    someoneBack({ plan: plan() });
    const app = await openForge();
    await app.tapReminder(about("run"));
    await app.tapReminder(about("gym", "2026-12-27"));
    await app.tapReminder({ title: "", body: "", data: {} });
    expect(app.open).toEqual(["Today"]);
  });

  it("comes back to where they were", async () => {
    await newPhone(at(18, 0));
    someoneBack({ plan: plan() });
    const app = await openForge();
    await app.tap("talk to forge");
    await app.type("move dinner");
    await app.tapReminder(about("gym"));
    expect(app.sees("it's time.")).toBe(true);
    await app.back();
    expect(app.open).toEqual(["Today", "Talk"]);
    expect(app.sees("move dinner")).toBe(true);
  });
});
