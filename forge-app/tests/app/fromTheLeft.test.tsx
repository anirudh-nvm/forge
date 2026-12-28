/** Everything Forge says starts on the left, as in any other app. Only a filled button has its words in the middle. */
import { beforeEach, describe, expect, it } from "vitest";
import { newPhone, openForge, saved, someoneBack, type App } from "../helpers/app";
import { day } from "../helpers/day";
import type { Commitment } from "../../src/types/commitment";

const at = (h: number, m = 0) => new Date(2026, 11, 28, h, m);
const kept: Partial<Commitment> = { completed: true, outcome: "completed" };

beforeEach(() => newPhone(at(9)));

/** What sits in the middle. The rest starts on the left, with some room before it. */
function inTheMiddle(app: App): string[] {
  expect(app.closerThan(20)).toEqual([]);
  return app.centred;
}

describe("on the way in", () => {
  it("is so for the first hello, every question and what forge says it is", async () => {
    const app = await openForge();
    const next = async (label: string, then: string) => {
      await app.tap(label);
      await app.waitFor(then);
      await app.wait(1200); // for it to fade in
    };
    await app.waitFor("let's begin");
    expect(inTheMiddle(app)).toEqual(["let's begin"]);
    await next("let's begin", "do you have an invite code?");
    expect(inTheMiddle(app)).toEqual(["continue"]);
    await next("not now", "what's your name?");
    expect(inTheMiddle(app)).toEqual(["continue"]);
    await app.type("Ani");
    await next("continue", "where you are right now?");
    expect(inTheMiddle(app)).toEqual([]);
    await next("student", "who are you trying to become?");
    expect(inTheMiddle(app)).toEqual(["continue"]);
    await app.tap("interview ready");
    await next("continue", "protect time for?");
    expect(inTheMiddle(app)).toEqual(["continue"]);
    await app.tap("my health");
    await app.tap("my studies");
    await next("continue", "remind you when a promise is near?");
    expect(inTheMiddle(app)).toEqual([]);
    await next("mentor", "forge is the voice");
    expect(inTheMiddle(app)).toEqual(["continue"]);
  });
});

describe("through the day", () => {
  it("is so for the day, and for the one thing that's on", async () => {
    someoneBack({ plan: day(["Dentist", "10:00 AM", "11:00 AM"], ["Gym", "6:00 PM", "7:00 PM"]) });
    const app = await openForge();
    expect(inTheMiddle(app)).toEqual(["talk to forge"]);
    await app.leaveUntil(at(10, 5));
    expect(app.lines()).toContain("55:00");
    expect(inTheMiddle(app)).toEqual(["talk to forge", "begin"]);
    await app.tap("begin");
    expect(inTheMiddle(app)).toEqual(["i'm done", "need more time"]);
  });

  it("is so for how it went, however they answer", async () => {
    someoneBack({ plan: day(["Dentist", "8:00 AM", "8:50 AM"], ["Gym", "6:00 PM", "7:00 PM"]) });
    const app = await openForge();
    await app.tap("dentist");
    expect(app.lines()).toContain("did you keep this promise?");
    expect(inTheMiddle(app)).toEqual([]);
    await app.tap("need more time");
    expect(app.lines()).toContain("how much more?");
    expect(inTheMiddle(app)).toEqual([]);
    await app.tap("never mind");
    await app.tap("Not really");
    expect(app.lines()).toContain("what got in the way?");
    expect(inTheMiddle(app)).toEqual([]);
    await app.tap("too tired");
    expect(inTheMiddle(app)).toEqual(["move on"]);
  });

  it("is so for a promise that's still to come", async () => {
    someoneBack({ plan: day(["Gym", "6:00 PM", "7:00 PM"]) });
    const app = await openForge();
    await app.tap("gym");
    expect(app.lines()).toContain("starts in 9 hours.");
    expect(inTheMiddle(app)).toEqual([]);
  });
});

describe("looking back", () => {
  it("is so for the day, the week and what forge knows", async () => {
    await newPhone(at(21));
    someoneBack({ plan: day(["Gym", "6:00 PM", "7:00 PM", kept]) });
    saved.put("forge:weekly_letters", [{ weekEnding: "2026-12-27", createdAt: "2026-12-28T03:00:00.000Z", text: "ani,\n\nsee you tomorrow." }]);
    const app = await openForge();
    expect(inTheMiddle(app)).toEqual(["talk to forge", "reflect on today"]);
    await app.tap("reflect on today");
    expect(inTheMiddle(app)).toEqual([]);
    await app.type("good day.");
    expect(inTheMiddle(app)).toEqual(["done reflecting"]);
    await app.back();
    await app.tap("a letter from this week");
    await app.waitFor("see you tomorrow.");
    expect(inTheMiddle(app)).toEqual(["close"]);
    await app.tap("close");
    await app.tap("what forge knows");
    expect(inTheMiddle(app)).toEqual(["done"]);
  });
});

describe("while talking", () => {
  it("is so for the talk that opens the day, and its quick answers", async () => {
    someoneBack({ lifeDirection: "interview ready" });
    const app = await openForge();
    await app.waitFor("how are you feeling today?");
    expect(app.buttons).toContain("good");
    expect(inTheMiddle(app)).toEqual([]);
    await app.tap("good");
    await app.waitFor("use my calendar");
    expect(inTheMiddle(app)).toEqual([]);
  });

  it("is so for a change to the day", async () => {
    someoneBack({ plan: day(["Gym", "6:00 PM", "7:00 PM"]) });
    const app = await openForge();
    await app.tap("talk to forge");
    await app.type("move gym to 7");
    await app.tap("send");
    await app.waitFor("update today");
    expect(inTheMiddle(app)).toEqual(["close", "update today"]);
  });
});
