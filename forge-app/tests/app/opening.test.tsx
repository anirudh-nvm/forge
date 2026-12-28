/** Opening Forge: from the phone's launch screen to where their day stands. */
import { beforeEach, describe, expect, it } from "vitest";
import { given, newPhone, openForge, saved, someoneBack } from "../helpers/app";
import { day } from "../helpers/day";

const NAME = "forge";
const at = (h: number, m = 0, date = 28) => new Date(2026, 11, date, h, m);
const today = day(["College", "9:00 AM", "1:00 PM", { locked: true }], ["Gym", "6:00 PM", "7:00 PM"]);

beforeEach(() => newPhone(at(8)));

describe("opening forge", () => {
  it("says its name to someone new, then hello", async () => {
    const app = await openForge();
    await app.waitFor(NAME);
    await app.waitFor("hello.");
    expect(app.open).toEqual(["OnboardingWelcome"]);
  });

  it("goes straight to the day when there's a plan", async () => {
    someoneBack({ plan: today });
    const app = await openForge();
    expect(app.sees("good morning, ani.")).toBe(true);
    expect(app.open).toEqual(["Today"]);
  });

  it("keeps the launch screen up until it knows who this is, and never takes them for someone new", async () => {
    someoneBack({ plan: today });
    given.slowStorage(4000);
    const app = await openForge();
    await app.wait(3900);
    expect(given.covered).toBe(true);
    expect(app.lines()).toEqual([]);
    await app.wait(200);
    expect(given.covered).toBe(false);
    expect(app.sees("good morning, ani.")).toBe(true);
    expect(app.open).toEqual(["Today"]);
  });

  it("says its name once a day, not every time", async () => {
    someoneBack({ plan: today, lastHere: "2026-12-27" });
    const first = await openForge();
    await first.waitFor(NAME);
    await first.waitFor("good morning, ani.");
    expect(first.open).toEqual(["Conversation"]);
    await first.close();

    const again = await openForge();
    expect(again.sees("good morning, ani.")).toBe(true);
  });

  it("starts the new day when they come back to it the next morning", async () => {
    someoneBack({ plan: today });
    const app = await openForge();
    await app.leaveUntil(at(8, 0, 29));
    await app.waitFor("how are you feeling today?");
    expect(app.open).toEqual(["Conversation"]);
  });

  it("leaves them where they were on the same day, even past midnight", async () => {
    someoneBack({ plan: today });
    const app = await openForge();
    await app.tap("talk to forge");
    await app.leaveUntil(at(1, 0, 29));
    expect(app.open).toEqual(["Today", "Talk"]);
  });

  it("starts over when they reset it, keeping only the invite code", async () => {
    someoneBack({ plan: today });
    saved.putText("forge:invite_code", "forge-abcd-efgh");
    const app = await openForge();
    await app.tap("what forge knows");
    await app.tap("reset forge");
    expect(app.lines()).toEqual(["reset forge?", "this clears everything and starts fresh.", "cancel", "reset"]);
    await app.tap("reset");
    await app.waitFor("hello.");
    expect(app.open).toEqual(["OnboardingWelcome"]);
    expect(saved.keys()).toEqual(["forge:invite_code"]);
  });

  it("changes nothing when they change their mind about a reset", async () => {
    someoneBack({ plan: today });
    const app = await openForge();
    await app.tap("what forge knows");
    await app.tap("reset forge");
    await app.tap("cancel");
    expect(app.open).toEqual(["Today", "Known"]);
    expect(saved.get("forge:user_name")).toBe("ani");
  });
});
