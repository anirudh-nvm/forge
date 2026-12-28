/**
 * Simple typed changes, understood without the mentor: add, move, make longer
 * or shorter, skip. Anything it isn't sure of changes nothing.
 */
import { extractEntities } from "../brain/pipeline/EntityExtractor";
import { displayTitle, isKept, type Commitment } from "../types/commitment";
import type { TodayPlan } from "../types/todayPlan";
import { formatTime, parseTimeToMinutes } from "../utils/timeUtils";
import { asClock, findLength, nextTime, waitsAsClock } from "../utils/spokenTime";
import { PARTS, spoken, type DayChange, type DayPart } from "./PlaceChanges";
import { isPromise } from "./Promises";

const NOT_AN_ORDER = /^(?:should|do (?:i|we|you|they)|does|did|is|are|was|were|why|what|what's|how|when|where|who|if|would)\b|\b(?:don'?t|do not|never)\s+(?:want to\s+)?(?:add|move|skip|drop|cancel|remove|delete|push|shift|change|touch|forget)\b/i;
/** Doubts and refusals: "i might skip gym", "i can't skip gym". */
const UNSURE = /^(?:maybe|perhaps)\b|\b(?:won'?t|will not|can'?t|cannot|can not|shouldn'?t|might|may|not (?:going to|gonna)|thinking (?:of|about))\s+(?:\w+\s+)?(?:add|move|skip|drop|cancel|remove|delete|push|shift|change|forget)(?:p?ing)?\b/i;
/** Telling, not asking: "i already did gym at 5". */
const PAST = /\b(?:already|just)\s+(?:did|done|finished|completed|went)\b|\bi(?:'ve| have)?\s+(?:did|done|finished|completed|went)\b/i;
const BEGIN_NOW = /\b(do|start|begin|move|put|add|bring)\b(.*?)\b(?:right\s+)?now\b/i;
const KEEP = /\b(?:keep|leave)\b/i;
/** It isn't happening, whoever decided that: "gym got cancelled", "no gym today". */
const OFF = /^no\s|\bcancell?ed\b|\bcalled off\b|(?:\b(?:is|are)|'s) off\b/i;
const DROP = new RegExp(`\\b(?:cancel|remove|delete|skip|drop|scrap|forget|call off|can'?t do|cannot do|can'?t make|not doing|won'?t do|no more|take\\b.*\\boff)\\b|${OFF.source}`, "i");
const WHOLE_DAY = "(?:everything|all of it|the whole day|my day|the rest of (?:the|my) day)";
const EVERYTHING = new RegExp(`\\b${WHOLE_DAY}\\b`, "i");
const EXCEPT = new RegExp(`(\\b${WHOLE_DAY})\\s+(except|but|other than|apart from|besides)\\s+(?:for\\s+)?([^.;\\n]+)`, "i");
const OTHER_DAY = /\b(?:tomorrow|tmrw|tmr|next week|another day|the weekend|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i;
const MOVE = /\b(?:move|push|shift|postpone|delay|bump|reschedule|bring)\b/i;
const ADD = /\b(?:add|include|insert|schedule|put)\b/i;
/** "i need to buy milk at 5": only an addition once it has a time or a length. */
const NEED = /\b(?:i\s+)?(?:need to|have to|got to|gotta|want to|wanna|must|should)\b/i;
/** "i have a meeting at 5": there is one, said without asking for it. */
const THERE_IS = /^(?:(?:i|we)(?:'ve| have)(?: got)?|there(?:'s| is))\s+/i;
/** Over, moved or only hoped for, so not something new. */
const NOT_NEW = /\b(?:had|was|were|moved|shifted|pushed|postponed|delayed|rescheduled|if|instead)\b/i;
const EARLIER = /\b(?:earlier|sooner|forward)\b/i;
const LATER = /\b(?:later|back|by)\b/i;
const LONGER = /\b(?:longer|extend|extra|more)\b/i;
const SHORTER = /\b(?:shorter|shorten|less|cut)\b/i;
/** Asking for another length, even without saying which. */
const STRETCH = /\b(?:longer|shorter|extend|shorten)\b|\b(?:more|extra|less) time\b|\bcut\b.*\b(?:short|down)\b/i;
/** About when it is over, not when it starts: "college ends at 4", "leaving college at 4". */
const ENDS = /\b(?:end(?:s|ing)?|finish(?:es|ing)?|(?:is|be|gets?) over|over (?:at|by)|done (?:with|by)|leav(?:e|ing)\b(?!(?: \w+)? for\b)|out of|g[eo]t(?:s|ting)? off)\b/i;
const EARLY = /\b(?:early|earlier|sooner)\b/i;
const LATE = /\b(?:late|later)\b/i;
const BEGIN = /\b(?:start|begin|do|have|go to)\b/i;
/** "delay it by 15" is minutes; "move it by 7" is a time. */
const BY_MINUTES = /\b(delay|postpone|extend|push|shift|bump|move|bring)\b([^,;]*?)\bby\s+(\d{1,3})\b(?!\s*(?:[ap]\.?m\b|[:.]\d|hours?\b|hrs?\b|h\b|min|m\b))/i;
const HALF_SAID = /\d\s*[ap]\.?m\b|\b(?:noon|midnight|morning|afternoon|evening|tonight|night)\b/i;
const PART = /\b(?:(?:in\s+)?(?:the|this)\s+)?(morning|afternoon|evening|tonight)\b/i;

const CLOCK = "(?:noon|midnight|(?:\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:[:.]\\d{2})?\\s*(?:[ap]\\.?m\\b\\.?)?)";
const SPAN = new RegExp(`\\b(?:from\\s+)?(${CLOCK})\\s*(?:-|–|to|till|until)\\s*(${CLOCK})(?!\\w)`, "i");
const UNTIL = new RegExp(`\\b(?:till|until|til|up\\s?to)\\s+(${CLOCK})(?!\\w)`, "i");
const AT = new RegExp(`\\b(?:(?:at|to|from|by|around|@)\\s+)(${CLOCK})(?!\\w)|\\b(\\d{1,2}(?:[:.]\\d{2})?\\s*[ap]\\.?m\\b|\\d{1,2}:\\d{2})`, "i");

/** "the 8pm dsa": which one, not when. */
const WHICH = new RegExp(`\\b(?:the|my)\\s+(${CLOCK})\\s+(?=[a-z])`, "i");
const BESIDE = /\b(after|before)\s+(\S.*)$/i;
/** In the day without being a promise. */
const FIXTURE = /^(?:(?:my|the|i go to|i|going to)\s+)?(breakfast|lunch|dinner|bed|sleep)/i;
const FIRST_OR_LAST = /\b(?:my|the)\s+(first|next|last)\s+(?:commitment|promise|thing|task|event|session|block|item|one)\b/i;

type Kind = "add" | "move" | "drop" | "resize" | "keep" | "end";

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
const SMALL = new Set(["the", "with", "and", "for", "to", "of", "my", "do", "session", "practice", "call", "go", "in", "on", "at"]);

const minutesOf = (c: Commitment) => {
  const [start, end] = [parseTimeToMinutes(c.startTime), parseTimeToMinutes(c.endTime)];
  return (end < start ? end + 24 * 60 : end) - start;
};
const plainName = (c: Commitment) => displayTitle(c).replace(/ \(session \d+\/\d+\)$/i, "").toLowerCase();
const startOf = (c: Commitment) => parseTimeToMinutes(c.startTime);

/** The best match, and any others that go by the same name. */
function findItems(text: string, items: Commitment[]): Commitment[] {
  const said = new Set(words(text));
  const meant = extractEntities(text).map((e) => e.normalized.toLowerCase());
  let best: Commitment[] = [];
  let bestScore = 0;
  for (const c of items) {
    const name = displayTitle(c);
    const own = words(name).filter((w) => !SMALL.has(w));
    const hits = own.filter((w) => said.has(w)).length;
    const exact = words(name).length > 0 && words(name).every((w) => said.has(w));
    const score = exact ? 10 + hits : meant.includes(c.title.toLowerCase()) ? 5 : hits;
    if (score > bestScore) [best, bestScore] = [[c], score];
    else if (score > 0 && score === bestScore && plainName(c) === plainName(best[0])) best.push(c);
  }
  return best;
}

/** Dinner or bedtime, when the day has one. */
function findFixture(text: string, plan: TodayPlan): string | undefined {
  const said = text.match(FIXTURE)?.[1].toLowerCase();
  if (!said) return undefined;
  const type = said === "bed" || said === "sleep" ? "bedtime" : said;
  const meal = plan.timeline.find((t) => t.kind === "meal" && t.title.toLowerCase() === type);
  return (meal ?? plan.timeline.find((t) => t.kind === "anchor" && t.anchorType === type))?.id;
}

/** "7" for something at 5:30 PM is 7 PM: the half of the day it is already in. */
function sameHalf(time: number, from: number): number {
  const evening = time + 12 * 60;
  return evening < 24 * 60 && Math.abs(evening - from) < Math.abs(time - from) ? evening : time;
}

function titleFrom(text: string): string {
  return text
    .replace(/^.*?\b(?:add|include|insert|schedule|put|need to|have to|got to|gotta|want to|wanna|must|should)\b/i, "")
    .replace(/\b(?:please|today|right now|for me|as well|too|also)\b/gi, " ")
    .replace(/[?.!]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(THERE_IS, "")
    .replace(/^(?:(?:an?|the|some|in|for|of)\s+)+/i, "")
    .replace(/(?:\s+(?:for|at|in|on|to|from|by|around))+$/i, "")
    .trim()
    .toLowerCase();
}

export function changesFromText(text: string, plan: TodayPlan, now: number): DayChange[] {
  return readLine(text, plan, now).changes;
}

/** "everything except gym and reading": what stays, and the line without it. Null when that isn't what "but" meant. */
function readExcept(line: string, items: Commitment[]): { line: string; spared: Set<string> } | null {
  const said = line.match(EXCEPT);
  if (!said) return null;
  const pieces = said[3].split(/\s*(?:,|&|\band\b)\s*/i).map((p) => p.trim()).filter(Boolean);
  const order = pieces.findIndex((p) => /[\d#]/.test(p) || [KEEP, DROP, MOVE, ADD, NEED, BEGIN].some((verb) => verb.test(p)));
  const names = order < 0 ? pieces : pieces.slice(0, order);
  if (names.length === 0 && /but/i.test(said[2])) return null;
  const rest = pieces.slice(names.length).map((p) => `, ${p}`).join("");
  return { line: line.replace(said[0], `${said[1]}${rest}`), spared: new Set(names.flatMap((n) => findItems(n, items)).map((c) => c.id)) };
}

/** The changes in a typed line, and what to ask if it could mean two things. */
export function readLine(text: string, plan: TodayPlan, now: number): { changes: DayChange[]; ask: string } {
  const inOrder = [...plan.commitments].sort((a, b) => startOf(a) - startOf(b));
  const items = inOrder.filter((c) => !c.completed);
  /** Let go today, and theirs to pick up again. */
  const letGo = inOrder.filter((c) => c.completed && !isKept(c));
  let ask = "";

  // Lengths first: "an hour and a half" must not be split at "and", nor "30" read as a time.
  const lengths: number[] = [];
  let line = ` ${waitsAsClock(asClock(text.replace(/[’]/g, "'")), now).trim()} `
    .replace(BEGIN_NOW, (_, verb: string, what: string) => `${verb}${what}at ${formatTime((Math.ceil(now / 5) * 5) / 60)}`)
    .replace(BY_MINUTES, (said, verb: string, _, n: string) => (parseInt(n, 10) > 12 || /delay|postpone|extend/i.test(verb) ? `${said} minutes` : said));
  for (let found = findLength(line); found; found = findLength(line)) {
    lengths.push(found.minutes);
    line = line.replace(found.said, `#${"x".repeat(lengths.length)}#`);
  }
  const except = readExcept(line, items);
  if (except && except.spared.size === 0) return { changes: [], ask: "what do you want to keep?" };
  const wholeDay = items.filter((c) => !except?.spared.has(c.id));
  const parts = (except?.line ?? line).split(/\s*(?:[,;\n]|\.\s|&|\b(?:and then|and|also|then|plus|but)\b)\s*/i).map((p) => p.trim()).filter(Boolean);

  const out: DayChange[] = [];
  let before: Kind | null = null;
  for (const part of parts) {
    if (NOT_AN_ORDER.test(part) || UNSURE.test(part) || PAST.test(part)) {
      before = null;
      continue;
    }
    const mark = part.match(/#(x+)#/);
    const minutes = mark ? lengths[mark[1].length - 1] : undefined;
    /** "extend it to 2 hours" is the whole length, not what to add. */
    const whole = /\bto\s+#x+#/i.test(part);
    let rest = part.replace(/(?:\b(?:for|by|of|to)\s+)?#x+#/g, " ");
    let which = items;
    const pointed = rest.match(WHICH);
    if (pointed) {
      const at = nextTime(pointed[1], now);
      const there = items.filter((c) => at !== null && (startOf(c) - at) % (12 * 60) === 0);
      if (findItems(rest, there).length > 0) {
        which = there;
        rest = rest.replace(pointed[0], " ");
      }
    }

    let start: number | undefined;
    let span: number | undefined;
    /** The time it should be over by, in their words. */
    let over = "";
    const range = rest.match(SPAN);
    const time = range ?? rest.match(UNTIL) ?? rest.match(AT);
    // "at 8 in the evening" needs the words around it.
    const said = time ? rest.slice(rest.indexOf(time[0])) : "";
    if (range && /^from/i.test(range[0]) && MOVE.test(rest)) start = nextTime(range[2], now) ?? undefined;
    else if (range) {
      const from = nextTime(range[1], now);
      const to = from === null ? null : nextTime(range[2], from + 5);
      if (from !== null && to !== null && to > from) [start, span] = [from, to - from];
    } else if (time) {
      start = nextTime(said, now) ?? undefined;
      if (!MOVE.test(rest) && (UNTIL.test(time[0]) || ENDS.test(part) || STRETCH.test(rest))) over = said;
    }
    if (time) rest = rest.replace(time[0], " ");
    const partWord = rest.match(PART);
    const dayPart = partWord ? ((partWord[1].toLowerCase() === "tonight" ? "evening" : partWord[1].toLowerCase()) as DayPart) : undefined;
    if (partWord) rest = rest.replace(partWord[0], " ");

    let beside: { after: string } | { before: string } | undefined;
    const near = start === undefined ? rest.match(BESIDE) : null;
    if (near) {
      const other = findItems(near[2], items)[0]?.id ?? findFixture(near[2], plan);
      if (!other) {
        before = null;
        continue;
      }
      beside = near[1].toLowerCase() === "after" ? { after: other } : { before: other };
      rest = rest.replace(near[0], " ");
    }

    if ((DROP.test(rest) && EVERYTHING.test(rest)) || (MOVE.test(rest) && (EVERYTHING.test(rest) || /\bit all\b/i.test(rest)))) {
      const theirs = wholeDay.filter((c) => isPromise(c));
      const ahead = theirs.filter((c) => startOf(c) >= now);
      if (OTHER_DAY.test(rest)) out.push(...theirs.map((c): DayChange => ({ type: "drop", id: c.id, tomorrow: true })));
      else if (DROP.test(rest)) out.push(...wholeDay.map((c): DayChange => ({ type: "drop", id: c.id })));
      else if (minutes !== undefined) out.push(...ahead.map((c): DayChange => ({ type: "move", id: c.id, shift: EARLIER.test(rest) ? -minutes : minutes })));
      else if (dayPart) out.push(...ahead.filter((c) => startOf(c) < PARTS[dayPart][0] || startOf(c) >= PARTS[dayPart][1]).map((c): DayChange => ({ type: "move", id: c.id, part: dayPart })));
      else ask = `how much ${EARLIER.test(rest) ? "earlier" : "later"} do you want everything?`;
      before = null;
      continue;
    }

    let found = findItems(rest, which);
    if (found.length > 1 && start !== undefined && DROP.test(rest)) {
      const at = start;
      const there = found.filter((c) => (startOf(c) - at) % (12 * 60) === 0);
      if (there.length > 0) found = there;
    }
    if (found.length === 0 && (KEEP.test(rest) || MOVE.test(rest) || start !== undefined)) found = findItems(rest, letGo).slice(-1);
    const nth = found.length === 0 ? rest.match(FIRST_OR_LAST) : null;
    if (nth) {
      const ahead = items.filter((c) => startOf(c) >= now);
      found = /last/i.test(nth[1]) ? ahead.slice(-1) : ahead.slice(0, 1);
    }
    const item: Commitment | undefined = found[0];
    const verb = KEEP.test(rest) || DROP.test(rest) || MOVE.test(rest) || ADD.test(rest) || NEED.test(rest);
    const ends = item && !MOVE.test(rest) && ENDS.test(part);

    if (OTHER_DAY.test(rest)) {
      // Only today can change here, so what is off or new tomorrow is not ours.
      if (item && !OFF.test(rest) && (MOVE.test(rest) || DROP.test(rest) || /\bdo\b/i.test(rest))) out.push({ type: "drop", id: item.id, tomorrow: true });
      before = null;
      continue;
    }

    let kind: Kind | null = null;
    if (ADD.test(rest)) kind = "add";
    else if (item && (over || (ends && minutes !== undefined && (EARLY.test(rest) || LATE.test(rest))))) kind = "end";
    else if (ends && EARLY.test(rest)) {
      ask = `what time do you want ${plainName(item)} to end?`;
      before = null;
      continue;
    } else if (item && KEEP.test(rest) && start === undefined && minutes === undefined) kind = "keep";
    else if (item && DROP.test(rest)) kind = "drop";
    else if (item && minutes !== undefined && (LONGER.test(rest) || SHORTER.test(rest))) kind = "resize";
    else if (item && STRETCH.test(rest) && start === undefined) {
      ask = `how long do you want ${plainName(item)} to be?`;
      before = null;
      continue;
    } else if (item && (MOVE.test(rest) || start !== undefined || dayPart || beside || (minutes !== undefined && (EARLIER.test(rest) || LATER.test(rest))) || (BEGIN.test(rest) && (EARLY.test(rest) || LATE.test(rest))))) kind = "move";
    else if (item && minutes !== undefined) kind = "resize";
    else if (!item && NEED.test(rest) && (start !== undefined || minutes !== undefined || beside)) kind = "add";
    else if (!item && !verb && start !== undefined && !over && !ENDS.test(part) && !NOT_NEW.test(rest) && extractEntities(rest).length > 0) kind = "add";
    else if (!verb && before && (item || before === "add")) kind = before;
    if (!kind) continue;
    before = kind === "end" ? null : kind;

    if (kind === "add") {
      const last = out[out.length - 1];
      const title = titleFrom(rest);
      // "dinner with priya and sam at 8" is one thing.
      if (!verb && last?.type === "add" && /\bwith\b/.test(last.title) && (last.start === undefined || start === undefined)) {
        last.title = `${last.title} and ${title}`;
        if (start !== undefined) last.start = start;
        if (minutes !== undefined || span !== undefined) last.minutes = span ?? minutes;
        continue;
      }
      if (!title || title.split(" ").length > 6) continue;
      out.push({
        type: "add", title,
        ...(start !== undefined ? { start } : beside ? beside : dayPart ? { part: dayPart } : {}),
        ...(span !== undefined || minutes !== undefined ? { minutes: span ?? minutes } : {}),
      });
      continue;
    }
    if (!item) continue;
    if (found.length > 1) {
      ask = `which ${plainName(item)}, the one at ${found.map((c) => spoken(startOf(c))).join(" or ")}?`;
      continue;
    }
    const id = item.id;
    const from = startOf(item);
    const current = minutesOf(item);
    if (kind === "drop" || kind === "keep") out.push({ type: kind, id });
    else if (kind === "end") {
      const end = over ? nextTime(over, from + 5) : from + current + (EARLY.test(rest) ? -minutes! : minutes!);
      if (end === null) continue;
      if (end === from) out.push({ type: "keep", id }); // "leave gym at 5:30", where it already is
      else if (end > from) out.push({ type: "resize", id, minutes: end - from });
      else if (over) out.push({ type: "move", id, start: end - current });
    } else if (kind === "resize" && minutes !== undefined) {
      const length = whole ? minutes : SHORTER.test(rest) ? current - minutes : LONGER.test(rest) ? current + minutes : minutes;
      if (length > 0) out.push({ type: "resize", id, minutes: length });
    } else if (kind === "move") {
      if (start !== undefined) out.push({ type: "move", id, start: HALF_SAID.test(said) ? start : sameHalf(start, from) });
      else if (beside) out.push({ type: "move", id, ...beside });
      else if (dayPart) out.push({ type: "move", id, part: dayPart });
      else if (minutes !== undefined) out.push({ type: "move", id, shift: EARLIER.test(rest) ? -minutes : minutes });
      else out.push({ type: "move", id });
      if (span !== undefined) out.push({ type: "resize", id, minutes: span });
    }
  }
  return { changes: out, ask };
}
