/** Planning around what's already on their calendar, for those who want that. */
import { beforeEach, describe, expect, it } from "vitest";
import { given, newPhone, openForge, saved, someoneBack, type App } from "../helpers/app";
import type { TodayPlan } from "../../src/types/todayPlan";

const at = (h: number, m = 0, date = 28) => new Date(2026, 11, date, h, m); // 28 December 2026 is a Monday
const event = (title: string, from: Date, to: Date, more = {}) => ({ id: `${title} ${from.toISOString()}`, title, startDate: from.toISOString(), endDate: to.toISOString(), ...more });
const meetings = () => given.events(event("Standup", at(10), at(10, 15)), event("Design review", at(15), at(16)));

beforeEach(async () => {
  await newPhone(at(8));
  someoneBack({ lifeDirection: "interview ready" });
});

/** Opens Forge, up to where they talk about their day. */
async function ready(): Promise<App> {
  const app = await openForge();
  await app.waitFor("how are you feeling today?");
  await app.tap("good");
  await app.waitFor("walk me through");
  return app;
}
async function planDay(app: App, words: string): Promise<void> {
  await app.type(words);
  await app.tap("send");
  await app.waitFor("looks good");
}
const planned = () => (saved.get<TodayPlan>("forge:today_plan")?.commitments ?? []).map((c) => `${c.label ?? c.title} ${c.startTime} – ${c.endTime}`);

describe("using their calendar", () => {
  it("is offered, and the phone only asks once they tap", async () => {
    meetings();
    const app = await ready();
    expect(given.asked).toEqual([]);
    expect(app.sees("standup")).toBe(false);

    await app.tap("use my calendar");
    expect(given.asked).toEqual(["calendar"]);
    await app.waitFor("your calendar has standup at 10:00 am and design review at 3:00 pm.");
    expect(app.buttons).not.toContain("use my calendar");

    await planDay(app, "gym at 6pm, 2 hours of dsa");
    expect(planned()).toEqual(["Standup 10:00 AM – 10:15 AM", "DSA Practice 10:30 AM – 12:30 PM", "Design review 3:00 PM – 4:00 PM", "Gym 6:00 PM – 7:00 PM"]);
  });

  it("isn't needed, and isn't asked about again", async () => {
    meetings();
    given.theyAnswer("calendar", false);
    const app = await ready();
    await app.tap("use my calendar");
    await app.waitFor("okay, without it then.");
    expect(app.buttons).not.toContain("use my calendar");
    await app.close();

    const again = await ready();
    expect(again.buttons).not.toContain("use my calendar");
    await planDay(again, "gym at 6pm");
    expect(planned()).toEqual(["Gym 6:00 PM – 7:00 PM"]);
  });

  it("happens by itself from then on", async () => {
    meetings();
    given.alreadyAllowed("calendar");
    const app = await ready();
    expect(app.sees("your calendar has standup at 10:00 am and design review at 3:00 pm. walk me through the rest of today.")).toBe(true);
    expect(app.buttons).not.toContain("use my calendar");
  });

  it("says so when there's nothing on it", async () => {
    const app = await ready();
    await app.tap("use my calendar");
    await app.waitFor("okay. there's nothing on it for today.");
  });

  it("is offered until they start talking", async () => {
    const app = await ready();
    expect(app.buttons).toContain("use my calendar");
    await app.type("not sure yet");
    await app.tap("send");
    await app.waitFor("what do you need to get done today?");
    expect(app.buttons).not.toContain("use my calendar");
  });
});

describe("what counts as on it", () => {
  const asSaid = async () => (await ready()).lines().find((line) => line.includes("your calendar has"));
  beforeEach(() => given.alreadyAllowed("calendar"));

  it("is what takes their time today, once", async () => {
    given.events(
      event("Standup", at(10), at(10, 15)),
      event("Standup", at(10), at(10, 15), { id: "the same one, from another calendar" }),
      event("Rahul's birthday", at(0), at(0, 0, 29), { allDay: true }),
      event("Goa trip", at(9, 0, 27), at(20, 0, 30)),
      event("Old sync", at(11), at(12), { status: "canceled" }),
      event("Focus time", at(12), at(13), { availability: "free" }),
      event("Yesterday's call", at(10, 0, 27), at(11, 0, 27)),
      event("Tomorrow's call", at(10, 0, 29), at(11, 0, 29)),
      event("Breakfast", at(6), at(7)),
      event("Reminder", at(14), at(14)),
      event("Late flight", at(1, 0, 29), at(3, 0, 29))
    );
    expect(await asSaid()).toMatch(/^your calendar has standup at 10:00 am and late flight at 1:00 am\. /);
  });

  it("is kept short when there's a lot", async () => {
    given.events(...[9, 10, 11, 12, 14, 15].map((h, i) => event(`Call ${i + 1}`, at(h), at(h, 30))));
    expect(await asSaid()).toMatch(/^your calendar has call 1 at 9:00 am, call 2 at 10:00 am, call 3 at 11:00 am and 3 more\. /);
  });
});

describe("on the day", () => {
  it("stays where it is, and the phone's own calendar does the reminding", async () => {
    meetings();
    given.alreadyAllowed("calendar");
    const app = await ready();
    await planDay(app, "gym at 6pm");
    await app.tap("looks good");
    await app.wait(100);
    expect(given.reminders).toEqual(["6:00 PM it's time. gym starts now.", "7:00 PM how did it go? did you complete gym?"]);

    await app.tap("talk to forge");
    await app.type("move the design review to 5pm");
    await app.tap("send");
    await app.waitFor("design review is on your calendar, so i can't change it here.");
  });
});
