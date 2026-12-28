/** The conversation that opens a day: a few questions, then their day in their own words. */
import { beforeEach, describe, expect, it } from "vitest";
import { given, newPhone, openForge, saved, someoneBack, type App } from "../helpers/app";
import { day } from "../helpers/day";
import type { DayArchive } from "../../src/engine/LifecycleEngine";
import type { TodayPlan } from "../../src/types/todayPlan";
import { parseTimeToMinutes } from "../../src/utils/timeUtils";

const at = (h: number, m = 0, date = 28) => new Date(2026, 11, date, h, m); // 28 December 2026 is a Monday
const BECOMING = "interview ready";

beforeEach(() => newPhone(at(8)));

/** Opens Forge and says how they feel, up to whatever comes next. */
async function arrive(feeling = "good", question = "how are you feeling today?"): Promise<App> {
  const app = await openForge();
  await app.waitFor(question);
  await app.tap(feeling);
  return app;
}
async function say(app: App, words: string): Promise<void> {
  await app.type(words);
  await app.tap("send");
}
const planned = () => (saved.get<TodayPlan>("forge:today_plan")?.commitments ?? []).map((c) => `${c.label ?? c.title} ${c.startTime}`);

describe("planning a day", () => {
  it("asks how they are, hears their day, and opens today on it with no way back", async () => {
    someoneBack({ lifeDirection: BECOMING });
    const app = await arrive();
    await app.waitFor("walk me through today.");
    await say(app, "college 10am to 1pm, gym at 6pm");
    await app.waitFor("alright. here's how it fits.");
    await app.waitFor("looks good");
    expect(planned()).toEqual(["College 10:00 AM", "Gym 6:00 PM"]);
    expect(app.open).toEqual(["Today"]);
    expect(await app.back()).toBe(false);
  });

  it("says so when it's all for another day", async () => {
    someoneBack({ lifeDirection: BECOMING });
    const app = await arrive();
    await app.waitFor("walk me through today.");
    await say(app, "dentist tomorrow");
    await app.waitFor("i plan one day at a time, so i left out what's for another day.");
    expect(app.sees("dentist: you said tomorrow.")).toBe(true);
    expect(planned()).toEqual([]);
  });

  it("asks one thing at a time, and only while it's waiting for the answer", async () => {
    someoneBack({ lifeDirection: BECOMING });
    const app = await arrive();
    expect(app.buttons).not.toContain("good");
    await app.waitFor("walk me through today.");
    expect(app.count("good")).toBe(1);
  });

  it("asks what's on when their words hold nothing to plan, and puts the two together", async () => {
    someoneBack({ lifeDirection: BECOMING });
    const app = await arrive();
    await app.waitFor("walk me through today.");
    await say(app, "hmm not sure yet");
    await app.waitFor("what do you need to get done today?");
    expect(app.open).toEqual(["Conversation"]);
    expect(planned()).toEqual([]);
    await say(app, "gym at 6pm");
    await app.waitFor("looks good");
    expect(planned()).toEqual(["Gym 6:00 PM"]);
  });

  it("says why when nothing fits any more", async () => {
    await newPhone(at(23, 30));
    someoneBack({ lifeDirection: BECOMING });
    const app = await arrive();
    await app.waitFor("walk me through today.");
    await say(app, "5 hours of dsa");
    await app.waitFor("i couldn't fit that in today.");
    expect(app.open).toEqual(["Conversation"]);
  });
});

describe("what it asks first", () => {
  it("starts from how yesterday felt", async () => {
    someoneBack({ lifeDirection: BECOMING });
    saved.put("forge:feelings", [{ date: "2026-12-27", energy: "tired", checkIns: ["tiring"] }]);
    const app = await arrive("okay", "feeling any better today?");
    await app.waitFor("yesterday felt pretty heavy.");
    await app.waitFor("walk me through today.");
    expect(saved.get("forge:feelings")).toEqual([
      { date: "2026-12-27", energy: "tired", checkIns: ["tiring"] },
      { date: "2026-12-28", energy: "neutral", checkIns: [] },
    ]);
  });

  it("asks who they're becoming, in their own words, once", async () => {
    someoneBack();
    const app = await arrive();
    await app.waitFor("who are you trying to become right now?");
    await say(app, "a better dad.");
    await app.waitFor("got it. i'll connect your days to becoming a better dad.");
    await app.waitFor("walk me through today.");
    expect(saved.get("forge:identity")).toEqual({ lifeDirections: [{ title: "a better dad" }] });
    await app.close();

    const again = await arrive("good", "how are you feeling today?");
    await again.waitFor("walk me through today.");
    expect(again.sees("who are you trying to become")).toBe(false);
  });

  it("offers a direction that suits where they are, and leaves it for a week after \"not now\"", async () => {
    someoneBack();
    saved.put("forge:user_profile", { lifeSeason: "student" });
    const app = await arrive();
    await app.waitFor("who are you trying to become right now?");
    expect(app.buttons).toContain("consistent with my studies");
    await app.tap("not now");
    await app.waitFor("walk me through today.");
    await app.close();

    const again = await arrive();
    await again.waitFor("walk me through today.");
    await again.close();

    await newPhoneLater(8);
    const later = await arrive();
    await later.waitFor("who are you trying to become right now?");
  });

  it("answers someone in danger, and asks them nothing more", async () => {
    someoneBack();
    saved.put("forge:carry_over", [{ title: "Gym", minutes: 60, fromDate: "2026-12-27" }]);
    const app = await arrive();
    await app.waitFor("who are you trying to become right now?");
    await say(app, "i want to die");
    await app.waitFor("you shouldn't be alone with this");
    await app.wait(10_000);
    expect(app.sees("gym")).toBe(false);
    expect(app.buttons).not.toContain("not now");
    expect(saved.get("forge:identity")).toBeNull();
    // They can still talk.
    await say(app, "i don't know what to do");
    await app.waitFor("i'm still here");
  });
});

/** The same phone, this many days on. */
async function newPhoneLater(days: number): Promise<void> {
  const { vi } = await import("vitest");
  vi.setSystemTime(at(8, 0, 28 + days));
  saved.putText("forge:last_active_date", `2027-01-${String(days - 3).padStart(2, "0")}`);
}

describe("what's left from before", () => {
  const owed = (fromDate: string) => [{ title: "DSA Practice", label: "Dsa graphs", minutes: 120, fromDate }];

  it("offers yesterday's unkept promise back, and plans it only if they say so", async () => {
    someoneBack({ lifeDirection: BECOMING });
    saved.put("forge:carry_over", owed("2026-12-27"));
    const app = await arrive();
    await app.waitFor("yesterday's dsa graphs (2h) didn't happen. want to carry it into today?");
    await app.tap("carry it over");
    await app.waitFor("walk me through the rest of today.");
    await say(app, "gym at 6pm");
    await app.waitFor("looks good");
    expect(planned().map((p) => p.replace(/ \d.*/, ""))).toEqual(expect.arrayContaining(["Dsa graphs", "Gym"]));
    expect(saved.get("forge:carry_over")).toBeNull();
  });

  it("lets it go when they say so", async () => {
    someoneBack({ lifeDirection: BECOMING });
    saved.put("forge:carry_over", owed("2026-12-27"));
    const app = await arrive();
    await app.waitFor("want to carry it into today?");
    await app.tap("let it go");
    await app.waitFor("walk me through today.");
    await say(app, "gym at 6pm");
    await app.waitFor("looks good");
    expect(planned()).toEqual(["Gym 6:00 PM"]);
    expect(saved.get("forge:carry_over")).toBeNull();
  });

  it("still knows about it if they leave before planning", async () => {
    someoneBack({ lifeDirection: BECOMING });
    saved.put("forge:carry_over", owed("2026-12-27"));
    const app = await arrive();
    await app.waitFor("want to carry it into today?");
    await app.tap("carry it over");
    await app.close();
    const again = await arrive();
    await again.waitFor("want to carry it into today?");
  });

  it("says which day it was when it wasn't yesterday", async () => {
    someoneBack({ lifeDirection: BECOMING });
    saved.put("forge:carry_over", owed("2026-12-25"));
    const app = await arrive();
    await app.waitFor("friday's dsa graphs (2h) didn't happen.");
  });
});

describe("late at night", () => {
  const lastNight = day(["Gym", "6:00 PM", "7:00 PM"]);

  it("plans for after they sleep, from when they wake up, and closes the day that's ending", async () => {
    await newPhone(at(1, 30, 29));
    someoneBack({ lifeDirection: BECOMING, lastHere: "2026-12-28" });
    saved.put("forge:today_plan", null);
    const app = await arrive();
    await app.waitFor("it's 1:30 am. planning for after you sleep?");
    await app.tap("after i sleep");
    await app.waitFor("what time do you usually wake up?");
    await app.tap("8:00 am");
    await app.waitFor("okay. we'll start at 8:00 am.");
    await app.waitFor("walk me through the day, from when you wake up.");
    await say(app, "2 hours of dsa");
    await app.waitFor("looks good");
    const [first] = saved.get<TodayPlan>("forge:today_plan")!.commitments;
    expect(parseTimeToMinutes(first.startTime)).toBeGreaterThanOrEqual(8 * 60);
    expect(saved.text("forge:last_active_date")).toBe("2026-12-29");
    expect(saved.get("forge:wake_minutes")).toBe(480);
  });

  it("offers back what the ending day still owes", async () => {
    await newPhone(at(1, 30, 29));
    // Opened again the next day, with yesterday's plan still there.
    someoneBack({ lifeDirection: BECOMING, plan: lastNight, lastHere: "2026-12-27" });
    saved.put("forge:wake_minutes", 480);
    const app = await arrive();
    await app.waitFor("planning for after you sleep?");
    await app.tap("after i sleep");
    await app.waitFor("gym (1h) didn't happen.");
  });

  it("plans the rest of tonight for someone still going", async () => {
    await newPhone(at(1, 30, 29));
    someoneBack({ lifeDirection: BECOMING, lastHere: "2026-12-28" });
    const app = await arrive();
    await app.waitFor("planning for after you sleep?");
    await app.tap("i'm still going");
    await app.waitFor("okay, the rest of tonight then.");
    await app.waitFor("walk me through today.");
  });

  it("doesn't take getting up early for not having slept", async () => {
    await newPhone(at(6, 30));
    someoneBack({ lifeDirection: BECOMING });
    const app = await arrive();
    await app.waitFor("walk me through today.");
    expect(app.sees("after you sleep")).toBe(false);
  });
});

describe("what it says before they start", () => {
  const kept = (date: string): DayArchive => ({
    date,
    plan: day(["Gym", "6:00 PM", "7:00 PM", { completed: true, outcome: "completed" }]),
    trustScoreAtEnd: 60,
  });
  const lastWeek = ["2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"].map(kept);

  it("says what it noticed, until they start talking", async () => {
    someoneBack({ lifeDirection: BECOMING });
    saved.put("forge:day_archives", lastWeek);
    const app = await arrive();
    await app.waitFor("walk me through today.");
    await app.waitFor("you almost always keep gym: 4 of 4.");
    await say(app, "hmm");
    expect(app.sees("you almost always keep gym")).toBe(false);
  });

  it("speaks as their older self at most once a week", async () => {
    const events = Array.from({ length: 10 }, (_, i) => ({
      sessionId: `s${i}`, outcome: "completed", isProtected: false, trustChange: 2, timestamp: at(18, 0, 10 + i).toISOString(),
    }));
    someoneBack({ lifeDirection: BECOMING });
    saved.put("forge:trust_score", { current: 70, history: events });
    const app = await arrive();
    await app.waitFor("you kept 10 of your last 10 promises. that's someone you can trust.");
    await app.close();

    const { vi } = await import("vitest");
    vi.setSystemTime(at(8, 0, 30));
    saved.putText("forge:last_active_date", "2026-12-30");
    const later = await arrive();
    await later.waitFor("walk me through today.");
    await later.wait(3000);
    expect(later.sees("someone you can trust")).toBe(false);
  });
});

describe("talking it through with the mentor", () => {
  it("shows the day as it understood it, and plans only when they say so", async () => {
    someoneBack({ lifeDirection: BECOMING });
    given.mentor({ reply: "sounds like a full one.", day: "college 10 am to 1 pm, gym at 6 pm" });
    const app = await arrive();
    await app.waitFor("walk me through today.");
    await say(app, "the usual. college, then gym at 6");
    await app.waitFor("today, as i understand it");
    expect(app.sees("sounds like a full one.")).toBe(true);
    expect(planned()).toEqual([]);
    await app.tap("plan this");
    await app.waitFor("looks good");
    expect(planned()).toEqual(["College 10:00 AM", "Gym 6:00 PM"]);
  });

  it("plans every line they said yes to, whether or not it knows the thing", async () => {
    someoneBack({ lifeDirection: BECOMING });
    given.mentor({ reply: "nice and light.", day: "haircut, unwind, gym at 6 pm" });
    const app = await arrive();
    await app.waitFor("walk me through today.");
    await say(app, "haircut, some time to unwind, gym later");
    await app.waitFor("plan this");
    await app.tap("plan this");
    await app.waitFor("looks good");
    expect(planned().map((line) => line.replace(/ \d.*/, "")).sort()).toEqual(["Gym", "Haircut", "Unwind"]);
  });

  it("keeps going on the phone alone when there's no internet", async () => {
    someoneBack({ lifeDirection: BECOMING });
    given.mentor();
    const app = await arrive();
    await app.waitFor("walk me through today.");
    await say(app, "gym at 6pm");
    await app.waitFor("looks good");
    expect(planned()).toEqual(["Gym 6:00 PM"]);
  });

  it("goes to what forge knows and back without starting over", async () => {
    someoneBack({ lifeDirection: BECOMING });
    const app = await arrive();
    await app.waitFor("walk me through today.");
    await app.tap("what forge knows");
    expect(app.open).toEqual(["Conversation", "Known"]);
    await app.back();
    expect(app.sees("walk me through today.")).toBe(true);
  });
});
