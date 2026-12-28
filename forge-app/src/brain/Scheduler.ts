/**
 * Finds a place in the day for everything. What has a time goes there. The
 * rest goes where it fits best: around meals, with room to breathe after
 * something long, and never on top of anything.
 */
import { DEFAULT_ANCHOR_TIMES, detectAnchorType, type DayAnchorType } from "../day/DayAnchorEngine";
import { CALENDAR_ID, isOnCalendar } from "../day/Promises";
import { displayTitle, type Commitment, type PlacementReason } from "../types/commitment";
import type { TimelineItem } from "../types/timeline";
import type { TodayPlan, UnscheduledItem } from "../types/todayPlan";
import { dayMinutesNow, formatTime, parseTimeToMinutes } from "../utils/timeUtils";
import { extractEntities } from "./pipeline/EntityExtractor";
import { isSetByOthers } from "./pipeline/EventDefaults";
import type { DayEdges, FixedEvent, FlexibleTask, Slot, StructuredConstraint } from "./types";

// Times are day minutes: 18 * 60 is 6 PM, 25 * 60 is 1 AM tonight.
const HOUR = 60;
const MIDNIGHT = 24 * HOUR;
const EARLIEST = 6 * HOUR;
const LATEST = 28 * HOUR;
/** Nothing starts the moment they finish planning. */
const HEAD_START = 5;
/** Longer than this is most of a day: lunch can go inside it, and they need a real break after. */
const LONG = 4 * HOUR;
/** Shorter than this isn't worth leaving on either side of something. */
const SHORTEST = 15;

const clock = (minutes: number) => formatTime(minutes / 60);
/** The same time, in a sentence. */
const said = (minutes: number) => clock(minutes).toLowerCase();
const overlaps = (a: Slot, b: Slot) => a.start < b.end && a.end > b.start;

/** "2h", "1h 15m", "45 min" */
function short(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** The stretches of `within` that nothing taken covers. */
function gapsIn(within: Slot, taken: Slot[]): Slot[] {
  const gaps: Slot[] = [];
  let from = within.start;
  for (const { start, end } of [...taken].sort((a, b) => a.start - b.start)) {
    gaps.push({ start: from, end: Math.min(start, within.end) });
    from = Math.max(from, end);
  }
  return [...gaps, { start: from, end: within.end }].filter((g) => g.end > g.start);
}

const MEALS = { breakfast: 30, lunch: 60, dinner: 60 };
type Meal = keyof typeof MEALS;
function mealOf(title: string): Meal | null {
  const type = detectAnchorType(title);
  return type && type in MEALS ? (type as Meal) : null;
}

const KINDS: Record<string, string[]> = {
  study: ["Study", "DSA Practice", "Coding", "CAT Prep", "Competitive Exam", "Exam Prep", "Mock Test", "PYQs", "Answer Writing", "Current Affairs", "Research", "Revision", "Assignment"],
  work: ["Office", "Deep Work", "Email", "Meeting", "Standup", "Design", "Presentation", "Admin", "Project", "Client Work", "Interview"],
  home: ["Laundry", "Cooking", "Groceries", "Cleaning", "Bills", "Home Repair", "Shopping"],
};
/** Not on a full stomach. */
const ACTIVE = new Set(["Gym", "Run", "Swim", "Sport", "Yoga"]);
/** Good at any hour of the morning. */
const EARLY = new Set([...ACTIVE, "Walk", "Stretch", "Meditation", "Journal"]);
const SESSION = / \(session \d+\/(\d+)\)$/;
const plain = (title: string) => title.replace(SESSION, "");
const kindOf = (title: string) => Object.keys(KINDS).find((kind) => KINDS[kind].includes(plain(title)));

type Placed = Slot & { c: Commitment };
type Rest = Pick<TimelineItem, "kind" | "title"> & { minutes: number };
const BETWEEN_SESSIONS: Rest = { kind: "break", title: "Break", minutes: 15 };

/** The break after something with a set time, by how much it took out of them. */
function restAfter(title: string, minutes: number): Rest | null {
  if (minutes > LONG) return { kind: "recovery", title: "Recovery", minutes: 20 };
  if (kindOf(title) === "study" || title === "Deep Work") return { kind: "buffer", title: "Reset", minutes: 15 };
  return minutes >= 90 ? { kind: "break", title: "Break", minutes: 10 } : null;
}

function idFor(title: string, placed: Placed[], onCalendar = false): string {
  const base = (onCalendar ? CALENDAR_ID : "") + title.toLowerCase().replace(/\s+/g, "-");
  let id = base;
  for (let n = 2; placed.some((p) => p.c.id === id); n++) id = `${base}-${n}`;
  return id;
}

/** "office 10 to 6, lunch at 1": lunch is inside the workday, so the day is office, lunch, office. */
function splitAround(placed: Placed[]): void {
  for (let i = 0; i < placed.length; i++) {
    const outer = placed[i];
    const inner = placed.find((p) => p !== outer && p.start >= outer.start && p.end <= outer.end && p.end - p.start < outer.end - outer.start);
    if (!inner) continue;
    const pieces = [{ start: outer.start, end: inner.start }, { start: inner.end, end: outer.end }].filter((s) => s.end - s.start >= SHORTEST);
    // Two things at once, which Today points out.
    if (pieces.length === 0) continue;
    placed.splice(i, 1);
    for (const slot of pieces) placed.push({ ...slot, c: { ...outer.c, id: idFor(outer.c.title, placed, isOnCalendar(outer.c)), startTime: clock(slot.start), endTime: clock(slot.end) } });
    i = -1;
  }
}

/** Two and a half hours in two sessions is an hour and a half, then an hour. */
function sessionLengths(minutes: number, count: number): number[] {
  if (count <= 1) return [minutes];
  const each = Math.max(30, Math.round(minutes / count / 30) * 30);
  return Array.from({ length: count }, (_, i) => (i < count - 1 ? each : Math.max(30, minutes - each * (count - 1))));
}

/** Sessions are numbered by when they are, not by which was placed first. */
function numberSessions(commitments: Commitment[]): void {
  const seen = new Map<string, number>();
  for (const c of commitments) {
    const count = c.title.match(SESSION)?.[1];
    if (!count) continue;
    const title = plain(c.title);
    const n = (seen.get(title) ?? 0) + 1;
    seen.set(title, n);
    c.title = `${title} (session ${n}/${count})`;
    if (c.label) c.label = `${plain(c.label)} (session ${n}/${count})`;
  }
}

/** Whether they mean this one: "class" is College, "work" is Office, "my meeting" is "Team meeting". */
function isCalled(thing: Pick<FlexibleTask, "title" | "label">, said: string): boolean {
  const name = said.toLowerCase();
  const names = [thing.title, thing.label ?? ""].map((n) => plain(n).toLowerCase());
  return names.some((n) => ` ${n} `.includes(` ${name} `)) || extractEntities(name).pop()?.normalized === plain(thing.title);
}

/** When college or work usually is, for "gym after work" on a day without it on the plan. */
const DAY_JOB: Slot = { start: 9 * HOUR, end: 17 * HOUR };
const isDayJob = (said: string) => /^(?:college|class|school|office|work)$/i.test(said);

type Part = Exclude<StructuredConstraint["type"], "before" | "after">;
/** The times of day someone can ask for, and when each is over. */
const PARTS: Record<Part, { fits: (s: Slot) => boolean; over: number; words: string; reason?: PlacementReason }> = {
  first_thing: { fits: () => true, over: LATEST, words: "first thing", reason: "first_thing" },
  morning: { fits: (s) => s.start < 12 * HOUR, over: 12 * HOUR, words: "in the morning", reason: "morning_preference" },
  afternoon: { fits: (s) => s.start >= 12 * HOUR && s.start < 17 * HOUR, over: 17 * HOUR, words: "in the afternoon", reason: "afternoon_preference" },
  late_afternoon: { fits: (s) => s.start >= 15 * HOUR && s.end <= 19 * HOUR, over: 19 * HOUR, words: "in the late afternoon", reason: "late_afternoon" },
  // From five on when there's room then: see score.
  evening: { fits: (s) => s.end > 17 * HOUR && s.start < 22 * HOUR, over: 22 * HOUR, words: "in the evening", reason: "evening_preference" },
  night: { fits: (s) => s.start >= 20 * HOUR, over: LATEST, words: "at night" },
};
const partOf = ({ type }: StructuredConstraint) => (type === "before" || type === "after" ? null : PARTS[type]);
const isBed = (c: StructuredConstraint) => c.type === "before" && /^bed(?:time)?$/i.test(c.target ?? "");

/** "read before bed" is how the day ends. "finish the report before bed" is work with a limit. */
const isWindDown = (t: FlexibleTask) =>
  t.constraints.some(isBed) && (t.estimatedMinutes ?? HOUR) <= HOUR && !kindOf(t.title) && !/\b(?:finish|complete|submit)\b/i.test(displayTitle(t));

/** "call mom before gym", when Forge finds the time for both: gym goes after the call. */
function putInOrder(wanted: FlexibleTask[], longestFirst: boolean): FlexibleTask[] {
  const tasks = wanted.map((t) => ({ ...t, constraints: [...t.constraints] }));
  for (const first of tasks) {
    first.constraints = first.constraints.filter((c) => {
      const then = c.type === "before" && c.target ? tasks.find((t) => t !== first && isCalled(t, c.target!)) : undefined;
      then?.constraints.push({ type: "after", target: displayTitle(first) });
      return !then;
    });
  }
  // What can only go in some places first, then what they asked Forge to protect.
  const rank = (t: FlexibleTask) => {
    if (longestFirst) return -(t.estimatedMinutes ?? HOUR);
    return t.after !== undefined || t.before !== undefined || t.constraints.length > 0 ? 0 : t.priority ? 1 : 2;
  };
  const ordered: FlexibleTask[] = [];
  const add = (task: FlexibleTask, waiting: FlexibleTask[]) => {
    if (ordered.includes(task) || waiting.includes(task)) return;
    for (const { type, target } of [...task.constraints, ...(task.prefers ?? [])]) {
      if (type === "after" && target) tasks.filter((t) => isCalled(t, target)).forEach((t) => add(t, [...waiting, task]));
    }
    ordered.push(task);
  };
  [...tasks].sort((a, b) => rank(a) - rank(b)).forEach((t) => add(t, []));
  return [...ordered.filter((t) => !isWindDown(t)), ...ordered.filter(isWindDown)];
}

type Day = Partial<DayEdges> & { now: Date };
type Try = {
  longestFirst?: boolean;
  /** Lunch and dinner this much later than usual. */
  later?: number;
};
/** When something is left out, these are tried in turn. */
const TRIES: Try[] = [{ longestFirst: true }, { later: 30 }, { later: 60 }, { longestFirst: true, later: 60 }];

export function scheduleDay(fixed: FixedEvent[], wanted: FlexibleTask[], day: Day): TodayPlan {
  let best = arrange(fixed, wanted, day, {});
  for (const how of TRIES) {
    if (best.wrong === 0) break;
    const other = arrange(fixed, wanted, day, how);
    if (other.wrong < best.wrong) best = other;
  }
  return best.plan;
}

/** `wrong` is how far the plan is from what they asked for. */
function arrange(fixed: FixedEvent[], wanted: FlexibleTask[], { now, wake, bed, free = [], busy = [] }: Day, { longestFirst = false, later = 0 }: Try): { plan: TodayPlan; wrong: number } {
  const minute = dayMinutesNow(now);
  const placed: Placed[] = [];
  const unscheduled: UnscheduledItem[] = [];
  let breaks: (Slot & Rest)[] = [];
  let wrong = 0;

  const put = ({ title, label, onCalendar }: Pick<FixedEvent, "title" | "label" | "onCalendar">, { start, end }: Slot, more: Pick<Commitment, "locked" | "priority" | "placementReasons">) =>
    placed.push({ start, end, c: { id: idFor(title, placed, onCalendar), title, label, startTime: clock(start), endTime: clock(end), completed: false, ...more } });
  const rest = (start: number, what: Rest | null) => what && breaks.push({ start, end: start + what.minutes, ...what });

  // What has a time of its own.
  for (const event of fixed) {
    const start = parseTimeToMinutes(event.startTime);
    let end = parseTimeToMinutes(event.endTime);
    if (end < start) end += MIDNIGHT;
    if (end <= minute) {
      unscheduled.push({ title: displayTitle(event), reason: `${said(start)} – ${said(end)} has already passed today` });
      continue;
    }
    // On right now: the part that's left.
    put(event, { start: Math.max(start, minute), end }, { locked: true, priority: "high" });
    rest(end, restAfter(event.title, end - start));
  }
  splitAround(placed);

  const anchors = Object.fromEntries(Object.entries(DEFAULT_ANCHOR_TIMES).map(([type, at]) => [type, parseTimeToMinutes(at)])) as Record<DayAnchorType, number>;
  Object.assign(anchors, wake !== undefined && { wake }, bed !== undefined && { bedtime: bed });
  const opens = Math.max(EARLIEST, wake ?? 0, Math.ceil((minute + HEAD_START) / 15) * 15);
  // Past midnight only when they'll be up: a bedtime they gave, or something that ends then.
  const closes = Math.min(LATEST, bed ?? Math.max(MIDNIGHT, ...placed.filter((p) => p.start < MIDNIGHT).map((p) => p.end)));

  // Dinner a little later is still before bed.
  for (const meal of ["lunch", "dinner"] as const) anchors[meal] += Math.min(later, Math.max(0, closes - anchors[meal] - MEALS[meal]));

  let meals: (Slot & { type: Meal })[] = [];
  /** Kept for the last things before bed. */
  let kept = 0;

  /** When the thing they named is, or usually is. Null when nothing goes by that name. */
  const whenIs = (said: string): Slot | null => {
    if (/^wake$/i.test(said)) return { start: opens, end: opens };
    const those = placed.filter((p) => isCalled(p.c, said));
    if (those.length > 0) return { start: Math.min(...those.map((p) => p.start)), end: Math.max(...those.map((p) => p.end)) };
    const meal = mealOf(said);
    if (meal) return { start: anchors[meal], end: anchors[meal] + MEALS[meal] };
    return isDayJob(said) ? DAY_JOB : null;
  };
  const allows = (c: StructuredConstraint, slot: Slot): boolean => {
    const part = partOf(c);
    if (part) return part.fits(slot);
    const other = c.target && !isBed(c) ? whenIs(c.target) : null;
    return !other || (c.type === "before" ? slot.end <= other.start : slot.start >= other.end);
  };

  const lastBefore = <T extends Slot>(all: T[], start: number): T | undefined => all.filter((s) => s.end <= start).sort((a, b) => b.end - a.end)[0];
  const isLikeLast = (title: string, last: Placed | undefined, start: number) => !!last && start - last.end <= HOUR && !!kindOf(title) && kindOf(last.c.title) === kindOf(title);

  function reasonsFor(task: FlexibleTask, { start }: Slot): PlacementReason[] {
    const last = lastBefore(placed, start);
    const pause = lastBefore(breaks, start);
    const reasons: PlacementReason[] = [];
    if (pause && start - pause.end < 30 && pause.end > (last?.end ?? 0)) reasons.push("after_recovery");
    if (task.constraints.some((c) => c.type === "before" && /^dinner$/i.test(c.target ?? ""))) reasons.push("before_dinner");
    if (task.constraints.some(isBed)) reasons.push("before_bedtime");
    for (const c of task.constraints) reasons.push(...[partOf(c)?.reason ?? []].flat());
    if (isLikeLast(task.title, last, start) && plain(last!.c.title) !== plain(task.title)) reasons.push("near_related");
    return reasons;
  }

  const isEvening = (c: StructuredConstraint) => c.type === "evening";

  /** What's wrong with a place, though there's room in it. */
  function drawbacks(task: FlexibleTask, { start, end }: Slot): number {
    const next = placed.filter((p) => p.start >= end).sort((a, b) => a.start - b.start)[0];
    // They have to get ready for it, and get there.
    const rushed = next && isSetByOthers(plain(next.c.title), displayTitle(next.c)) && next.start - end < HOUR ? 50 : 0;
    const full = ACTIVE.has(plain(task.title)) && mealTimes().some((m) => start >= m.end && start - m.end < HOUR) ? 30 : 0;
    // Twenty for each hour past nine in the evening.
    return rushed + full + Math.max(0, end - 21 * HOUR) / 3;
  }

  /** How good a place is, for a task held to these rules. The earliest of the best wins. */
  function score(task: FlexibleTask, { start, end }: Slot, rules: StructuredConstraint[]): number {
    const meal = mealOf(task.title);
    if (meal) return -Math.abs(start - anchors[meal]);
    if (isWindDown(task)) {
      const others = Math.max(whenIs("dinner")!.end, ...placed.filter((p) => p.start < closes).map((p) => p.end));
      return start >= others ? LATEST - start : start - LATEST;
    }
    const tooEarly = rules.some(isEvening) && start < 17 * HOUR ? LATEST : 0;
    // "after college" is soon after it, and "in the morning" is early in it.
    if (task.after !== undefined || rules.some((c) => c.type !== "before")) return -start - tooEarly;

    let points = 0;
    const last = lastBefore(placed, start);
    if (rules.some(isBed) && start >= whenIs("dinner")!.end) points += 90;
    if (reasonsFor(task, { start, end }).includes("after_recovery")) points += 30;
    if (last && last.end - last.start >= 6 * HOUR && start - last.end < 30) points -= 25;
    if (isLikeLast(task.title, last, start)) points += 15;
    if (start < 8 * HOUR && !EARLY.has(plain(task.title)) && !rules.some((c) => c.type === "before")) points -= 40;
    points -= drawbacks(task, { start, end });
    return points;
  }

  const isMeal = (task: FlexibleTask) => mealOf(task.title) !== null;
  const mealTimes = (): Slot[] => [...meals, ...placed.filter((p) => mealOf(p.c.title))];
  const firstFor = (task: FlexibleTask) => Math.max(opens, task.after ?? 0, isWindDown(task) ? 17 * HOUR : 0);
  /** The stretches a task could go in. */
  function roomFor(task: FlexibleTask): Slot[] {
    const from = firstFor(task);
    const until = Math.min(closes - (isWindDown(task) || isMeal(task) ? 0 : kept), task.before ?? LATEST);
    const within = (s: Slot) => ({ start: Math.max(from, s.start), end: Math.min(until, s.end) });
    const stretches = free.length > 0 && !isMeal(task) ? free : [{ start: from, end: until }];
    const gaps = stretches.flatMap((s) => gapsIn(within(s), [...placed, ...meals, ...busy, ...(isMeal(task) ? [] : breaks)]));
    // Lunch goes inside a day at the office, though not in its first or last hour.
    const long = isMeal(task) ? placed.filter((p) => p.end - p.start > LONG) : [];
    return [...gaps, ...long.flatMap((l) => gapsIn(within({ start: l.start + HOUR, end: l.end - HOUR }), placed.filter((p) => p !== l)))];
  }

  function bestPlace(task: FlexibleTask, minutes: number): Slot | null {
    const room = roomFor(task);
    const from = firstFor(task);
    for (const rules of task.prefers?.length ? [[...task.constraints, ...task.prefers], task.constraints] : [task.constraints]) {
      // On the half hour when it can be, to the five minutes when it can't.
      for (const step of [Math.min(30, Math.max(minutes, 15)), 5]) {
        const places: Slot[] = [];
        for (const gap of room) {
          const starts = step === 5 || gap.start === from ? [gap.start] : [];
          for (let s = Math.ceil(gap.start / step) * step; s < gap.end; s += step) starts.push(s);
          places.push(...starts.map((start) => ({ start, end: start + minutes })).filter((s) => s.end <= gap.end && rules.every((c) => allows(c, s))));
        }
        const scored = places.map((slot) => ({ slot, points: score(task, slot, rules) }));
        // Lunch can be a little late sooner than a little early.
        const later = isMeal(task) ? -1 : 1;
        scored.sort((a, b) => b.points - a.points || later * (a.slot.start - b.slot.start));
        if (scored.length > 0) return scored[0].slot;
      }
    }
    return null;
  }

  function whyNoRoom(task: FlexibleTask, minutes: number): string {
    const { after, before } = task;
    const gone = (what: string) => `${what} has already passed today`;
    const meal = mealOf(task.title);
    if (before !== undefined && before - minutes < opens) return gone(meal ? `${said(anchors[meal])} – ${said(anchors[meal] + minutes)}` : said(before));
    const over = task.constraints.map(partOf).find((part) => part && part.over <= opens);
    if (over) return gone(over.words.replace(/^in /, ""));
    if (isWindDown(task)) return "no room before bed";

    const longest = Math.max(0, ...roomFor({ ...task, after: undefined, before: undefined }).map((g) => g.end - g.start));
    if (longest < 5) return "no time left today";
    if (longest < minutes) return `needs ${short(minutes)} but the longest free gap left is ${short(longest)}`;
    const between = after !== undefined && before !== undefined ? [`between ${said(after)} and ${said(before)}`] : [];
    const one = after !== undefined ? [`after ${said(after)}`] : before !== undefined ? [`before ${said(before)}`] : [];
    const parts = task.constraints.map((c) => partOf(c)?.words ?? `${c.type} ${isBed(c) ? "bed" : (c.target ?? "").toLowerCase()}`);
    return `no room ${[...(between.length > 0 ? between : one), ...parts].join(" and ")}`;
  }

  function place(task: FlexibleTask): void {
    const lengths = sessionLengths(task.estimatedMinutes ?? HOUR, task.sessionCount ?? 1);
    lengths.forEach((minutes, i) => {
      const session = lengths.length > 1 ? ` (session ${i + 1}/${lengths.length})` : "";
      const one = { ...task, title: task.title + session, label: task.label && task.label + session };
      const slot = bestPlace(one, minutes);
      if (!slot) {
        unscheduled.push({ title: displayTitle(one), reason: whyNoRoom(one, minutes) });
        wrong += task.priority ? 10 : 1;
        return;
      }
      const theirs = task.after !== undefined || task.before !== undefined || task.constraints.length > 0;
      if (task.prefers?.some((c) => !allows(c, slot)) || (!isMeal(task) && !theirs && drawbacks(one, slot) > 30)) wrong += 0.1;
      if (isMeal(task)) put(one, slot, { locked: true, priority: "high" });
      else put(one, slot, { locked: false, priority: "medium", placementReasons: reasonsFor(one, slot) });
      if (i < lengths.length - 1) rest(slot.end, BETWEEN_SESSIONS);
    });
  }

  wanted.filter(isMeal).forEach(place);
  splitAround(placed);
  for (const { start, c } of placed) {
    const type = detectAnchorType(c.title);
    if (type) anchors[type] = start;
  }
  // Meals they didn't mention still get their time, unless they'll be in the middle of something then.
  meals = (Object.keys(MEALS) as Meal[])
    .map((type) => ({ type, start: anchors[type], end: anchors[type] + MEALS[type] }))
    .filter(({ type, start, end }) => ![...fixed, ...wanted].some((t) => mealOf(t.title) === type) && !placed.some((p) => p.start <= (start + end) / 2 && p.end >= (start + end) / 2));
  breaks = breaks.filter((b) => !placed.some((p) => mealOf(p.c.title) && overlaps(b, p)));

  const tasks = putInOrder(wanted.filter((t) => !isMeal(t)), longestFirst);
  kept = tasks.filter(isWindDown).reduce((sum, t) => sum + (t.estimatedMinutes ?? HOUR), 0);
  tasks.forEach(place);

  placed.sort((a, b) => a.start - b.start || a.end - b.end);
  const commitments = placed.map((p) => p.c);
  numberSessions(commitments);

  const span = ({ start, end }: Slot) => ({ startTime: clock(start), endTime: clock(end) });
  const timeline: (Slot & { item: TimelineItem })[] = [
    ...(Object.entries(anchors) as [DayAnchorType, number][]).map(([type, at]) => ({ start: at, end: at, item: { id: `anchor-${type}`, kind: "anchor" as const, title: type, ...span({ start: at, end: at }), locked: true, anchorType: type } })),
    ...meals.map((m) => ({ ...m, item: { id: `meal-${m.type}`, kind: "meal" as const, title: m.type[0].toUpperCase() + m.type.slice(1), ...span(m), locked: true } })),
    ...placed.map(({ start, end, c }) => ({ start, end, item: { id: c.id, kind: "commitment" as const, title: c.title, label: c.label, startTime: c.startTime, endTime: c.endTime, locked: c.locked, completed: false } })),
    ...breaks.map((b, i) => ({ ...b, item: { id: `rest-${i + 1}`, kind: b.kind, title: b.title, ...span(b), locked: false } })),
  ];
  return { plan: { commitments, timeline: timeline.sort((a, b) => a.start - b.start).map((t) => t.item), unscheduled, status: "draft" }, wrong };
}
