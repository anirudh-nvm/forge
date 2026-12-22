import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const scheduled = vi.hoisted(() => [] as { id: string; type: string; at: Date }[]);
vi.mock("expo-notifications", () => ({
  setNotificationHandler: () => {},
  getPermissionsAsync: async () => ({ status: "granted" }),
  cancelAllScheduledNotificationsAsync: async () => void (scheduled.length = 0),
  scheduleNotificationAsync: async (n: { content: { data: { commitmentId: string; type: string } }; trigger: { date: Date } }) =>
    void scheduled.push({ id: n.content.data.commitmentId, type: n.content.data.type, at: n.trigger.date }),
  SchedulableTriggerInputTypes: { DATE: "date", DAILY: "daily" },
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

import { activeSessionId, confirmChanges, letGo, sessionAfter } from "../src/day/ApplyChanges";
import { placeChanges, type DayChange } from "../src/day/PlaceChanges";
import { schedulePlanReminders } from "../src/engine/NotificationEngine";
import type { Session } from "../src/types/todayPlan";
import { day } from "./helpers/day";

const NOW = 15 * 60 + 10;
const plan = () => day(["Gym", "6:00 PM", "7:00 PM"], ["DSA", "7:00 PM", "9:00 PM"]);

describe("update today", () => {
  const changes: DayChange[] = [{ type: "move", id: "gym", start: 1020 }, { type: "add", id: "added-tea", title: "tea", minutes: 30 }];
  const shown = placeChanges(plan(), changes, NOW);

  it("saves exactly what was shown", () => {
    expect(confirmChanges(plan(), shown, changes, NOW)).toEqual({ ok: true, plan: shown.plan });
  });

  it("shows a new card when they finished something meanwhile", () => {
    const now = plan();
    now.commitments[0] = { ...now.commitments[0], completed: true, outcome: "completed" };
    const result = confirmChanges(now, shown, changes, NOW);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.placed.rows.map((r) => r.id)).toEqual(["added-tea"]);
      expect(result.placed.plan.commitments.find((c) => c.id === "gym")).toEqual(now.commitments[0]);
    }
  });

  it("shows a new card when they started something meanwhile", () => {
    expect(confirmChanges(plan(), shown, changes, NOW, "gym").ok).toBe(false);
  });

  it("shows a new card when time moved things on", () => {
    expect(confirmChanges(plan(), shown, changes, NOW + 10).ok).toBe(false);
  });

  it("changes nothing the second time", () => {
    const again = confirmChanges(shown.plan, shown, changes, NOW);
    expect(again.ok ? again.plan : again.placed.plan).toEqual(shown.plan);
  });

  it("opens a finished day again when something is added", () => {
    const over = { ...day(["Gym", "1:00 PM", "2:00 PM", { completed: true, outcome: "completed" }]), status: "completed" as const };
    const add: DayChange[] = [{ type: "add", title: "tea" }];
    const result = confirmChanges(over, placeChanges(over, add, NOW), add, NOW);
    expect(result).toMatchObject({ ok: true, plan: { status: "active" } });
  });
});

describe("a session opened before the change", () => {
  const session = (over: Partial<Session> = {}): Session => ({
    id: "gym", title: "Gym", scheduledStart: "6:00 PM", scheduledEnd: "7:00 PM", status: "scheduled", durationMinutes: 90, message: [], isProtected: false, ...over,
  });
  const at = (h: number, m = 0) => new Date(2026, 11, 22, h, m);

  it("is in progress only between its start and end, until it is answered", () => {
    expect(activeSessionId(session(), at(15))).toBeUndefined();
    expect(activeSessionId(session(), at(18, 30))).toBe("gym");
    expect(activeSessionId(session(), at(19, 30))).toBeUndefined();
    expect(activeSessionId(session({ status: "completed", outcome: "completed" }), at(18, 30))).toBeUndefined();
    expect(activeSessionId(null, at(18, 30))).toBeUndefined();
  });

  it("follows its promise, and closes when that is let go", () => {
    const moved = placeChanges(plan(), [{ type: "move", id: "gym", start: 1020 }], NOW).plan;
    expect(sessionAfter(session(), moved)).toMatchObject({ scheduledStart: "5:00 PM", scheduledEnd: "6:00 PM" });
    expect(sessionAfter(session(), placeChanges(plan(), [{ type: "drop", id: "gym" }], NOW).plan)).toBeNull();
    expect(sessionAfter(session(), placeChanges(plan(), [{ type: "drop", id: "gym", mistake: true }], NOW).plan)).toBeNull();
    const done = session({ status: "completed", outcome: "completed" });
    expect(sessionAfter(done, moved)).toBe(done);
  });
});

it("lists what was let go, as it was before", () => {
  const before = plan();
  const placed = placeChanges(before, [{ type: "drop", id: "gym", tomorrow: true }, { type: "drop", id: "dsa", mistake: true }], NOW);
  expect(letGo(before, placed.plan)).toEqual([{ commitment: before.commitments[0], outcome: "notCompleted" }]);
});

describe("reminders after a change", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("leaves out what is finished or let go", async () => {
    vi.setSystemTime(new Date(2026, 11, 22, 15, 10));
    const dropped = placeChanges(plan(), [{ type: "drop", id: "gym" }], NOW).plan;
    await schedulePlanReminders(dropped.commitments);
    expect(scheduled.map((s) => s.id)).toEqual(["dsa", "dsa"]);
  });

  it("lands tonight, not tomorrow night, after midnight", async () => {
    vi.setSystemTime(new Date(2026, 11, 23, 1, 0));
    await schedulePlanReminders(day(["Reading", "1:30 AM", "2:00 AM"]).commitments);
    expect(scheduled.map((s) => s.at)).toEqual([new Date(2026, 11, 23, 1, 30), new Date(2026, 11, 23, 2, 0)]);
  });
});
