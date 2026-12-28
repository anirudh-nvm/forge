import { describe, expect, it } from "vitest";
import { unkeptPromises } from "../src/day/CarryOver";
import { cardLines, mergeChanges, placeChanges, type DayChange } from "../src/day/PlaceChanges";
import type { TodayPlan } from "../src/types/todayPlan";
import { formatTime, parseTimeToMinutes } from "../src/utils/timeUtils";
import { day, type Row } from "./helpers/day";

const NOW = 15 * 60 + 10;
const EVENING = () => day(["Gym", "6:00 PM", "7:00 PM"], ["DSA", "7:00 PM", "9:00 PM"], ["Call mom", "9:00 PM", "9:30 PM"]);
const time = (p: TodayPlan, id: string) => {
  const c = p.commitments.find((x) => x.id === id);
  return c && `${c.startTime} – ${c.endTime}`;
};
const place = (changes: DayChange[], plan = EVENING(), now = NOW, active?: string) => placeChanges(plan, changes, now, active);
const nothing = (changes: DayChange[], question: string | RegExp, plan = EVENING(), now = NOW, active?: string) => {
  const placed = place(changes, plan, now, active);
  expect(placed.plan).toEqual(plan);
  expect(placed.rows).toEqual([]);
  expect(placed.question).toMatch(question);
};

describe("times", () => {
  it("puts something without a time in the first free space from now", () => {
    expect(time(place([{ type: "add", title: "groceries", minutes: 30 }]).plan, "added-groceries")).toBe("3:10 PM – 3:40 PM");
    expect(time(place([{ type: "add", title: "groceries", minutes: 30 }], EVENING(), NOW + 1).plan, "added-groceries")).toBe("3:15 PM – 3:45 PM");
  });

  it("keeps a time they gave", () => {
    const placed = place([{ type: "add", title: "dinner with priya", start: 1290, minutes: 30 }]);
    expect(time(placed.plan, "added-dinner-with-priya")).toBe("9:30 PM – 10:00 PM");
    expect(placed.rows).toEqual([{ kind: "added", id: "added-dinner-with-priya", name: "dinner with priya", time: "9:30 PM – 10:00 PM" }]);
    expect(placed.because).toBe("");
    expect(placed.question).toBeNull();
  });

  it("uses the usual length when none is given", () => {
    expect(time(place([{ type: "add", title: "assignment", start: 960 }]).plan, "added-assignment")).toBe("4:00 PM – 5:00 PM");
    expect(time(place([{ type: "add", title: "take medicine", start: 960 }]).plan, "added-take-medicine")).toBe("4:00 PM – 4:30 PM");
    expect(time(place([{ type: "add", title: "pack for college", start: 540 }], day(), 480).plan, "added-pack-for-college")).toBe("9:00 AM – 9:30 AM");
    expect(time(place([{ type: "add", title: "haircut", start: 960 }]).plan, "added-haircut")).toBe("4:00 PM – 5:00 PM");
  });

  it("moves, shifts and resizes what they name", () => {
    const moved = place([{ type: "move", id: "gym", start: 1020 }]);
    expect(moved.rows).toEqual([{ kind: "changed", id: "gym", name: "gym", time: "5:00 PM – 6:00 PM", was: "6:00 PM – 7:00 PM" }]);
    expect(time(place([{ type: "move", id: "call-mom", shift: 30 }]).plan, "call-mom")).toBe("9:30 PM – 10:00 PM");
    expect(time(place([{ type: "resize", id: "dsa", minutes: 60 }]).plan, "dsa")).toBe("7:00 PM – 8:00 PM");
  });

  it("gives something overdue a new length from now, not in the past", () => {
    const overdue = () => day(["DSA", "1:00 PM", "2:00 PM"], ["Gym", "6:00 PM", "7:00 PM"]);
    const resized = place([{ type: "resize", id: "dsa", minutes: 30 }], overdue());
    expect(resized.rows).toEqual([{ kind: "changed", id: "dsa", name: "dsa", time: "3:10 PM – 3:40 PM", was: "1:00 PM – 2:00 PM" }]);
    expect(time(place([{ type: "resize", id: "dsa", minutes: 240 }], overdue()).plan, "dsa")).toBe("7:00 PM – 11:00 PM");
    // Still going on: it starts when it started.
    expect(time(place([{ type: "resize", id: "dsa", minutes: 180 }], overdue(), 13 * 60 + 30).plan, "dsa")).toBe("1:00 PM – 4:00 PM");
    // And a time they give is still that time.
    expect(time(place([{ type: "resize", id: "dsa", minutes: 30 }, { type: "move", id: "dsa", start: 1020 }], overdue()).plan, "dsa")).toBe("5:00 PM – 5:30 PM");
  });

  it("is no longer left out once it's on the day", () => {
    const plan = { ...EVENING(), unscheduled: ["Dsa graphs", "Study physics", "Reading (session 2/2)"].map((title) => ({ title, reason: "no room" })) };
    const leftOut = (title: string) => place([{ type: "add", title, minutes: 30 }], plan).plan.unscheduled.map((u) => u.title);
    expect(leftOut("dsa graphs")).toEqual(["Study physics", "Reading (session 2/2)"]);
    expect(leftOut("graphs")).toEqual(["Study physics", "Reading (session 2/2)"]);
    expect(leftOut("reading")).toEqual(["Dsa graphs", "Study physics"]);
    expect(leftOut("study maths")).toHaveLength(3);
  });

  it("can swap two things", () => {
    const { plan, question } = place([{ type: "move", id: "gym", start: 1200 }, { type: "move", id: "dsa", start: 1080 }]);
    expect([time(plan, "gym"), time(plan, "dsa"), question]).toEqual(["8:00 PM – 9:00 PM", "6:00 PM – 8:00 PM", null]);
  });

  it("finds a place in the part of the day they asked for", () => {
    const { plan } = place([{ type: "move", id: "gym", part: "afternoon" }, { type: "add", title: "reading", minutes: 30, part: "evening" }]);
    expect(time(plan, "gym")).toBe("3:10 PM – 4:10 PM");
    expect(time(plan, "added-reading")).toBe("5:00 PM – 5:30 PM");
  });

  it("puts something before or after another, wherever that ends up", () => {
    const { plan, question } = place([{ type: "move", id: "gym", shift: 30 }, { type: "add", title: "walk", minutes: 15, after: "dsa" }]);
    expect(question).toBeNull();
    const [dsa, walk] = ["dsa", "added-walk"].map((id) => plan.commitments.find((c) => c.id === id)!);
    expect(parseTimeToMinutes(walk.startTime)).toBeGreaterThanOrEqual(parseTimeToMinutes(dsa.endTime));
    expect(time(place([{ type: "add", title: "nap", minutes: 30, before: "gym" }]).plan, "added-nap")).toBe("5:30 PM – 6:00 PM");
    expect(time(place([{ type: "move", id: "call-mom", before: "gym" }]).plan, "call-mom")).toBe("5:30 PM – 6:00 PM");
    expect(time(place([{ type: "add", title: "tea", minutes: 10, after: "dsa" }]).plan, "added-tea")).toBe("9:30 PM – 9:40 PM");
    const past = day(["College", "9:00 AM", "2:00 PM", { completed: true, outcome: "completed" }]);
    expect(time(place([{ type: "add", title: "tea", minutes: 10, after: "college" }], past).plan, "added-tea")).toBe("3:10 PM – 3:20 PM");
    nothing([{ type: "add", title: "tea", minutes: 10, before: "gym" }], "there's no room for tea before gym. what gives, or how long do you really need?", day(["Gym", "3:15 PM", "4:15 PM"]));
  });

  it("asks instead of using a time that has gone", () => {
    nothing([{ type: "add", title: "groceries", start: 840 }], "2 pm has gone. when instead?");
    nothing([{ type: "move", id: "gym", start: 870 }], "2:30 pm has gone. when instead?");
    nothing([{ type: "move", id: "gym" }], "when do you want gym?");
  });

  it("works after midnight", () => {
    nothing([{ type: "add", title: "reading", minutes: 30 }], /^there's no room for reading/, day(), 1500);
    expect(time(place([{ type: "add", title: "reading", start: 1530, minutes: 30 }], day(), 1500).plan, "added-reading")).toBe("1:30 AM – 2:00 AM");
  });
});

describe("clashes", () => {
  it("moves the flexible one to the nearest space, and says so", () => {
    const placed = place([{ type: "add", title: "dinner", start: 1200 }]);
    expect(time(placed.plan, "dsa")).toBe("4:00 PM – 6:00 PM");
    expect(placed.rows.find((r) => r.id === "dsa")).toEqual({ kind: "changed", id: "dsa", name: "dsa", time: "4:00 PM – 6:00 PM", was: "7:00 PM – 9:00 PM", madeRoom: true });
    expect(placed.because).toBe("dinner lands on dsa, so dsa moves earlier.");
  });

  it("asks when the other one can't move", () => {
    const locked = day(["DSA", "7:00 PM", "9:00 PM", { locked: true }]);
    nothing([{ type: "add", title: "dinner", start: 1200 }], "dsa is at 7 pm and you set that time. which one gives?", locked);
    const college = day(["College", "9:00 AM", "5:00 PM", { locked: true }]);
    nothing([{ type: "add", title: "tea", start: 960 }], "college is until 5 pm. when instead for tea?", college);
    nothing([{ type: "add", title: "dinner", start: 1200 }, { type: "move", id: "zzz", start: 1200 }], "which one gives?", locked);
  });

  it("never moves something they gave a time to in the same breath", () => {
    const placed = place([{ type: "move", id: "gym", start: 1020 }, { type: "add", title: "tea", start: 1050, minutes: 15 }]);
    expect(placed.question).toBe("tea and gym land on each other. which one gives?");
    expect(placed.rows.map((r) => r.id)).toEqual(["gym"]);
  });

  it("asks when nothing gives way, and drops nothing", () => {
    nothing([{ type: "add", title: "movie marathon", minutes: 300 }], /^there's no room for movie marathon/);
    const full = day(["Work", "3:00 PM", "7:00 PM", { locked: true }], ["DSA", "7:00 PM", "11:00 PM"]);
    nothing([{ type: "add", title: "dinner", start: 1200 }], "there's no room left for dsa if dinner is at 8 pm. which one gives?", full);
  });

  it("leaves out the newest thing that doesn't fit, not what was agreed before", () => {
    const plan = day(["Class", "3:00 PM", "5:00 PM", { locked: true }], ["DSA", "7:00 PM", "9:00 PM"], ["Call mom", "9:00 PM", "11:00 PM", { locked: true }]);
    const tea: DayChange = { type: "add", id: "added-tea", title: "tea", start: 1020, minutes: 5 };
    const dinner: DayChange = { type: "add", id: "added-dinner", title: "dinner", start: 1200 };
    const gym: DayChange = { type: "add", id: "added-gym", title: "gym", start: 1080 };
    const placed = place([dinner, tea, gym], plan);
    expect(placed.rows.map((r) => r.id)).toEqual(["added-tea", "dsa", "added-dinner"]);
    expect(placed.left).toEqual([gym]);
    expect(placed.question).toBe("there's no room left for dsa if gym is at 6 pm. which one gives?");
    expect(place([gym, tea, dinner], plan).left).toEqual([dinner]);
  });

  it("does the rest when one change can't be done", () => {
    const placed = place([{ type: "add", title: "groceries", start: 840 }, { type: "drop", id: "gym" }]);
    expect(placed.rows.map((r) => r.id)).toEqual(["gym"]);
    expect(placed.question).toContain("2 pm has gone");
  });

  it("gives up breaks before promises", () => {
    const plan = day(["Gym", "4:00 PM", "5:00 PM"], ["DSA", "5:30 PM", "7:00 PM"]);
    plan.timeline.push({ id: "b", kind: "break", title: "Break", startTime: "5:00 PM", endTime: "5:30 PM", locked: false });
    const placed = place([{ type: "add", title: "tea", start: 1020, minutes: 20 }], plan);
    expect(placed.rows).toHaveLength(1);
    expect(placed.plan.timeline.find((t) => t.id === "b")).toMatchObject({ startTime: "5:20 PM", endTime: "5:30 PM" });
  });
});

describe("what can't be touched", () => {
  const meeting = () => day(["Meeting", "6:00 PM", "7:00 PM", { id: "cal-1", locked: true }]);
  it("leaves the calendar alone", () => {
    const say = "meeting is on your calendar, so i can't change it here.";
    nothing([{ type: "move", id: "cal-1", start: 1200 }], say, meeting());
    nothing([{ type: "drop", id: "cal-1" }], say, meeting());
  });

  it("leaves the session in progress alone", () => {
    const plan = day(["DSA", "3:00 PM", "5:00 PM"]);
    const say = "you're in the middle of dsa. finish it, or ask for more time there.";
    for (const c of [{ type: "drop", id: "dsa" }, { type: "move", id: "dsa", start: 1200 }, { type: "resize", id: "dsa", minutes: 30 }] as DayChange[]) {
      nothing([c], say, plan, NOW, "dsa");
    }
    nothing([{ type: "add", title: "tea", start: 960 }], "you're in the middle of dsa until 5 pm. when instead for tea?", plan, NOW, "dsa");
  });

  it("leaves finished things alone, and their time is free again", () => {
    const plan = day(["Gym", "6:00 PM", "7:00 PM", { completed: true, outcome: "completed" }]);
    nothing([{ type: "move", id: "gym", start: 1200 }], "gym is already done for today.", plan);
    expect(place([{ type: "add", title: "tea", start: 1080 }], plan).question).toBeNull();
  });

  it("ignores ids it doesn't know", () => {
    expect(place([{ type: "move", id: "zzz", start: 1200 }])).toMatchObject({ rows: [], question: null, plan: EVENING() });
  });
});

describe("letting go", () => {
  it("records it instead of deleting it", () => {
    const placed = place([{ type: "drop", id: "gym", reason: "too_tired" }]);
    expect(placed.plan.commitments.find((c) => c.id === "gym")).toMatchObject({ completed: true, outcome: "skipped", missReason: "too_tired" });
    expect(placed.rows).toEqual([{ kind: "let_go", id: "gym", name: "gym", time: "6:00 PM – 7:00 PM" }]);
    expect(unkeptPromises(placed.plan, "2026-12-22").map((p) => p.title)).not.toContain("Gym");
  });

  it("does the same for a promise with a set time", () => {
    const plan = day(["Gym", "6:00 PM", "7:00 PM", { locked: true }]);
    expect(place([{ type: "drop", id: "gym" }], plan).rows[0].kind).toBe("let_go");
  });

  it("offers it again tomorrow if they asked for that", () => {
    const plan = day(["Gym", "6:00 PM", "7:00 PM", { locked: true }]);
    const placed = place([{ type: "drop", id: "gym", tomorrow: true }], plan);
    expect(unkeptPromises(placed.plan, "2026-12-22").map((p) => p.title)).toEqual(["Gym"]);
    expect(placed.because).toBe("i'll ask you about gym tomorrow.");
  });

  it("simply removes mistakes and cancelled events", () => {
    const mistake = place([{ type: "drop", id: "gym", mistake: true }]);
    expect(mistake.plan.commitments.some((c) => c.id === "gym") || mistake.plan.timeline.some((t) => t.id === "gym")).toBe(false);
    expect(mistake.rows[0].kind).toBe("removed");
    const college = day(["College", "4:00 PM", "6:00 PM", { locked: true }]);
    expect(place([{ type: "drop", id: "college" }], college).rows[0].kind).toBe("removed");
  });

  it("picks the right one of two", () => {
    const plan = day(["DSA", "4:00 PM", "5:00 PM"], ["DSA", "8:00 PM", "9:00 PM", { id: "dsa-2" }]);
    const placed = place([{ type: "drop", id: "dsa-2" }], plan);
    expect(placed.rows).toEqual([{ kind: "let_go", id: "dsa-2", name: "dsa", time: "8:00 PM – 9:00 PM" }]);
    expect(placed.plan.commitments[0]).toEqual(plan.commitments[0]);
  });
});

describe("changing their mind", () => {
  const merge = (...steps: DayChange[][]) => steps.reduce((sum, next) => mergeChanges(sum, next), [] as DayChange[]);
  it("keeps only the last word on each thing", () => {
    expect(merge([{ type: "drop", id: "gym" }], [{ type: "move", id: "gym", start: 1200 }])).toEqual([{ type: "move", id: "gym", start: 1200 }]);
    expect(merge([{ type: "drop", id: "gym" }], [{ type: "keep", id: "gym" }])).toEqual([{ type: "keep", id: "gym" }]);
    expect(merge([{ type: "move", id: "gym", start: 1200 }], [{ type: "drop", id: "gym" }])).toEqual([{ type: "drop", id: "gym" }]);
    expect(merge([{ type: "move", id: "gym", start: 1200 }], [{ type: "move", id: "gym", shift: 30 }])).toEqual([{ type: "move", id: "gym", start: 1230 }]);
    expect(merge([{ type: "resize", id: "dsa", minutes: 60 }], [{ type: "move", id: "dsa", start: 1200 }])).toHaveLength(2);
  });

  it("changes something added a moment ago", () => {
    const add: DayChange = { type: "add", title: "dinner", start: 1200 };
    expect(merge([add], [{ type: "move", id: "added-dinner", start: 1260 }])).toEqual([{ type: "add", id: "added-dinner", title: "dinner", start: 1260 }]);
    expect(merge([add], [{ type: "add", title: "Dinner", start: 1260 }])).toHaveLength(1);
    expect(merge([add], [{ type: "move", id: "added-dinner", after: "gym" }])).toEqual([{ type: "add", id: "added-dinner", title: "dinner", after: "gym" }]);
    expect(merge([add], [{ type: "resize", id: "added-dinner", minutes: 90 }])).toMatchObject([{ start: 1200, minutes: 90 }]);
    expect(merge([add], [{ type: "drop", id: "added-dinner" }])).toEqual([]);
    expect(mergeChanges([], [add], ["added-dinner"])).toMatchObject([{ id: "added-dinner-2" }]);
  });

  it("adds nothing twice", () => {
    const changes = merge([{ type: "add", title: "dinner", start: 1200 }, { type: "drop", id: "gym" }]);
    const once = place(changes).plan;
    expect(place(changes, once)).toMatchObject({ plan: once, rows: [], question: null });
  });
});

it("writes the card", () => {
  const placed = place([{ type: "add", title: "groceries", minutes: 30 }, { type: "add", title: "dinner", start: 1200 }, { type: "drop", id: "gym" }]);
  expect(cardLines(placed)).toEqual([
    { mark: "+", name: "groceries", time: "3:10 pm, 30 min" },
    { mark: "–", name: "gym", time: "let go", was: "6:00 pm" },
    { mark: "~", name: "dsa", time: "6:00 pm, 2 hours", was: "7:00 pm" },
    { mark: "+", name: "dinner", time: "8:00 pm, 1 hour" },
  ]);
});

it("shows what's different about it: how long, when, or both", () => {
  const line = (...changes: DayChange[]) => cardLines(place(changes))[0];
  expect(line({ type: "resize", id: "dsa", minutes: 60 })).toEqual({ mark: "~", name: "dsa", time: "7:00 pm, 1 hour", was: "2 hours" });
  expect(line({ type: "move", id: "gym", start: 1020 })).toEqual({ mark: "~", name: "gym", time: "5:00 pm, 1 hour", was: "6:00 pm" });
  expect(line({ type: "move", id: "gym", start: 1020 }, { type: "resize", id: "gym", minutes: 20 })).toEqual({ mark: "~", name: "gym", time: "5:00 pm, 20 min", was: "6:00 pm, 1 hour" });
});

const row0 = (placed: ReturnType<typeof placeChanges>, id: string) => placed.rows.find((r) => r.id === id);

it("never loses, overlaps or rewrites anything, on 500 random days", () => {
  let seed = 7;
  const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  let changed = 0;
  for (let i = 0; i < 500; i++) {
    const rows: Row[] = [];
    let at = 7 * 60 + rand(20) * 5;
    while (at < 22 * 60 && rows.length < 8) {
      const length = 15 + rand(20) * 10;
      const done = rand(4) === 0;
      rows.push([`Task ${rows.length}`, formatTime(at / 60), formatTime((at + length) / 60), {
        id: rand(6) === 0 ? `cal-${rows.length}` : `t${rows.length}`, locked: rand(3) === 0,
        ...(done ? { completed: true, outcome: rand(2) ? "completed" as const : "skipped" as const } : {}),
      }]);
      at += length + rand(12) * 10;
    }
    const before = day(...rows);
    const now = 7 * 60 + rand(1200);
    const live = before.commitments.filter((c) => !c.completed);
    const activeId = rand(3) === 0 ? live.find((c) => parseTimeToMinutes(c.startTime) <= now)?.id : undefined;
    const id = () => before.commitments[rand(before.commitments.length)]?.id ?? "none";
    const start = () => (rand(3) ? 7 * 60 + rand(240) * 5 : undefined);
    const changes = mergeChanges([], Array.from({ length: 1 + rand(6) }, (_, n): DayChange => {
      switch (rand(4)) {
        case 0: return { type: "add", title: `new ${n}`, start: start(), minutes: 10 + rand(12) * 10 };
        case 1: return { type: "move", id: id(), start: start(), part: (["morning", "afternoon", "evening"] as const)[rand(3)] };
        case 2: return { type: "resize", id: id(), minutes: 10 + rand(20) * 10 };
        default: return { type: "drop", id: id(), mistake: rand(3) === 0 };
      }
    }));
    const copy = structuredClone(before);
    const placed = placeChanges(before, changes, now, activeId);
    expect(before).toEqual(copy);
    expect(placeChanges(before, changes, now, activeId)).toEqual(placed);
    if (placed.rows.length) changed++;
    for (const c of before.commitments) {
      const after = placed.plan.commitments.find((x) => x.id === c.id);
      expect(!!after || placed.rows.some((r) => r.id === c.id && r.kind === "removed")).toBe(true);
      const reopened = row0(placed, c.id)?.kind === "added";
      if ((c.completed && !reopened) || c.id === activeId || c.id.startsWith("cal-")) expect(after).toEqual(c);
      const row = placed.rows.find((r) => r.id === c.id);
      if (after && !row) expect(after).toEqual(c);
      if (row?.kind === "changed" && after!.startTime !== c.startTime) expect(parseTimeToMinutes(after!.startTime)).toBeGreaterThanOrEqual(now - 5);
    }
    const open = placed.plan.commitments.filter((c) => !c.completed);
    for (const a of open) for (const b of open) {
      if (a === b) continue;
      const overlap = parseTimeToMinutes(a.startTime) < parseTimeToMinutes(b.endTime) && parseTimeToMinutes(b.startTime) < parseTimeToMinutes(a.endTime);
      expect(overlap, `${i}: ${a.id} ${a.startTime}-${a.endTime} / ${b.id} ${b.startTime}-${b.endTime}`).toBe(false);
    }
  }
  expect(changed).toBeGreaterThan(300);
});
