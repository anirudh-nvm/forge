/** Opening Forge, leaving it, and coming back: nothing saved is lost, and a new day starts by itself. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { breakStorage, openApp, saved, wipePhone } from "./helpers/phone";
import { day } from "./helpers/day";
import * as ExperimentEngine from "../src/memory/ExperimentEngine";
import type { Session, TrustScore } from "../src/types/todayPlan";

process.env.TZ = "Asia/Kolkata";

const monday = (h: number, m = 0) => new Date(2026, 11, 28, h, m);
const tuesday = (h: number, m = 0) => new Date(2026, 11, 29, h, m);

const dsa: Session = {
  id: "dsa",
  title: "DSA",
  scheduledStart: "3:00 PM",
  scheduledEnd: "5:00 PM",
  status: "scheduled",
  isProtected: false,
};

beforeEach(async () => {
  await wipePhone();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(monday(16));
  saved.putText("forge:onboarding_complete", "true");
  saved.putText("forge:last_active_date", "2026-12-28");
  saved.put("forge:today_plan", day(["DSA", "3:00 PM", "5:00 PM"], ["Reading", "9:00 PM", "9:30 PM"]));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("opening the app again", () => {
  it("is still in the session they were in the middle of", async () => {
    saved.put("forge:current_session", dsa);
    const app = await openApp();
    expect(app.forge.currentSession?.id).toBe("dsa");
    expect(saved.get<Session>("forge:current_session")?.id).toBe("dsa");
  });

  it("never replaces what's saved with a new user's defaults, not even for a moment", async () => {
    saved.put("forge:trust_score", { current: 72, history: [] });
    saved.put("forge:personality", "quiet");
    const app = await openApp();
    expect(app.forge.personality).toBe("quiet");
    expect(saved.history("forge:trust_score").filter((t) => t.current !== 72)).toEqual([]);
    expect(saved.history("forge:personality").filter((p) => p !== "quiet")).toEqual([]);
  });

  it("loses only the part that can't be read when something saved is damaged", async () => {
    saved.put("forge:user_name", "Asha");
    saved.putText("forge:priorities", "{not json");
    const app = await openApp();
    expect(app.forge.userName).toBe("Asha");
    expect(app.forge.todayPlan?.commitments).toHaveLength(2);
    expect(app.forge.priorities).toEqual([]);
  });

  it("still has both when two things share a name", async () => {
    saved.put(
      "forge:today_plan",
      day(
        ["Call Parents", "8:00 PM", "9:00 PM", { id: "call-parents", label: "Call mom" }],
        ["Call Parents", "9:00 PM", "10:00 PM", { id: "call-parents-2", label: "Call dad" }]
      )
    );
    const app = await openApp();
    expect(app.forge.todayPlan?.commitments.map((c) => c.label)).toEqual(["Call mom", "Call dad"]);
  });

  it("doesn't treat them as new when the phone can't read what's saved", async () => {
    breakStorage();
    const app = await openApp();
    expect(app.screen).toBe("Conversation");
  });

  it("closes a session whose promise was already answered", async () => {
    saved.put("forge:today_plan", day(["DSA", "3:00 PM", "5:00 PM", { completed: true, outcome: "completed" }]));
    saved.put("forge:current_session", dsa);
    const app = await openApp();
    expect(app.forge.currentSession).toBeNull();
  });

  it("starts the new day when the last one was yesterday", async () => {
    vi.setSystemTime(tuesday(8));
    const app = await openApp();
    expect(app.forge.todayPlan).toBeNull();
    expect(app.screen).toBe("Conversation");
    expect(saved.get<{ date: string }[]>("forge:day_archives")?.map((a) => a.date)).toEqual(["2026-12-28"]);
  });

  it("starts the new day even when the days before can't be read", async () => {
    vi.setSystemTime(tuesday(8));
    saved.putText("forge:day_archives", '[{"date":"2026-12-27"');
    const app = await openApp();
    expect(app.forge.todayPlan).toBeNull();
    expect(saved.text("forge:last_active_date")).toBe("2026-12-29");
    expect(saved.get<{ date: string }[]>("forge:day_archives")?.map((a) => a.date)).toEqual(["2026-12-28"]);
  });
});

describe("coming back to an app that was left open", () => {
  it("starts the new day", async () => {
    const app = await openApp();
    await app.leave();
    vi.setSystemTime(tuesday(8));
    await app.comeBack();
    expect(app.forge.todayPlan).toBeNull();
    expect(saved.text("forge:last_active_date")).toBe("2026-12-29");
    expect(saved.get<{ date: string }[]>("forge:day_archives")?.map((a) => a.date)).toEqual(["2026-12-28"]);
    expect(saved.get<{ title: string }[]>("forge:carry_over")?.map((c) => c.title)).toEqual(["DSA", "Reading"]);
  });

  it("changes nothing on the same day, nor late that night", async () => {
    const app = await openApp();
    const plan = app.forge.todayPlan;
    await app.leave();
    vi.setSystemTime(tuesday(1, 30));
    await app.comeBack();
    expect(plan).not.toBeNull();
    expect(app.forge.todayPlan).toBe(plan);
    expect(saved.get("forge:day_archives")).toBeNull();
  });
});

describe("planning", () => {
  it("doesn't open an empty day when their words held nothing to plan", async () => {
    saved.put("forge:today_plan", null);
    const app = await openApp();
    await app.do((f) => f.generateTodayPlan("honestly i'm just tired"));
    expect(app.forge.todayPlan).toBeNull();
    expect(saved.get("forge:today_plan")).toBeNull();
  });

  it("ends the night once, however often they say they're off to sleep", async () => {
    vi.setSystemTime(tuesday(1));
    const app = await openApp();
    await app.do((f) => f.startNextDayEarly());
    await app.do((f) => f.startNextDayEarly());
    expect(saved.text("forge:last_active_date")).toBe("2026-12-29");

    await app.do((f) => f.generateTodayPlan("gym at 9am", { startAt: tuesday(8) }));
    await app.leave();
    vi.setSystemTime(tuesday(8, 30));
    await app.comeBack();
    expect(app.forge.todayPlan?.commitments.map((c) => c.title)).toEqual(["Gym"]);
  });
});

describe("answering a promise", () => {
  it("counts once, and is saved", async () => {
    const app = await openApp();
    await app.do((f) => f.startSession("dsa"));
    await app.do((f) => f.completeSession("completed"));
    await app.do((f) => f.completeSession("notCompleted"));
    expect(app.forge.todayPlan?.commitments[0]).toMatchObject({ completed: true, outcome: "completed" });
    expect(saved.get<TrustScore>("forge:trust_score")?.history).toHaveLength(1);
  });

  it("offers one they began and didn't keep again the next day", async () => {
    const app = await openApp();
    await app.do((f) => f.startSession("dsa"));
    await app.do((f) => f.completeSession("notCompleted"));
    await app.leave();
    vi.setSystemTime(tuesday(8));
    await app.comeBack();
    expect(saved.get<{ title: string }[]>("forge:carry_over")?.map((c) => c.title)).toEqual(["DSA", "Reading"]);
  });
});

describe("resetting forge", () => {
  const NOT_THEIRS = ["forge:invite_code"];

  it("leaves nothing of theirs but the invite code", async () => {
    saved.putText("forge:invite_code", "forge-aaaa-bbbb");
    saved.put("forge:user_name", "Asha");
    saved.put("forge_beliefs", [{ statement: "Monday works well for DSA" }]);
    saved.put("forge:thread_history", [{ date: "2026-12-27" }]);
    saved.put("forge:daily_reflection:2026-12-27", { userResponse: "a rough one" });
    const app = await openApp();
    await app.do((f) => f.startSession("dsa"));
    await app.do((f) => f.completeSession("completed"));
    expect(saved.keys()).toContain("forge:trust_score");

    await app.do((f) => f.reset());
    expect(saved.keys()).toEqual(NOT_THEIRS);
    expect(app.screen).toBe("OnboardingWelcome");
    expect(app.forge).toMatchObject({ userName: "friend", todayPlan: null, currentSession: null });
  });

  it("forgets what it had learned, not only what was saved", async () => {
    saved.put("forge:experiments", [{ id: "e1", commitmentTitle: "DSA Practice", status: "completed", adopted: true, window: "morning", metrics: [], notes: [] }]);
    const app = await openApp();
    await app.do((f) => f.generateTodayPlan("2 hours of dsa"));
    expect(ExperimentEngine.getAll()).toHaveLength(1);
    await app.do((f) => f.reset());
    expect(ExperimentEngine.getAll()).toEqual([]);
  });
});
