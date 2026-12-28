/** Changing a day that's already planned, in the look the reels show it in. */
import { beforeEach, describe, expect, it } from "vitest";
import { newPhone, openForge, saved, someoneBack, type App } from "../helpers/app";
import { day } from "../helpers/day";
import type { TodayPlan } from "../../src/types/todayPlan";

beforeEach(() => newPhone(new Date(2026, 11, 28, 14)));

async function talk(): Promise<App> {
  someoneBack({ plan: day(["Study", "3:00 PM", "3:40 PM"], ["Gym", "6:00 PM", "7:00 PM"]) });
  const app = await openForge();
  await app.tap("talk to forge");
  return app;
}

describe("talking about a planned day", () => {
  it("opens on what changed, and what's still ahead", async () => {
    expect((await talk()).lines()).toEqual(["good afternoon, ani.", "close", "what changed?", "study 3:00 · gym 6:00", "what should change?"]);
  });

  it("shows what would be different, and changes nothing until they say so", async () => {
    const app = await talk();
    await app.type("move study to 5pm");
    await app.tap("send");
    await app.waitFor("update today");
    expect(app.lines()).toEqual(expect.arrayContaining(["study", "5:00 pm, 40 min", "was 3:00 pm"]));
    const starts = () => saved.get<TodayPlan>("forge:today_plan")!.commitments.map((c) => c.startTime);
    expect(starts()).toEqual(["3:00 PM", "6:00 PM"]);
    await app.tap("update today");
    expect(starts()).toEqual(["5:00 PM", "6:00 PM"]);
  });
});
