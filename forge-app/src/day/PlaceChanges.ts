/**
 * Changing a day that is already planned. The mentor (or a typed line) says
 * what should change; this decides where everything goes. Times the user gave
 * are kept exactly, nothing lands in the past, and nothing disappears unseen.
 */
import { extractEntities } from "../brain/pipeline/EntityExtractor";
import { getDefaults } from "../brain/pipeline/EventDefaults";
import { displayTitle, isKept, type Commitment, type MissReason } from "../types/commitment";
import type { TimelineItem } from "../types/timeline";
import type { TodayPlan } from "../types/todayPlan";
import { formatTime, parseTimeToMinutes } from "../utils/timeUtils";

export type DayPart = "morning" | "afternoon" | "evening";

/** Minutes are day minutes: 18 * 60 is 6 PM, 25 * 60 is 1 AM tonight. */
/** `after` and `before` are ids: next to that item, wherever it ends up. */
export type DayChange =
  | { type: "add"; id?: string; title: string; start?: number; part?: DayPart; after?: string; before?: string; minutes?: number }
  | { type: "move"; id: string; start?: number; part?: DayPart; after?: string; before?: string; shift?: number }
  | { type: "resize"; id: string; minutes: number }
  | { type: "drop"; id: string; reason?: MissReason; mistake?: boolean; tomorrow?: boolean }
  /** They changed their mind: forget the other changes to it. */
  | { type: "keep"; id: string };

export type ChangeRow = {
  kind: "added" | "changed" | "let_go" | "removed";
  id: string;
  name: string;
  time: string;
  was?: string;
  /** Moved by Forge to make room, not asked for. */
  madeRoom?: boolean;
};

export type Placed = {
  plan: TodayPlan;
  rows: ChangeRow[];
  /** What moved and why, or "". */
  because: string;
  /** What could not be done, as a question to the user, or null. */
  question: string | null;
  /** The changes behind that question. */
  left: DayChange[];
};

const PARTS: Record<DayPart, [number, number]> = { morning: [4 * 60, 12 * 60], afternoon: [12 * 60, 17 * 60], evening: [17 * 60, 23 * 60] };
/** Forge itself never places anything past this. */
const LATEST = 23 * 60;
const DAY_END = 28 * 60;
const DEFAULT_MINUTES = 60;
const MIN_MINUTES = 5;
/** "now" said a moment ago is still now. */
const JUST_NOW = 5;
/** Tied to other people or places. Cancelling one isn't a broken promise. */
const EVENT = /\b(?:college|school|class(?:es)?|lecture|lab|tutorial|office|work|shift|meeting|appointment|dentist|doctor|exam|test|interview|party|wedding|flight|train|breakfast|lunch|dinner)\b/i;

type Near = { part?: DayPart; after?: string; before?: string };
type Slot = { c: Commitment; start: number; end: number };

const slug = (title: string) => title.trim().toLowerCase().replace(/\s+/g, "-");
const nameOf = (c: Commitment) => displayTitle(c).toLowerCase();
const clock = (minutes: number) => formatTime(minutes / 60);
/** "2 pm", "2:30 pm" */
export const spoken = (minutes: number) => clock(minutes).toLowerCase().replace(":00", "");
const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;
const slotOf = (c: Commitment): Slot => {
  const start = parseTimeToMinutes(c.startTime);
  const end = parseTimeToMinutes(c.endTime);
  return { c, start, end: end < start ? end + 24 * 60 : end };
};

function usualMinutes(title: string): number {
  const known = extractEntities(title)[0]?.normalized;
  return (known && getDefaults(known)?.defaultDurationMinutes) || DEFAULT_MINUTES;
}

export function isOnCalendar(c: Commitment, plan: TodayPlan): boolean {
  return c.id.startsWith("cal-") || !!plan.calendarEvents?.some((e) => e.title.toLowerCase() === c.title.toLowerCase());
}

/** Whether letting it go is breaking a promise, rather than an event being off. */
export function isPromise(c: Commitment, plan: TodayPlan): boolean {
  return !isOnCalendar(c, plan) && !(c.locked && EVENT.test(c.title));
}

/** Later words win. Added items get an id here, so they can be named again. */
export function mergeChanges(soFar: DayChange[], next: DayChange[], taken: string[] = []): DayChange[] {
  let all = [...soFar];
  for (const change of next) {
    if (change.type === "add") {
      const again = all.findIndex((a) => a.type === "add" && slug(a.title) === slug(change.title));
      if (again >= 0) {
        const old = all[again] as Extract<DayChange, { type: "add" }>;
        all[again] = { ...old, ...change, id: old.id };
        continue;
      }
      const base = `added-${slug(change.title)}`;
      const used = new Set([...taken, ...all.flatMap((a) => (a.type === "add" && a.id ? [a.id] : []))]);
      let id = base;
      for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
      all.push({ ...change, id });
      continue;
    }
    const added = all.findIndex((a) => a.type === "add" && a.id === change.id);
    if (added >= 0) {
      const add = all[added] as Extract<DayChange, { type: "add" }>;
      if (change.type === "drop") all.splice(added, 1);
      else if (change.type === "resize") all[added] = { ...add, minutes: change.minutes };
      else if (change.type === "move") {
        const { start, part, after, before, ...rest } = add;
        if (change.start !== undefined) all[added] = { ...rest, start: change.start };
        else if (change.part) all[added] = { ...rest, part: change.part };
        else if (change.after) all[added] = { ...rest, after: change.after };
        else if (change.before) all[added] = { ...rest, before: change.before };
        else if (change.shift && start !== undefined) all[added] = { ...rest, start: start + change.shift };
        else all[added] = add;
      }
      continue;
    }
    const before = all.find((a) => a.type === "move" && a.id === change.id) as Extract<DayChange, { type: "move" }> | undefined;
    all = all.filter((a) => a.type === "add" || a.id !== change.id || (change.type !== "drop" && change.type !== "keep" && a.type !== "drop" && a.type !== change.type));
    if (change.type === "keep") continue;
    if (change.type === "move" && change.shift && change.start === undefined && before) {
      if (before.start !== undefined) {
        all.push({ type: "move", id: change.id, start: before.start + change.shift });
        continue;
      }
      if (before.shift !== undefined) {
        all.push({ ...change, shift: before.shift + change.shift });
        continue;
      }
    }
    all.push(change);
  }
  return all;
}

/** Thrown by one change that can't be done; the others still go ahead. */
class CannotPlace extends Error {
  constructor(
    readonly change: DayChange,
    readonly question: string,
    /** Set when any of several changes could give way: what to ask if it is this one. */
    readonly options: { change: DayChange; question: string }[] = []
  ) {
    super(question);
  }
}

type Attempt = { slots: Slot[]; removed: Set<string>; letGo: Set<string>; asked: Set<string>; displacedBy: Map<string, string>; tomorrow: string[] };

function attempt(plan: TodayPlan, changes: DayChange[], now: number, activeId?: string): Attempt {
  const from = Math.ceil(now / 5) * 5;
  let live = plan.commitments.filter((c) => !c.completed).map(slotOf);
  const finished = plan.commitments.filter((c) => c.completed).map(slotOf);
  const out: Attempt = { slots: [], removed: new Set(), letGo: new Set(), asked: new Set(), displacedBy: new Map(), tomorrow: [] };
  const meals = plan.timeline.filter((t) => t.kind === "meal").map((t) => ({ start: parseTimeToMinutes(t.startTime), end: parseTimeToMinutes(t.endTime) }));
  const exact: (Slot & { change: DayChange })[] = [];
  const loose: (Near & { change: DayChange; c: Commitment; minutes: number })[] = [];

  const target = (change: Exclude<DayChange, { type: "add" }>): Slot | null => {
    const done = finished.find((s) => s.c.id === change.id);
    if (done) {
      if (change.type === "drop" && !isKept(done.c)) return null;
      throw new CannotPlace(change, `${nameOf(done.c)} is already done for today.`);
    }
    const slot = plan.commitments.find((c) => c.id === change.id);
    if (!slot) return null;
    if (isOnCalendar(slot, plan)) throw new CannotPlace(change, `${nameOf(slot)} is on your calendar, so i can't change it here.`);
    if (slot.id === activeId) throw new CannotPlace(change, `you're in the middle of ${nameOf(slot)}. finish it, or ask for more time there.`);
    return slotOf(slot);
  };

  // 1. What goes.
  for (const change of changes) {
    if (change.type !== "drop") continue;
    const slot = target(change);
    if (!slot) continue;
    live = live.filter((s) => s.c.id !== slot.c.id);
    if (change.mistake || !isPromise(slot.c, plan)) {
      out.removed.add(slot.c.id);
      continue;
    }
    out.letGo.add(slot.c.id);
    if (change.tomorrow) out.tomorrow.push(nameOf(slot.c));
    const c: Commitment = {
      ...slot.c,
      completed: true,
      outcome: change.tomorrow ? "notCompleted" : "skipped",
      // Fixed ones never carry over, and this one was asked to.
      ...(change.tomorrow ? { locked: false } : {}),
      ...(change.reason ? { missReason: change.reason } : {}),
    };
    finished.push({ ...slot, c });
  }

  // 2. What they named, lifted out so two things can swap places.
  const named = new Map<string, { slot: Slot; change: DayChange; timed: boolean; near?: Near }>();
  for (const change of changes) {
    if (change.type !== "move" && change.type !== "resize") continue;
    const slot = named.get(change.id)?.slot ?? target(change);
    if (!slot || out.letGo.has(change.id) || out.removed.has(change.id)) continue;
    const length = change.type === "resize" ? Math.max(MIN_MINUTES, change.minutes) : slot.end - slot.start;
    const before = named.get(change.id);
    let start = slot.start;
    let near = before?.near;
    let timed = before?.timed ?? false;
    if (change.type === "move") {
      if (change.start !== undefined || change.shift) {
        start = change.start ?? slot.start + (change.shift ?? 0);
        timed = true;
        if (start < now - JUST_NOW) throw new CannotPlace(change, `${spoken(start)} has gone. when instead?`);
      } else if (change.part || change.after || change.before) near = { part: change.part, after: change.after, before: change.before };
      else throw new CannotPlace(change, `when do you want ${nameOf(slot.c)}?`);
    } else if (!near) timed = true;
    named.set(change.id, { slot: { ...slot, start, end: start + length }, change, timed, near });
  }
  for (const { slot, change, timed, near } of named.values()) {
    live = live.filter((s) => s.c.id !== slot.c.id);
    out.asked.add(slot.c.id);
    if (near) loose.push({ change, c: slot.c, minutes: slot.end - slot.start, ...near });
    else if (timed) exact.push({ ...slot, change });
  }

  // 3. What is new.
  for (const change of changes) {
    if (change.type !== "add") continue;
    const id = change.id ?? `added-${slug(change.title)}`;
    if (plan.commitments.some((c) => c.id === id)) continue; // already on the day
    const title = change.title.trim();
    const c: Commitment = {
      id, title: title.charAt(0).toUpperCase() + title.slice(1), label: title, startTime: "", endTime: "",
      completed: false, locked: change.start !== undefined, priority: "medium",
    };
    const minutes = Math.max(MIN_MINUTES, change.minutes ?? usualMinutes(title));
    out.asked.add(id);
    if (change.start === undefined) {
      loose.push({ change, c, minutes, part: change.part, after: change.after, before: change.before });
      continue;
    }
    if (change.start < now - JUST_NOW) throw new CannotPlace(change, `${spoken(change.start)} has gone. when instead?`);
    exact.push({ c, start: change.start, end: change.start + minutes, change });
  }

  // 4. Exact times go down first, and only against what can't move.
  const down: Slot[] = [];
  for (const { change, ...slot } of exact) {
    const name = nameOf(slot.c);
    if (slot.end > DAY_END) throw new CannotPlace(change, `there's no room for ${name} before the day ends. when instead?`);
    const other = down.find((s) => overlaps(s, slot));
    if (other) throw new CannotPlace(change, `${name} and ${nameOf(other.c)} land on each other. which one gives?`);
    const firm = live.find((s) => (s.c.locked || s.c.id === activeId || isOnCalendar(s.c, plan)) && overlaps(s, slot));
    if (firm) {
      const what = nameOf(firm.c);
      throw new CannotPlace(
        change,
        firm.c.id === activeId
          ? `you're in the middle of ${what} until ${spoken(firm.end)}. when instead for ${name}?`
          : isPromise(firm.c, plan)
            ? `${what} is at ${spoken(firm.start)} and you set that time. which one gives?`
            : `${what} is until ${spoken(firm.end)}. when instead for ${name}?`
      );
    }
    down.push(slot);
  }

  // 5. Whatever they landed on moves to the nearest space.
  const free = (minutes: number, low: number, high: number, wanted: number): number | null => {
    const search = (blocked: { start: number; end: number }[]) => {
      let best: number | null = null;
      let at = low;
      for (const b of [...blocked.filter((x) => x.end > low).sort((x, y) => x.start - y.start), { start: high, end: high }]) {
        const until = Math.min(b.start, high);
        if (until - at >= minutes) {
          const start = Math.min(Math.max(wanted, at), until - minutes);
          if (best === null || Math.abs(start - wanted) < Math.abs(best - wanted)) best = start;
        }
        at = Math.max(at, b.end);
      }
      return best;
    };
    const taken = [...live, ...down];
    return search([...taken, ...meals]) ?? search(taken);
  };

  const pushed = live
    .map((s) => ({ s, by: exact.find((e) => overlaps(e, s)) }))
    .filter((p): p is { s: Slot; by: (typeof exact)[number] } => !!p.by)
    .sort((a, b) => a.s.start - b.s.start);
  live = live.filter((s) => !pushed.some((p) => p.s === s));
  for (const { s, by } of pushed) {
    const start = free(s.end - s.start, from, Math.max(LATEST, s.end), s.start);
    if (start === null) {
      const ask = (e: Slot) => `there's no room left for ${nameOf(s.c)} if ${nameOf(e.c)} is at ${spoken(e.start)}. which one gives?`;
      throw new CannotPlace(by.change, ask(by), exact.map((e) => ({ change: e.change, question: ask(e) })));
    }
    down.push({ c: s.c, start, end: start + s.end - s.start });
    out.displacedBy.set(s.c.id, nameOf(by.c));
  }

  // 6. The rest takes the first space that fits.
  for (const { change, c, minutes, part, after, before } of loose) {
    const placed = (id?: string) => (id ? [...live, ...down, ...finished].find((s) => s.c.id === id) : undefined);
    const [behind, ahead] = [placed(after), placed(before)];
    const [low, high] = part ? PARTS[part] : [behind?.end ?? 0, ahead?.start ?? LATEST];
    const first = Math.max(from, low);
    const start = free(minutes, first, Math.max(first, high), ahead ? high - minutes : first);
    if (start === null) {
      const where = part ? `in the ${part}` : ahead ? `before ${nameOf(ahead.c)}` : behind ? `after ${nameOf(behind.c)}` : "today";
      throw new CannotPlace(change, `there's no room for ${nameOf(c)} ${where}. what gives, or how long do you really need?`);
    }
    down.push({ c, start, end: start + minutes });
  }

  out.slots = [...live, ...down, ...finished.filter((s) => !out.removed.has(s.c.id))];
  return out;
}

function retime(c: Commitment, start: number, end: number): Commitment {
  return parseTimeToMinutes(c.startTime || "4:00 AM") === start && c.endTime === clock(end) && c.startTime ? c : { ...c, startTime: clock(start), endTime: clock(end) };
}

/** Commitments in their new places; breaks give way, anchors and meals stay. */
function rebuildTimeline(plan: TodayPlan, commitments: Commitment[]): TimelineItem[] {
  const old = new Map(plan.timeline.map((t) => [t.id, t]));
  const busy = commitments.filter((c) => !c.completed).map(slotOf);
  const rest = plan.timeline.flatMap((t) => {
    if (t.kind === "commitment") return [];
    if (t.kind === "anchor" || t.kind === "meal") return [t];
    let start = parseTimeToMinutes(t.startTime);
    let end = parseTimeToMinutes(t.endTime);
    for (const b of busy) {
      if (!overlaps(b, { start, end })) continue;
      if (b.start <= start) start = Math.min(end, b.end);
      else end = b.start;
    }
    if (end - start < MIN_MINUTES) return [];
    return [{ ...t, startTime: clock(start), endTime: clock(end) }];
  });
  const items = commitments.map((c): TimelineItem => ({
    ...(old.get(c.id) ?? { id: c.id, kind: "commitment" as const, title: c.title, label: c.label, priority: c.priority }),
    startTime: c.startTime, endTime: c.endTime, locked: c.locked, completed: c.completed,
  }));
  return [...rest, ...items].sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
}

/** What was agreed first stays: the newest change whose absence solves it is the one to ask about. */
function newestToGive(plan: TodayPlan, wanted: DayChange[], problem: CannotPlace, now: number, activeId?: string): { change: DayChange; question: string } {
  const newestFirst = [...problem.options].sort((a, b) => wanted.indexOf(b.change) - wanted.indexOf(a.change));
  for (const option of newestFirst) {
    try {
      attempt(plan, wanted.filter((c) => c !== option.change), now, activeId);
      return option;
    } catch (e) {
      if (!(e instanceof CannotPlace)) throw e;
    }
  }
  return problem;
}

export function placeChanges(plan: TodayPlan, changes: DayChange[], now: number, activeId?: string): Placed {
  let wanted = changes;
  const questions: string[] = [];
  const left: DayChange[] = [];
  let result: Attempt;
  for (;;) {
    try {
      result = attempt(plan, wanted, now, activeId);
      break;
    } catch (e) {
      if (!(e instanceof CannotPlace)) throw e;
      const blamed = newestToGive(plan, wanted, e, now, activeId);
      questions.push(blamed.question);
      left.push(blamed.change);
      wanted = wanted.filter((c) => c !== blamed.change);
    }
  }

  const before = new Map(plan.commitments.map((c) => [c.id, c]));
  const commitments = result.slots
    .map((s) => (s.c.completed ? s.c : retime(s.c, s.start, s.end)))
    .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
  const span = (c: Commitment) => `${c.startTime} – ${c.endTime}`;

  const rows: ChangeRow[] = [];
  for (const c of [...commitments, ...plan.commitments.filter((x) => result.removed.has(x.id))]) {
    const was = before.get(c.id);
    const row = { id: c.id, name: nameOf(c), time: span(c) };
    if (result.removed.has(c.id)) rows.push({ kind: "removed", ...row });
    else if (result.letGo.has(c.id)) rows.push({ kind: "let_go", ...row });
    else if (!was) rows.push({ kind: "added", ...row });
    else if (span(was) !== span(c)) {
      rows.push({ kind: "changed", ...row, was: was.startTime === c.startTime ? `until ${was.endTime}` : was.startTime, ...(result.asked.has(c.id) ? {} : { madeRoom: true }) });
    }
  }
  // At the same time, what goes comes before what takes its place.
  const goes = (r: ChangeRow) => (r.kind === "let_go" || r.kind === "removed" ? 0 : 1);
  rows.sort((a, b) => parseTimeToMinutes(a.time) - parseTimeToMinutes(b.time) || goes(a) - goes(b));

  const question = questions.length > 0 ? [...new Set(questions)].join(" ") : null;
  if (rows.length === 0) return { plan, rows, because: "", question, left };
  const because = [
    ...rows.filter((r) => r.madeRoom).map((r) => {
      const earlier = parseTimeToMinutes(r.time) < parseTimeToMinutes(r.was!);
      return `${result.displacedBy.get(r.id)} lands on ${r.name}, so ${r.name} moves ${earlier ? "earlier" : "later"}.`;
    }),
    ...result.tomorrow.map((name) => `i'll ask you about ${name} tomorrow.`),
  ].join(" ");
  const added = rows.filter((r) => r.kind === "added").map((r) => r.name);
  return {
    plan: {
      ...plan,
      commitments,
      timeline: rebuildTimeline(plan, commitments),
      unscheduled: plan.unscheduled.filter((u) => !added.includes(u.title.toLowerCase())),
    },
    rows,
    because,
    question,
    left,
  };
}

const short = (time: string) => time.replace(/ [AP]M/g, "");

/** The rows as the card shows them. */
export function cardLines(placed: Placed): { mark: "+" | "~" | "–"; name: string; time: string; was?: string }[] {
  return placed.rows.map((r) => {
    switch (r.kind) {
      case "added":
        return { mark: "+", name: r.name, time: short(r.time) };
      case "changed":
        return { mark: "~", name: r.name, time: short(r.time), was: short(r.was ?? "") };
      case "let_go":
        return { mark: "–", name: r.name, time: "let go" };
      case "removed":
        return { mark: "–", name: r.name, time: "removed" };
    }
  });
}
