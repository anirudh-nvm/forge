/** When and for how long: what one part of a sentence says about time. */
import { A_LENGTH, A_TIME, findLength, likely, timesFor } from "../../utils/spokenTime";
import { extractEntities } from "./EntityExtractor";
import { DAY_JOB_START, isSetByOthers, isWholeDay, usualHours, usualMinutes } from "./EventDefaults";

/** Day minutes: 18 * 60 is 6 PM, 25 * 60 is 1 AM tonight. */
export type When = {
  start?: number;
  end?: number;
  /** Where it may go, when they didn't say exactly: not before, and not past. */
  after?: number;
  before?: number;
  /** All of it together, when it's in sessions. */
  minutes?: number;
  sessions?: number;
  /** The words without the times, with a "·" where each one was. */
  rest: string;
};

type About = {
  /** What it is, if Forge knows it. Lunch at 1 and class at 1 aren't guessed the same way. */
  entity: string | null;
  now: number;
  /** All they said about it, when that's more than the text: "in the evening, gym at 6". */
  words?: string;
  /** When the thing they mentioned before this one is: "gym at 6, dsa at 8" stays in the evening. */
  previous?: number;
  /** They're saying no: "no gym before 5" is gym after 5. */
  no?: boolean;
};

const MIDNIGHT = 24 * 60;
/** Something set by others is still meant when it's over by this much: "standup at 9", said at 9:30. */
const RECENT = 3 * 60;
/** Later than this is an odd time for a class or a meeting. */
const TOO_LATE = 21 * 60;

/** Numbers that name or count something: "chapters 4 to 6", "5 to 10 km". */
const NUMBERED = "\\b(?:chapters?|ch|units?|lessons?|modules?|parts?|sections?|weeks?|problems?|sets?|pages?|questions?|levels?|exercises?|episodes?|rooms?|sem|semester)\\s*\\d+(?:\\s*(?:-|–|to|and|&)\\s*\\d+)*(?![\\d:]|\\s*[ap]m)";
const COUNTED = "(?:sessions?|times?|pages?|problems?|questions?|chapters?|sets?|reps?|rounds?|kms?|k|miles?|laps?|steps|people|topics?|videos?|lectures?|lessons?|episodes?|blocks?|days?|weeks?|months?|years?|rs|rupees)\\b";
/** "6", but not the 3 in "3 sessions". */
export const CLOCK_TIME = `${A_TIME}(?!\\s*(?:${COUNTED}|%))`;
const ROLE =
  "(?:\\b(?:not|no)\\s+)?(?:\\b(?:starting|starts?|right|exactly|only|latest|sometime|anytime)\\s+)?" +
  "(?:\\b(?:before|after|past|earlier\\s+than|later\\s+than|till|until|til|upto|up\\s+to|by|at|around|about|from|since|starting)\\b|@)" +
  "(?:\\s+(?:at|by|around|about|like|say|exactly))*";
const SCAN = new RegExp(
  `(${NUMBERED})` +
    `|((?:\\b(?:for|about|around|at\\s+least|like|only|another)\\s+)*${A_LENGTH}(?:\\s+of\\b)?)` +
    `|\\bbetween\\s+(${CLOCK_TIME})\\s*(?:and|to|-|–)\\s*(${CLOCK_TIME})` +
    `|(?:(?:\\b(?:from|at|around|about)\\b|@)\\s*)*(${CLOCK_TIME})\\s*(?:-|–|—|\\b(?:to|till|until|til|upto|up\\s+to)\\b)\\s*(${CLOCK_TIME})` +
    `|(?:(${ROLE})\\s*)?(${CLOCK_TIME})`,
  "gi"
);

/** About when it's over, not when it starts: "college ends at 4", "back from college at 4". */
const ENDS = /\b(?:end(?:s|ing)?|finish(?:es|ing|ed)?|over|done|wrap(?:s|ping)?\s+up|log(?:ging)?\s+off|leav(?:e|ing)(?!(?:\s+\w+)?\s+for\b|\s+(?:the\s+)?(?:home|house)\b)|out\s+of|g[eo]t(?:s|ting)?\s+(?:off|out)|back(?=\s+(?:from|home)\b|\s*$)|return(?:s|ing)?\s+(?:from|home)|off(?=\s*$))\b/i;

const COUNT: Record<string, number> = { two: 2, three: 3, four: 4, five: 5 };
const PIECES = "(\\d|two|three|four|five)\\s+(?:sessions?|blocks?|chunks?|parts?|sittings?)";
/** "3 hours in 2 sessions", "2 sessions of dsa". */
const SESSIONS = new RegExp(`\\b(?:(?:split\\s+)?(?:in|into|over|across|as)\\s+${PIECES}|(?<!\\d\\s*(?:to|or|-|–)\\s*)${PIECES}\\s+of)\\b`, "i");
const EACH = /\b(?:each|per\s+session|a\s+session|apiece)\b/i;

type Role = "start" | "end" | "after" | "before";
type Mention = { role: Role | "between" | "span"; said: string; to?: string };

function roleOf(words: string, before: string, set: boolean): Role {
  const no = /^(?:not?)\b/i.test(words);
  const ends = ENDS.test(before);
  if (/\bdue\s*$/i.test(before)) return "before";
  if (/\b(?:after|past|later)\b/i.test(words)) return no ? "before" : "after";
  if (/\b(?:before|earlier)\b/i.test(words)) return no ? "after" : "before";
  if (/\b(?:till|until|til|upto|up\s+to)\b/i.test(words)) return no ? "after" : "end";
  if (/\bby\b/i.test(words) && !set) return "before";
  return ends ? "end" : "start";
}

/** A number on its own is a time straight after what it's for ("gym 6"), and nowhere else. */
function standsAlone(text: string, at: number, said: string): boolean {
  if (/[ap]m|[:.]\d\d|noon|midnight/i.test(said)) return true;
  if (!/^\d{1,2}$/.test(said.trim())) return false;
  if (!/^\W*(?:$|·|(?:today|tonight|sharp|please|pls|then|and|for|with|in|before|after|till|until)\b)/i.test(text.slice(at + said.length))) return false;
  const lead = text.slice(0, at);
  return extractEntities(text).some((e) => e.end <= at && /^[\s:–-]*$/.test(text.slice(e.end, at))) || /^\s*[a-z]+(?:\s+[a-z]+)?\s*[:–-]?\s*$/i.test(lead);
}

export function readWhen(text: string, { entity, now, words: context = text, previous, no }: About): When {
  const when: When = { rest: text };
  const set = isSetByOthers(entity, context);
  const wholeDay = isWholeDay(entity, context);
  const mentions: Mention[] = [];
  let last = 0;

  const split = text.match(SESSIONS);
  const count = split ? COUNT[(split[1] ?? split[2]).toLowerCase()] ?? parseInt(split[1] ?? split[2], 10) : 1;
  if (split) text = text.replace(split[0], " · ");

  when.rest = text.replace(SCAN, (all, numbered, length, between, and, from, to, words, time, ...tail) => {
    const at: number = tail[0];
    const before = text.slice(last, at);
    if (numbered) return all;
    if (length) when.minutes ??= findLength(length)?.minutes;
    else if (between) mentions.push({ role: "between", said: between, to: and });
    else if (from) mentions.push({ role: "span", said: from, to });
    else if (words || standsAlone(text, at, time)) mentions.push({ role: roleOf(words ?? "", before, set), said: time });
    else return all;
    last = at + all.length;
    return " · ";
  });

  const lengthAt = (start: number) => when.minutes ?? usualMinutes(entity, context, start / 60);
  const hours = usualHours(entity, context);

  /** The likeliest of the times it could be: ahead of now, after what they said before, at an hour that suits it. */
  const choose = (options: [number, number][]): [number, number] | undefined => {
    const points = ([start, end]: [number, number]) => {
      const over = end <= now;
      const usual = !!hours && start >= hours.from && start < hours.to;
      return (
        (start > now && end <= MIDNIGHT ? 4 : 0) +
        (over ? 0 : 2) +
        (previous !== undefined && start >= previous ? 1 : 0) +
        (!usual ? 0 : hours!.always ? 20 : !over ? 8 : end > now - RECENT ? 4 : 0) -
        (set && start >= TOO_LATE ? 3 : 0)
      );
    };
    const best = Math.max(...options.map(points));
    return best === 0 ? options[options.length - 1] : options.find((o) => points(o) === best);
  };
  const nextAfter = (times: number[], start: number) => [...times, ...times.map((t) => t + MIDNIGHT)].sort((a, b) => a - b).find((t) => t > start);
  const span = (said: string, until: string) => {
    const starts = likely(timesFor(said, context), now);
    const ends = timesFor(until);
    const options = starts.flatMap((start): [number, number][] => {
      const end = nextAfter(ends, start);
      return end === undefined ? [] : [[start, end]];
    });
    // "9 to 10pm" is an hour in the evening, not thirteen from the morning.
    if (ends.length === 1 && starts.length > 1) return options.sort((a, b) => a[1] - a[0] - (b[1] - b[0]))[0];
    return choose(options);
  };

  for (const { role, said, to } of mentions.filter((m) => m.to !== undefined)) {
    const found = span(said, to!);
    if (!found || when.start !== undefined || when.after !== undefined) continue;
    const window = (role === "between" && !set) || (when.minutes !== undefined && when.minutes < found[1] - found[0]);
    if (window) [when.after, when.before] = found;
    else [when.start, when.end] = found;
  }

  const roles = mentions.filter((m) => m.to === undefined).map((m) => ({
    ...m,
    role: no && m.role === "after" ? ("before" as const) : no && m.role === "before" ? ("after" as const) : wholeDay && m.role === "after" ? ("start" as const) : wholeDay && m.role === "before" ? ("end" as const) : m.role,
  }));
  for (const { said } of roles.filter((m) => m.role === "start")) {
    const starts = likely(timesFor(said, context), now);
    when.start ??= choose(starts.map((start) => [start, start + lengthAt(start)]))?.[0];
  }
  for (const { role, said } of roles) {
    const all = timesFor(said, context);
    // "dinner by 8" is never eight in the morning.
    const meal = hours?.always ? all.filter((t) => t >= hours.from && t <= hours.to) : [];
    const times = meal.length > 0 ? meal : likely(all, now);
    if (times.length === 0) continue;
    const latest = times[times.length - 1];
    const soonest = (from: number) => times.find((t) => t > from && t >= (previous ?? 0)) ?? times.find((t) => t > from) ?? latest;
    if (role === "end") when.end ??= when.start !== undefined ? nextAfter(all, when.start) : soonest(wholeDay ? Math.max(now, DAY_JOB_START) : now);
    if (role === "after") when.after ??= soonest(now);
    // "nothing after 9" is about the evening, whatever the time is now.
    if (role === "before") when.before ??= no ? latest : soonest(now + lengthAt(now));
  }

  if (count > 1 && when.start === undefined) {
    when.sessions = count;
    const each = split![2] !== undefined && when.minutes === undefined ? usualMinutes(entity, context) : undefined;
    if (each !== undefined || EACH.test(text)) when.minutes = count * (each ?? when.minutes ?? usualMinutes(entity, context));
    when.rest = when.rest.replace(EACH, " ");
  }
  if (when.minutes !== undefined) {
    if (when.start !== undefined) when.end ??= when.start + when.minutes;
    else if (when.end !== undefined) when.start = when.end - when.minutes;
  }
  return when;
}
