import { describe, it, expect } from "vitest";

import { applyMoreTime, moreTimeMessage, planMoreTime } from "../src/day/MoreTime";
import { reflectionReady } from "../src/day/DayEnd";
import type { Commitment } from "../src/types/commitment";
import type { TodayPlan } from "../src/types/todayPlan";
import type { TimelineItem } from "../src/types/timeline";

function c(id: string, start: string, end: string, extra: Partial<Commitment> = {}): Commitment {
  return { id, title: id, startTime: start, endTime: end, completed: false, locked: false, priority: "medium", ...extra };
}
function t(id: string, kind: TimelineItem["kind"], start: string, end: string): TimelineItem {
  return { id, kind, title: id, startTime: start, endTime: end, locked: false };
}
function plan(commitments: Commitment[], timeline: TimelineItem[] = []): TodayPlan {
  return { greeting: "", summary: [], commitments, timeline, unscheduled: [], warnings: [], recommendation: "", status: "active" };
}
const at = (h: number, m = 0) => h * 60 + m;

const day = plan(
  [c("DSA", "3:00 PM", "4:00 PM"), c("Gym", "5:00 PM", "6:00 PM"), c("Call", "4:10 PM", "4:40 PM", { completed: true })],
  [t("DSA", "commitment", "3:00 PM", "4:00 PM"), t("buf", "buffer", "4:00 PM", "4:10 PM"), t("Gym", "commitment", "5:00 PM", "6:00 PM")]
);

describe("need more time", () => {
  it("runs on into free space before what's next", () => {
    const gym = plan([c("DSA", "3:00 PM", "4:00 PM"), c("Gym", "5:00 PM", "6:00 PM")]);
    expect(planMoreTime(gym, "DSA", at(15, 50), 30)).toEqual({ ok: true, newEnd: "4:30 PM", minutes: 30, trimmed: false });
  });

  it("stops at the next commitment, even one already answered", () => {
    const result = planMoreTime(day, "DSA", at(15, 50), 30);
    expect(result).toEqual({ ok: true, newEnd: "4:10 PM", minutes: 10, trimmed: true });
    expect(moreTimeMessage(result!)).toBe("10 more minutes is all the room before what's next. until 4:10 PM.");
  });

  it("says why when there's no room, and changes nothing", () => {
    const tight = plan([c("DSA", "3:00 PM", "4:00 PM"), c("Gym", "4:00 PM", "5:00 PM")]);
    const result = planMoreTime(tight, "DSA", at(15, 55), 15)!;
    expect(result.ok).toBe(false);
    expect(moreTimeMessage(result)).toBe("gym starts at 4:00 PM, so there's no room to run on. finish here, or talk to forge.");
  });

  it("extends an ended slot from now", () => {
    const gym = plan([c("DSA", "3:00 PM", "4:00 PM"), c("Gym", "6:00 PM", "7:00 PM")]);
    expect(planMoreTime(gym, "DSA", at(16, 20), 15)).toMatchObject({ ok: true, newEnd: "4:35 PM" });
  });

  it("never runs past the end of the day", () => {
    // The day runs until 4 AM, so a late session can run past midnight. Times are
    // in day order, as the app passes them: 3:45 AM is 27:45.
    const late = plan([c("Read", "11:00 PM", "11:50 PM")]);
    expect(planMoreTime(late, "Read", at(23, 45), 30)).toMatchObject({ ok: true, newEnd: "12:20 AM" });
    const later = plan([c("Read", "3:00 AM", "3:50 AM")]);
    expect(planMoreTime(later, "Read", at(27, 45), 30)).toMatchObject({ ok: true, newEnd: "4:00 AM", trimmed: true });
    expect(moreTimeMessage(planMoreTime(later, "Read", at(28, 0), 30)!)).toBe("the day is ending, so there's no room to run on. finish here.");
  });

  it("moves the end time and shrinks breaks it now covers, never another commitment", () => {
    const next = applyMoreTime(day, "DSA", "4:05 PM");
    expect(next.commitments.find((x) => x.id === "DSA")?.endTime).toBe("4:05 PM");
    expect(next.commitments.find((x) => x.id === "Gym")?.startTime).toBe("5:00 PM");
    expect(next.timeline.map((x) => [x.id, x.startTime, x.endTime])).toEqual([
      ["DSA", "3:00 PM", "4:05 PM"],
      ["buf", "4:05 PM", "4:10 PM"],
      ["Gym", "5:00 PM", "6:00 PM"],
    ]);
    expect(applyMoreTime(day, "DSA", "4:10 PM").timeline.map((x) => x.id)).toEqual(["DSA", "Gym"]);
  });
});

describe("end-of-day reflection", () => {
  const cs = [c("DSA", "3:00 PM", "4:00 PM", { completed: true }), c("Gym", "5:00 PM", "6:00 PM")];

  it("waits while a promise is still ahead", () => {
    expect(reflectionReady(cs, at(17, 30))).toBe(false);
  });

  it("opens once the last promise's time is over, answered or not", () => {
    expect(reflectionReady(cs, at(18))).toBe(true);
  });

  it("opens early when everything is answered", () => {
    expect(reflectionReady(cs.map((x) => ({ ...x, completed: true })), at(12))).toBe(true);
  });

  it("has nothing to reflect on with no promises", () => {
    expect(reflectionReady([], at(23))).toBe(false);
  });
});
