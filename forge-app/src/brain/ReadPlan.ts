/**
 * From what they said to the things to plan: what each one is called, when it
 * is, what it goes before or after, and what isn't for today.
 */
import type { UnscheduledItem } from "../types/todayPlan";
import { A_TIME, asClock, waitsAsClock } from "../utils/spokenTime";
import { dayMinutesNow, formatTime } from "../utils/timeUtils";
import { readDay } from "./pipeline/DayEdges";
import { DAY_JOB_START, isSetByOthers, isWholeDay, usualHours, usualMinutes, usualPlace } from "./pipeline/EventDefaults";
import { inEnglish } from "./pipeline/Hinglish";
import { activityIn, nameOf, withoutIt } from "./pipeline/Naming";
import { isOff, isPast } from "./pipeline/NotDoing";
import { readOtherDay } from "./pipeline/OtherDay";
import { readPlace } from "./pipeline/Place";
import { splitSentences } from "./pipeline/SentenceSplitter";
import { readWhen, type When } from "./pipeline/When";
import type { BrainInput, DayEdges, FixedEvent, FlexibleTask, Slot, StructuredConstraint } from "./types";

export type Reading = DayEdges & {
  fixed: FixedEvent[];
  tasks: FlexibleTask[];
  /** What isn't for today, and why. */
  left: UnscheduledItem[];
};

type About = Pick<BrainInput, "agreed" | "afterSleep"> & { now: Date };

/** One thing as they said it, with what they said around it. */
type Thing = {
  said: string;
  /** Said of several things at once: "in the evening, gym and dsa". */
  around: string;
  /** "tomorrow", when it isn't for today. */
  day?: string;
  sentence: number;
  /** In a list with things Forge knows. */
  listed: boolean;
};

const SMALL_WORDS =
  "and|then|so|but|also|plus|i|i'm|im|i'll|we|will|be|am|is|are|it|it's|its|that|that's|the|my|a|at|on|in|by|from|for|to|around|about|maybe|only|just|not|no|please|today|tonight|aaj|" +
  "back|leave|leaving|home|reach|reaching|return|returning|get|gets|out|off|over|done|starts?|starting|ends?|ending|finish|finishes|later|sometime|anytime|should|would|probably|latest|all|both|everything|each|or|less|more|" +
  "still|need|needs|take|takes|it'll|it'd";
/** Nothing but words about when: "in the evening", "it's at 6". */
const ONLY_WHEN = new RegExp(`^(?:[^a-z0-9]|\\b(?:${SMALL_WORDS})\\b)*$`, "i");
/** "submit it by 5", "do it at 6": about the thing before it, and nothing new. */
const JUST_IT = /\b(?:(?:submit|send|finish|complete|do|doing|wrap\s+up)\s+(?:it|them|that|this)\b(?:\s+(?:in|off)\b)?|get\s+(?:it|them|that)\s+done\b)/gi;
/** Going out isn't the end of anything. */
const SETS_OFF = /\bleav(?:e|ing)\s+(?:the\s+)?(?:home|house)\b/i;
/** "back by 4", "leave at 7": when the thing before it ends. */
const LEAVING = /\b(?:back|leav(?:e|ing)|home|return(?:ing)?|out|done|over|free|ends?|ending|finish(?:es)?)\b/i;
const TODAY = /\b(?:today|tonight|aaj)\b/i;
const NOT = /^\W*(?:and\s+|but\s+)?not\b/i;
const ALL = /\b(?:all|both|everything)\b/i;
/** Why, not what: "because exam on friday". */
const REASON = /^\W*(?:because|cause|cuz|coz)\b/i;

/** What a part of a sentence is, when it names nothing: "in the evening" (a place), "6pm" (a time), "back by 4" (an end). */
function clauseIn(part: string, now: number): "place" | "time" | "length" | "end" | "nothing" | null {
  const { where, rest } = readPlace(part);
  if (activityIn(rest)) return null;
  const when = readWhen(rest, { entity: null, now });
  if (!ONLY_WHEN.test(when.rest)) return null;
  const clock = [when.start, when.end, when.after, when.before].some((t) => t !== undefined);
  if (clock && SETS_OFF.test(part)) return null;
  if (clock && LEAVING.test(part)) return "end";
  if (when.start !== undefined || when.end !== undefined) return "time";
  if (clock || where.length > 0) return "place";
  return when.minutes !== undefined ? "length" : "nothing";
}

const timesIn = (said: string, now: number) => {
  const { rest } = readPlace(said);
  return readWhen(rest, { entity: activityIn(rest)?.entity ?? null, now });
};
const isSet = ({ said }: Thing) => {
  const activity = activityIn(readPlace(said).rest);
  return activity !== null && isSetByOthers(activity.entity, said);
};

/** Each thing they mention, with the times and places they said next to it. */
function thingsIn(text: string, { now, afterSleep }: About): Thing[] {
  const minute = dayMinutesNow(now);
  const sentences = splitSentences(text);
  const knows = (part: string) => activityIn(readPlace(part).rest) !== null;
  /** A list, one to a line. */
  const lines = /\n/.test(text.trim()) && sentences.some((parts) => parts.some(knows));

  const things: Thing[] = [];
  let around = "";
  let day: string | undefined;
  /** A line of its own holds for the lines under it: "evening". */
  let heading = false;

  sentences.forEach((parts, sentence) => {
    if (!heading) [around, day] = ["", undefined];
    const listed = lines || parts.some(knows);
    const others = parts
      .filter((part) => !REASON.test(part) || knows(part))
      .map((part) => readOtherDay(part, now, afterSleep))
      .map((other) => ({ ...other, rest: other.rest.replace(JUST_IT, " ") }));
    const clauses = others.map(({ rest }) => clauseIn(rest, minute));
    const alone = clauses.every((c) => c !== null);
    let waiting = "";

    others.forEach(({ day: other, before, rest }, i) => {
      const last = things[things.length - 1];
      const mine = last && (last.sentence === sentence || alone) ? last : undefined;
      const more = clauses.slice(i + 1).includes(null);
      const leads = before !== null && ONLY_WHEN.test(before);
      if (TODAY.test(rest) || (before !== null && !other)) day = undefined;
      if (leads && other) day = other;

      const clause = clauses[i];
      if (clause === null) {
        things.push({ said: `${rest} ${waiting}`.trim(), around, day: other ?? day, sentence, listed });
        // "gym and dsa tomorrow" is both.
        if (other && !leads && mine && /^and\b/i.test(rest) && isBare(mine, minute)) mine.day = other;
        waiting = "";
      } else if (clause === "end") {
        const set = [...things].reverse().find((t) => isSet(t) && timesIn(t.said, minute).end === undefined);
        if (set) set.said += ` · ${rest}`;
        else around = `after ${rest.match(new RegExp(A_TIME, "i"))![0]}`;
      } else if (clause === "time" || clause === "length") {
        const has = mine && timesIn(mine.said, minute);
        const lacks = has && has.end === undefined && (clause === "time" ? has.start : has.minutes) === undefined;
        if (lacks) mine!.said += ` · ${rest}`;
        else waiting += ` · ${rest}`;
      } else if (clause === "place") {
        const theirs = things.filter((t) => t.sentence === sentence);
        if (ALL.test(rest) && theirs.length > 0) theirs.forEach((t) => (t.said += ` · ${rest}`));
        else if (mine && (NOT.test(rest) || (!more && !(lines && alone)))) mine.said += ` · ${rest}`;
        else around = rest;
      }
      if (alone) heading = true;
    });
    if (!alone && !lines) heading = false;
  });
  return things;
}

type Item = {
  title: string;
  label?: string;
  entity: string | null;
  /** All they said about it, for guessing its hours. */
  words: string;
  when: Omit<When, "rest">;
  where: StructuredConstraint[];
  prefers: StructuredConstraint[];
  day?: string;
  /** Only says when it can't be: "no meetings before 10". */
  limit: boolean;
  again: boolean;
  /** Where it goes was said first: "after college gym". */
  placeFirst: boolean;
  sentence: number;
};

const hasLimits = ({ when, where }: Pick<Item, "when" | "where">) => when.after !== undefined || when.before !== undefined || where.length > 0;
const hasTime = ({ when }: Pick<Item, "when">) => when.start !== undefined || when.end !== undefined;

/** Named, and nothing more: the "gym" in "gym and dsa tomorrow". */
function isBare(thing: Thing, now: number): boolean {
  const { where, rest } = readPlace(thing.said);
  const when = readWhen(rest, { entity: null, now });
  return !hasLimits({ when, where }) && !hasTime({ when }) && !TODAY.test(thing.said) && !isSet(thing);
}

const REFUSES = /\b(?:no|not|don'?t|do not|never)\b/i;
const THEN = /^\W*(?:(?:and|so|but)\s+)*(?:then|followed\s+by)\b/i;

/** "all day", "all morning": most of it. */
const ALL_OF = /\b(?:all|the\s+whole|whole|the\s+entire|entire|full)\s+(day|morning|afternoon|evening|night)(?:\s+long)?\b/i;
const HALF_A_DAY = /\bhalf\s+(?:a\s+|the\s+)?day\b/i;
/** "read a bit", but not "a bit later". */
const A_BIT = /\ba\s+(?:little\s+)?(?:bit|little)\b(?!\s+(?:late|early|tired|busy|more|less|[a-z]+er)\b)/i;

/** How long, said without a number. */
function roughly(said: string, wholeDay: boolean): Pick<When, "minutes" | "sessions"> {
  const all = said.match(ALL_OF)?.[1].toLowerCase();
  if (all === "day") return wholeDay ? {} : { minutes: 6 * 60, sessions: 3 };
  if (all) return { minutes: 3 * 60 };
  if (HALF_A_DAY.test(said)) return { minutes: 4 * 60 };
  return A_BIT.test(said) ? { minutes: 30 } : {};
}

/** What one thing is and when, or "off" when they aren't doing it. Null when it's only talk. */
function readThing(thing: Thing, previous: Item | undefined, since: number | undefined, { now, agreed }: About): Item | "off" | null {
  if (isPast(thing.said)) return null;
  const minute = dayMinutesNow(now);
  const last = previous && !previous.day ? previous.label ?? previous.title : undefined;
  const said = last ? withoutIt(thing.said, last) : thing.said;
  const words = `${thing.around} ${said}`;
  const { where, rest } = readPlace(said.replace(ALL_OF, (_, part: string) => (/^day$/i.test(part) ? " · " : ` · ${part} `)).replace(HALF_A_DAY, " · "));
  const activity = activityIn(rest);
  const refuses = activity !== null && REFUSES.test(rest.slice(0, activity.start));
  const about = { entity: activity?.entity ?? null, now: minute, words, previous: since };
  const when = readWhen(rest, { ...about, no: refuses && isOff(rest.slice(0, activity.start), "") });
  if (when.minutes === undefined) Object.assign(when, roughly(said, isWholeDay(about.entity, words)));

  const timed = [when.start, when.end, when.after, when.before, when.minutes].some((t) => t !== undefined);
  const name = nameOf(when.rest, { timed, listed: thing.listed || where.length > 0, agreed });
  if (!name) return null;

  let limit = false;
  if (isOff(when.rest.slice(0, name.start), when.rest.slice(name.end))) {
    // "no gym before 5" is gym after 5, and "back from college at 4" is college until 4.
    const still = refuses ? !hasTime({ when }) && (when.after ?? when.before) !== undefined : when.start === undefined && (when.end ?? 0) > minute;
    if (!still) return "off";
    limit = refuses && isSetByOthers(about.entity, words);
  }

  if (!hasTime({ when }) && !hasLimits({ when, where }) && thing.around) {
    const given = readPlace(thing.around);
    where.push(...given.where);
    const { after, before } = readWhen(given.rest, { ...about, words: thing.around });
    Object.assign(when, { after, before });
  }
  const { rest: _, ...times } = when;
  return {
    title: name.title,
    label: name.label,
    entity: about.entity,
    words,
    when: times,
    // "dsa after that" is after the thing they said before it.
    where: where.flatMap((w) => (w.target === "that" ? (last ? [{ ...w, target: last }] : []) : [w])),
    prefers: last && THEN.test(thing.said) && when.start === undefined ? [{ type: "after", target: last }] : [],
    day: thing.day,
    limit,
    again: /\bagain\b/i.test(thing.said),
    placeFirst: hasLimits({ when, where }) && ONLY_WHEN.test(when.rest.slice(0, name.start)) && when.rest.slice(0, name.start).includes("·"),
    sentence: thing.sentence,
  };
}

/** "after college gym, dsa and read" and "gym, dsa and read after college" say it about all three. */
function share(list: Item[]): void {
  const open = (i: Item) => !hasTime(i) && !hasLimits(i) && !isSetByOthers(i.entity, i.words) && !usualHours(i.entity, i.words);
  const last = list[list.length - 1];
  const saidLast = hasLimits(last) && !last.placeFirst;
  const from = saidLast ? list.length - 1 : list.map((i) => i.placeFirst).lastIndexOf(true);
  if (from < 0 || hasTime(list[from])) return;
  const { where, when } = list[from];
  for (const to of saidLast ? list.slice(0, from).reverse() : list.slice(from + 1)) {
    if (!open(to)) return;
    to.where = where.filter((w) => w.target !== to.title);
    to.when = { ...to.when, after: when.after, before: when.before };
  }
}

const differ = <T>(a: T | undefined, b: T | undefined) => a !== undefined && b !== undefined && a !== b;
const least = (a: number | undefined, b: number | undefined) => (a === undefined ? b : b === undefined ? a : Math.min(a, b));
const most = (a: number | undefined, b: number | undefined) => (a === undefined ? b : b === undefined ? a : Math.max(a, b));

/** "2 hours of dsa, dsa before 5" is one dsa. Two times, two lengths or two names are two things. */
function isSameThing(a: Item, b: Item): boolean {
  if (a.title !== b.title || a.day !== b.day || b.again || differ(a.label, b.label) || differ(a.when.start, b.when.start)) return false;
  if (isWholeDay(a.entity, a.words) || a.limit || b.limit) return true;
  const said = (i: Item) => hasTime(i) || hasLimits(i) || i.when.minutes !== undefined;
  return !differ(a.when.minutes, b.when.minutes) && (a.sentence !== b.sentence || said(a) || said(b));
}

function together(items: Item[]): Item[] {
  const kept: Item[] = [];
  for (const item of items) {
    const same = kept.find((k) => isSameThing(k, item));
    if (!same) {
      kept.push({ ...item });
      continue;
    }
    same.label ??= item.label;
    same.words += ` ${item.words}`;
    same.limit &&= item.limit;
    same.where = [...same.where, ...item.where];
    same.prefers = [...same.prefers, ...item.prefers];
    same.when = { ...item.when, ...Object.fromEntries(Object.entries(same.when).filter(([, v]) => v !== undefined)), after: most(same.when.after, item.when.after), before: least(same.when.before, item.when.before) };
  }
  return kept.filter((k) => !k.limit);
}

/** Longer than this and "study till 10" says when to stop, not how long for. */
const LONGEST_STRETCH = 4 * 60;
/** They're away from here until the next thing with a time: "leave for the airport at 6, flight at 9". */
const LEAVES = /^(?:leave|flight)\b/i;
const PARTS_OF_DAY: Partial<Record<StructuredConstraint["type"], [number, number]>> = { morning: [DAY_JOB_START, 12 * 60], afternoon: [12 * 60, 17 * 60] };

/** How long it takes: as they said, or a fair guess. "2 assignments" are an hour each. */
const lengthOf = ({ title, label, entity, words, when }: Item) =>
  when.minutes ?? usualMinutes(entity, entity ? words : title, when.start === undefined ? undefined : when.start / 60) * Number(label?.match(/^[2-4](?= )/)?.[0] ?? 1);

/** When it starts and ends, or null when Forge has to find a place for it. */
function hoursOf(item: Item, from: number): [number, number] | null {
  const { entity, words, where } = item;
  const { start, end, minutes } = item.when;
  const usual = lengthOf(item);
  if (start !== undefined) return [start, end ?? start + usual];
  if (isWholeDay(entity, words)) {
    if (end !== undefined) return [end > DAY_JOB_START ? DAY_JOB_START : end - 60, end];
    const part = minutes === undefined && where.map((w) => PARTS_OF_DAY[w.type]).find(Boolean);
    return part || [DAY_JOB_START, DAY_JOB_START + usual];
  }
  if (end === undefined) return null;
  if (isSetByOthers(entity, words)) return [end - usual, end];
  return end > from && end - from <= LONGEST_STRETCH ? [from, end] : null;
}

function asTask(item: Item): FlexibleTask {
  const { title, label, entity, words, when, where } = item;
  const estimatedMinutes = lengthOf(item);
  const prefers = item.prefers.length > 0 || hasLimits(item) ? item.prefers : usualPlace(entity);
  const task: FlexibleTask = { title, label, estimatedMinutes, sessionCount: when.sessions, after: when.after, before: when.before ?? when.end, constraints: where, prefers };
  const meal = usualHours(entity, words);
  if (!meal?.always) return task;
  return { ...task, after: most(meal.from, task.after), before: task.before ?? meal.to + estimatedMinutes };
}

export function readPlan(said: string, about: About): Reading {
  const minute = dayMinutesNow(about.now);
  const { rest, ...edges } = readDay(waitsAsClock(inEnglish(asClock(said)), minute), minute);

  let items: Item[] = [];
  /** The last thing was off, so "and dsa" after "skip gym" is too. */
  let off = false;
  /** The last time they gave: "work 9 to 6, gym after, meet riya at 8" is still going forward. */
  let since: number | undefined;
  for (const thing of thingsIn(rest, about)) {
    if (off && /^and\b/i.test(thing.said) && isBare(thing, minute)) continue;
    const item = readThing(thing, items[items.length - 1], since, about);
    off = item === "off" && !TODAY.test(thing.said);
    if (item === "off") {
      const title = activityIn(thing.said)?.entity;
      if (title && !hasLimits({ when: {}, where: readPlace(thing.said).where })) items = items.filter((i) => i.title !== title);
    } else if (item) {
      items.push(item);
      since = item.when.start ?? item.when.after ?? since;
      if (/^and\b/i.test(thing.said)) share(items.filter((i) => i.sentence === item.sentence));
    }
  }

  const all = together(items);
  const today = all.filter((i) => !i.day);
  const isMeal = (i: Item) => usualHours(i.entity, i.words)?.always === true;
  today.forEach((item, i) => {
    // "gym, dinner" is gym first.
    const meal = today.slice(i + 1).find(isMeal);
    if (meal && !isMeal(item) && !hasLimits(item) && item.prefers.length === 0) item.prefers = [{ type: "before", target: meal.title }];
    const leaving = /^pack\b/i.test(item.title) && today.find((other) => LEAVES.test(other.title));
    if (leaving && !hasLimits(item)) item.prefers = [{ type: "before", target: leaving.title }];
  });
  const fixed: FixedEvent[] = [];
  const tasks: FlexibleTask[] = [];
  const timed: (Slot & { title: string })[] = [];
  const isAt = ({ title, label }: Item, start: number, end: number) => {
    fixed.push({ title, label, startTime: formatTime(start / 60), endTime: formatTime(end / 60) });
    timed.push({ title, start, end });
  };
  let from = minute;
  let job: [number, number] | null = null;
  const isTrip = (item: Item) => /^commute\b/i.test(item.title) && !hasTime(item);
  for (const item of [...today.filter((i) => !isTrip(i)), ...today.filter(isTrip)]) {
    const hours = hoursOf(item, from);
    if (hours) {
      isAt(item, ...hours);
      from = Math.max(minute, hours[1]);
      if (isWholeDay(item.entity, item.words)) job ??= hours;
    } else if (job && isTrip(item)) {
      // "1 hour commute" is there and back.
      isAt(item, job[0] - lengthOf(item), job[0]);
      isAt(item, job[1], job[1] + lengthOf(item));
    } else tasks.push(asTask(item));
  }
  for (const { title, end } of timed.filter((t) => LEAVES.test(t.title))) {
    const next = Math.min(...timed.map((t) => t.start).filter((start) => start >= end), /^flight/i.test(title) ? end + LONGEST_STRETCH : Infinity);
    if (next - end <= LONGEST_STRETCH) edges.busy.push({ start: end, end: next });
  }
  return { ...edges, fixed, tasks, left: all.filter((i) => i.day).map((i) => ({ title: i.label ?? i.title, reason: `you said ${i.day}` })) };
}
