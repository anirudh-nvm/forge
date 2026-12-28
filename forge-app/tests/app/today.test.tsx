/** The day itself: the plan, what's on now, and answering for it. */
import { beforeEach, describe, expect, it } from "vitest";
import { given, newPhone, openForge, saved, someoneBack } from "../helpers/app";
import { day } from "../helpers/day";
import type { TodayPlan } from "../../src/types/todayPlan";

const at = (h: number, m = 0) => new Date(2026, 11, 28, h, m);
const inPlan = (id: string) => saved.get<TodayPlan>("forge:today_plan")!.commitments.find((c) => c.id === id)!;
const college = ["College", "9:00 AM", "1:00 PM", { locked: true }] as const;
const gym = ["Gym", "6:00 PM", "7:00 PM"] as const;
const typical = () => day([...college], ["DSA Practice", "3:00 PM", "4:30 PM", { label: "Dsa graphs" }], [...gym]);

beforeEach(() => newPhone(at(8)));

describe("the greeting", () => {
  it("follows the day, however long forge has been open", async () => {
    someoneBack({ plan: typical() });
    const app = await openForge();
    expect(app.sees("good morning, ani.")).toBe(true);
    await app.leaveUntil(at(14));
    expect(app.sees("good afternoon, ani.")).toBe(true);
    await app.leaveUntil(at(18, 30));
    expect(app.sees("good evening, ani.")).toBe(true);
  });

  it("does so while they still haven't planned, too", async () => {
    someoneBack({});
    const app = await openForge();
    await app.waitFor("good morning, ani.");
    await app.leaveUntil(at(18, 30));
    await app.waitFor("good evening, ani.");
  });
});

describe("a new plan", () => {
  it("shows the whole day, and nothing begins until they say it looks good", async () => {
    await newPhone(at(9, 30));
    someoneBack({ plan: { ...typical(), status: "draft" } });
    const app = await openForge();
    expect(app.lines()).toEqual([
      "good morning, ani.", "today's promises", "you're in college. 3h 30m left.",
      "college", "9:00 am, 4 hours", "dsa graphs", "3:00 pm, 1h 30m", "gym", "6:00 pm, 1 hour",
      "what forge knows", "invite code", "looks good", "adjust today",
    ]);

    await app.tap("looks good");
    expect(app.sees("it's time.")).toBe(true);
    expect(app.buttons).toContain("begin");
    expect(app.buttons).not.toContain("looks good");
  });

  it("says one thing about it: how it fits together, when there's something to say", async () => {
    await newPhone(at(9, 30));
    const rested = day([...college], ["DSA Practice", "3:00 PM", "4:30 PM", { label: "Dsa graphs", placementReasons: ["after_recovery"] }]);
    someoneBack({ plan: { ...rested, status: "draft" } });
    const app = await openForge();
    expect(app.lines().slice(0, 4)).toEqual(["good morning, ani.", "today's promises", "first a break, then dsa graphs, so you're not running on empty.", "college"]);
  });

  it("can be changed before they say so", async () => {
    someoneBack({ plan: { ...typical(), status: "draft" } });
    const app = await openForge();
    await app.tap("adjust today");
    expect(app.open).toEqual(["Today", "Talk"]);
  });

  it("only speaks of promises when there are some", async () => {
    someoneBack({ plan: { ...day([...college]), status: "draft" } });
    const app = await openForge();
    expect(app.sees("today's promises")).toBe(false);
    expect(app.count("today")).toBe(1);
  });

  it("gives everything its own row, even two with the same name", async () => {
    someoneBack({ plan: day(["Meeting", "10:00 AM", "11:00 AM", { id: "m1", locked: true }], ["Meeting", "3:00 PM", "4:00 PM", { id: "m2", locked: true }]) });
    const app = await openForge();
    expect(app.sees("10:00 am, 1 hour")).toBe(true);
    expect(app.sees("3:00 pm, 1 hour")).toBe(true);
  });

  it("says what didn't fit, and why", async () => {
    const unscheduled = [{ title: "Reading", reason: "no room left before bed." }, { title: "Reading", reason: "too long for what's left." }];
    someoneBack({ plan: { ...typical(), status: "draft", unscheduled } });
    const app = await openForge();
    expect(app.lines()).toEqual(expect.arrayContaining(["not today", "no room left before bed.", "too long for what's left."]));
  });

  it("says why something is where it is, in the same words each time", async () => {
    someoneBack({ plan: { ...day(["Reading", "9:30 PM", "10:00 PM", { placementReasons: ["before_bedtime"] }]), status: "draft" } });
    const first = await openForge();
    const lines = first.lines();
    expect(lines).toEqual(expect.arrayContaining(["reading goes before bed, as you asked.", "before bed, as you asked"]));
    for (let i = 0; i < 5; i++) {
      await first.close();
      expect((await openForge()).lines()).toEqual(lines);
    }
  });

  it("warns about two things at once", async () => {
    someoneBack({ plan: day(["Class", "5:00 PM", "6:30 PM", { locked: true }], [...gym]) });
    expect((await openForge()).sees("class overlaps gym from 6:00 pm to 6:30 pm")).toBe(true);
  });
});

describe("while something is on", () => {
  it("shows only that, with a clock that ticks", async () => {
    await newPhone(at(18, 0));
    someoneBack({ plan: typical() });
    const app = await openForge();
    expect(app.lines()).toEqual(expect.arrayContaining(["it's time.", "gym", "1:00:00", "until 7:00 pm", "begin"]));
    expect(app.sees("dsa")).toBe(false);
    await app.wait(1000);
    expect(app.sees("59:59")).toBe(true);
  });

  it("can show the rest of the day, until the next thing begins", async () => {
    await newPhone(at(15, 0));
    someoneBack({ plan: day(["Reading", "3:00 PM", "4:00 PM"], ["Gym", "4:00 PM", "5:00 PM"]) });
    const app = await openForge();
    await app.tap("view today's schedule");
    expect(app.sees("it's time.")).toBe(false);
    expect(app.lines()).toEqual(expect.arrayContaining(["you're in reading. 1 hour left.", "gym", "begin"]));
    await app.wait(60 * 60_000);
    expect(app.lines()).toEqual(expect.arrayContaining(["it's time.", "gym", "until 5:00 pm"]));
  });

  it("goes from begin to done and back to one Today", async () => {
    await newPhone(at(18, 0));
    someoneBack({ plan: typical() });
    const app = await openForge();
    await app.tap("begin");
    expect(app.open).toEqual(["Today", "Session"]);
    expect(app.sees("forget everything else.")).toBe(true);
    await app.wait(30 * 60_000);
    await app.tap("i'm done");
    expect(app.lines()).toEqual(["gym, 1 hour", "did you keep this promise?", "Yes, completed", "Mostly", "Not really", "not done yet"]);
    await app.tap("Yes, completed");
    // Asked where they already are, not in a box on top of it.
    expect(app.lines()).toEqual(["you kept this promise.", "how was it?", "tiring", "productive", "need a break", "fine", "great", "not now"]);
    await app.tap("great");
    expect(app.sees("got it. we'll keep that in mind.")).toBe(true);
    expect(app.buttons).toEqual([]);
    await app.wait(1500);
    expect(app.open).toEqual(["Today"]);
    expect(await app.back()).toBe(false);
    expect(inPlan("gym")).toMatchObject({ completed: true, outcome: "completed" });
    expect(saved.get("forge:feelings")).toEqual([{ date: "2026-12-28", checkIns: ["great"] }]);
  });

  it("never makes them say how it was", async () => {
    await newPhone(at(18, 0));
    someoneBack({ plan: typical() });
    const app = await openForge();
    await app.tap("begin");
    await app.tap("i'm done");
    await app.tap("Mostly");
    await app.tap("not now");
    expect(app.open).toEqual(["Today"]);
    expect(saved.get("forge:feelings")).toBeNull();
  });

  it("asks what got in the way when it wasn't kept, not how it was", async () => {
    await newPhone(at(18, 0));
    someoneBack({ plan: typical() });
    const app = await openForge();
    await app.tap("begin");
    await app.tap("skip this one");
    expect(app.lines()).toEqual([
      "you let this one go.", "what got in the way?",
      "ran out of time", "something came up", "too tired", "the plan didn't fit", "forgot", "not important anymore", "not now",
    ]);
    await app.tap("too tired");
    expect(app.lines()).toEqual(["you let this one go.", "noted. i'll watch whether this time of day works for it.", "move on"]);
    await app.tap("move on");
    expect(app.open).toEqual(["Today"]);
    expect(inPlan("gym")).toMatchObject({ outcome: "skipped", missReason: "too_tired" });
  });

  it("never makes them say what got in the way", async () => {
    await newPhone(at(18, 0));
    someoneBack({ plan: typical() });
    const app = await openForge();
    await app.tap("begin");
    await app.tap("i'm done");
    await app.tap("Not really");
    expect(app.sees("this promise wasn't kept.")).toBe(true);
    await app.tap("not now");
    expect(app.open).toEqual(["Today"]);
    expect(inPlan("gym")).toMatchObject({ completed: true, outcome: "notCompleted" });
    expect(inPlan("gym").missReason).toBeUndefined();
  });

  it("gives more time when there's room, and moves the reminder with it", async () => {
    await newPhone(at(18, 0));
    someoneBack({ plan: typical() });
    const app = await openForge();
    await app.tap("begin");
    await app.tap("need more time");
    await app.tap("15 minutes");
    expect(app.sees("15 more minutes. until 7:15 pm.")).toBe(true);
    expect(app.sees("now, until 7:15 pm")).toBe(true);
    expect(given.reminders).toEqual(["7:15 PM how did it go? did you complete gym?"]);
  });

  it("carries on with one already begun", async () => {
    await newPhone(at(18, 0));
    someoneBack({ plan: typical() });
    const app = await openForge();
    await app.tap("begin");
    await app.back();
    expect(app.buttons).toContain("continue");
    await app.close();
    const again = await openForge();
    await again.tap("continue");
    expect(again.open).toEqual(["Today", "Session"]);
    expect(again.sees("1:00:00")).toBe(true);
  });
});

describe("a promise whose time has passed", () => {
  it("can still be answered, from the day", async () => {
    await newPhone(at(20, 0));
    someoneBack({ plan: typical() });
    const app = await openForge();
    expect(app.sees("how did dsa graphs go?")).toBe(true);
    expect(app.count("how did it go?")).toBe(2); // dsa and gym, not college
    await app.tap("gym");
    expect(app.open).toEqual(["Today", "Session"]);
    expect(app.sees("did you keep this promise?")).toBe(true);
    await app.tap("Not really");
    await app.tap("forgot");
    await app.tap("move on");
    expect(app.open).toEqual(["Today"]);
    expect(app.count("how did it go?")).toBe(1);
    expect(inPlan("gym")).toMatchObject({ completed: true, outcome: "notCompleted", missReason: "forgot" });
  });

  it("doesn't offer more time for something long over", async () => {
    await newPhone(at(20, 0));
    someoneBack({ plan: typical() });
    const app = await openForge();
    await app.tap("gym");
    expect(app.buttons).not.toContain("need more time");
    expect(app.buttons).not.toContain("skip this one");
  });

  it("asks when the time runs out while they're in it", async () => {
    await newPhone(at(18, 30));
    someoneBack({ plan: typical() });
    const app = await openForge();
    await app.tap("begin");
    await app.wait(30 * 60_000);
    expect(app.sees("did you keep this promise?")).toBe(true);
    expect(app.buttons).toContain("need more time");
  });

  it("says out loud what the ring shows", async () => {
    await newPhone(at(20, 0));
    someoneBack({ plan: day(["Reading", "3:00 PM", "4:00 PM", { completed: true, outcome: "completed" }], [...gym]) });
    const app = await openForge();
    expect(app.buttons).toEqual(expect.arrayContaining(["reading, 3:00 pm, 1 hour, you kept this promise.", "gym, 6:00 pm, 1 hour, how did it go?"]));
  });

  it("lets them look back once everything is answered or over", async () => {
    await newPhone(at(20, 0));
    someoneBack({ plan: typical() });
    expect((await openForge()).buttons).toContain("reflect on today");
  });
});

describe("looking at a promise", () => {
  it("says when it starts, why it's there, and nothing about how the planner works", async () => {
    await newPhone(at(14, 0));
    const plan = day(["DSA Practice", "3:00 PM", "4:30 PM", { label: "Dsa graphs", placementReasons: ["after_recovery"] }], [...gym]);
    someoneBack({ plan, lifeDirection: "interview ready" });
    const app = await openForge();
    await app.tap("dsa graphs");
    expect(app.lines()).toEqual(expect.arrayContaining(["dsa graphs", "3:00 pm, 1h 30m", "starts in 1 hour.", "becoming interview ready", "after a break"]));
    expect(app.lines().join(" ")).not.toMatch(/confidence|%|score|existing/i);
    const lines = app.lines();
    for (let i = 0; i < 5; i++) {
      await app.back();
      await app.tap("dsa graphs");
      expect(app.lines()).toEqual(lines);
    }
  });

  it("keeps quiet for someone who asked for quiet", async () => {
    const encouragement = /proof you're|showing up|futures are built|time to grow/;
    someoneBack({ plan: typical(), personality: "quiet" });
    const quiet = await openForge();
    await quiet.tap("college");
    expect(quiet.lines().join(" ")).not.toMatch(encouragement);
    await quiet.close();
    someoneBack({ plan: typical(), personality: "mentor" });
    const app = await openForge();
    await app.tap("college");
    expect(app.lines().join(" ")).toMatch(encouragement);
  });

  it("can be begun when it starts while they're looking at it", async () => {
    await newPhone(at(17, 59));
    someoneBack({ plan: typical() });
    const app = await openForge();
    await app.tap("gym");
    expect(app.sees("starts in 1 minute.")).toBe(true);
    await app.wait(60_000);
    expect(app.sees("it's time.")).toBe(true);
    await app.tap("begin");
    expect(app.sees("forget everything else.")).toBe(true);
  });

  it("says how it went once they've answered", async () => {
    await newPhone(at(20, 0));
    someoneBack({ plan: day(["Gym", "6:00 PM", "7:00 PM", { completed: true, outcome: "skipped" }]) });
    const app = await openForge();
    await app.tap("gym");
    expect(app.sees("you let this one go.")).toBe(true);
    expect(app.buttons).toEqual(["back"]);
  });
});

describe("an open day", () => {
  it("leaves room to plan something later", async () => {
    someoneBack({ plan: day() });
    const app = await openForge();
    expect(app.sees("today is open.")).toBe(true);
    await app.tap("plan something for later");
    expect(app.open).toEqual(["Today", "Talk"]);
  });
});
