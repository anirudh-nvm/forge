/**
 * Simple typed changes, understood without the mentor: add, move, make longer
 * or shorter, skip. Anything it isn't sure of changes nothing.
 */
import { extractEntities } from "../brain/pipeline/EntityExtractor";
import { displayTitle, type Commitment } from "../types/commitment";
import type { TodayPlan } from "../types/todayPlan";
import { parseTimeToMinutes } from "../utils/timeUtils";
import { findLength, nextTime } from "./DayAhead";
import type { DayChange, DayPart } from "./PlaceChanges";

const NOT_AN_ORDER = /^(?:should|do (?:i|we|you|they)|does|did|is|are|was|were|why|what|what's|how|when|where|who|if|would)\b|\b(?:don'?t|do not|never)\s+(?:want to\s+)?(?:add|move|skip|drop|cancel|remove|delete|push|shift|change|touch|forget)\b/i;
const KEEP = /\b(?:keep|leave)\b/i;
const DROP = /\b(?:cancel|remove|delete|skip|drop|scrap|forget|call off|can'?t do|cannot do|can'?t make|not doing|won'?t do|no more)\b/i;
const EVERYTHING = /\b(?:everything|all of it|the whole day|my day|the rest of (?:the|my) day)\b/i;
const OTHER_DAY = /\b(?:tomorrow|tmrw|tmr|next week|another day|the weekend|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i;
const MOVE = /\b(?:move|push|shift|postpone|delay|bump|reschedule|bring)\b/i;
const ADD = /\b(?:add|include|insert|schedule|put)\b/i;
/** "i need to buy milk at 5": only an addition once it has a time or a length. */
const NEED = /\b(?:i\s+)?(?:need to|have to|got to|gotta|want to|wanna|must|should)\b/i;
const EARLIER = /\b(?:earlier|sooner|forward)\b/i;
const LATER = /\b(?:later|back|by)\b/i;
const LONGER = /\b(?:longer|extend|extra|more)\b/i;
const SHORTER = /\b(?:shorter|shorten|less|cut)\b/i;
const PART = /\b(?:(?:in\s+)?(?:the|this)\s+)?(morning|afternoon|evening|tonight)\b/i;

const CLOCK = "(?:noon|midnight|(?:\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:[:.]\\d{2})?\\s*(?:[ap]\\.?m\\b\\.?)?)";
const SPAN = new RegExp(`\\b(?:from\\s+)?(${CLOCK})\\s*(?:-|–|to|till|until)\\s*(${CLOCK})(?!\\w)`, "i");
const AT = new RegExp(`\\b(?:(?:at|to|from|by|around|@)\\s+)(${CLOCK})(?!\\w)|\\b(\\d{1,2}(?:[:.]\\d{2})?\\s*[ap]\\.?m\\b|\\d{1,2}:\\d{2})`, "i");

type Kind = "add" | "move" | "drop" | "resize" | "keep";

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
const SMALL = new Set(["the", "with", "and", "for", "to", "of", "my", "do", "session", "practice", "call", "go", "in", "on", "at"]);

function findItem(text: string, items: Commitment[]): Commitment | undefined {
  const said = new Set(words(text));
  const meant = extractEntities(text).map((e) => e.normalized.toLowerCase());
  let best: Commitment | undefined;
  let bestScore = 0;
  for (const c of items) {
    const name = displayTitle(c);
    const own = words(name).filter((w) => !SMALL.has(w));
    const hits = own.filter((w) => said.has(w)).length;
    const exact = words(name).length > 0 && words(name).every((w) => said.has(w));
    const score = exact ? 10 + hits : meant.includes(c.title.toLowerCase()) ? 5 : hits;
    if (score > bestScore) [best, bestScore] = [c, score];
  }
  return best;
}

function titleFrom(text: string): string {
  return text
    .replace(/^.*?\b(?:add|include|insert|schedule|put|need to|have to|got to|gotta|want to|wanna|must|should)\b/i, "")
    .replace(/\b(?:please|today|right now|for me|as well|too|also)\b/gi, " ")
    .replace(/[?.!]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:(?:an?|the|some|in|for|of)\s+)+/i, "")
    .replace(/(?:\s+(?:for|at|in|on|to|from|by|around))+$/i, "")
    .trim()
    .toLowerCase();
}

export function changesFromText(text: string, plan: TodayPlan, now: number): DayChange[] {
  const items = plan.commitments
    .filter((c) => !c.completed)
    .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

  // Lengths first: "an hour and a half" must not be split at "and", nor "30" read as a time.
  const lengths: number[] = [];
  let line = ` ${text.replace(/[’]/g, "'").trim()} `;
  for (let found = findLength(line); found; found = findLength(line)) {
    lengths.push(found.minutes);
    line = line.replace(found.said, `#${"x".repeat(lengths.length)}#`);
  }
  const parts = line.split(/\s*(?:[,;\n]|\.\s|&|\b(?:and then|and|also|then|plus)\b)\s*/i).map((p) => p.trim()).filter(Boolean);

  const out: DayChange[] = [];
  let before: Kind | null = null;
  for (const part of parts) {
    if (NOT_AN_ORDER.test(part)) {
      before = null;
      continue;
    }
    const mark = part.match(/#(x+)#/);
    const minutes = mark ? lengths[mark[1].length - 1] : undefined;
    let rest = part.replace(/(?:\b(?:for|by|of)\s+)?#x+#/g, " ");

    let start: number | undefined;
    let span: number | undefined;
    const range = rest.match(SPAN);
    const at = range ? null : rest.match(AT);
    if (range) {
      const from = nextTime(range[1], now);
      const to = from === null ? null : nextTime(range[2], from + 5);
      if (from !== null && to !== null && to > from) [start, span] = [from, to - from];
      rest = rest.replace(range[0], " ");
    } else if (at) {
      // "at 8 in the evening" needs the words around it.
      start = nextTime(rest.slice(rest.indexOf(at[0])), now) ?? undefined;
      rest = rest.replace(at[0], " ");
    }
    const partWord = rest.match(PART);
    const dayPart = partWord ? ((partWord[1].toLowerCase() === "tonight" ? "evening" : partWord[1].toLowerCase()) as DayPart) : undefined;
    if (partWord) rest = rest.replace(partWord[0], " ");

    const item = findItem(rest, items);
    const verb = KEEP.test(rest) || DROP.test(rest) || MOVE.test(rest) || ADD.test(rest) || NEED.test(rest);

    if (DROP.test(rest) && EVERYTHING.test(rest)) {
      out.push(...items.map((c): DayChange => ({ type: "drop", id: c.id })));
      before = null;
      continue;
    }
    if (OTHER_DAY.test(rest)) {
      // Only today can change here, so something new for tomorrow is not ours.
      if (item && (MOVE.test(rest) || DROP.test(rest) || /\bdo\b/i.test(rest))) out.push({ type: "drop", id: item.id, tomorrow: true });
      before = null;
      continue;
    }

    let kind: Kind | null = null;
    if (ADD.test(rest)) kind = "add";
    else if (item && KEEP.test(rest) && start === undefined && minutes === undefined) kind = "keep";
    else if (item && DROP.test(rest)) kind = "drop";
    else if (item && minutes !== undefined && (LONGER.test(rest) || SHORTER.test(rest))) kind = "resize";
    else if (item && (MOVE.test(rest) || start !== undefined || dayPart || (minutes !== undefined && (EARLIER.test(rest) || LATER.test(rest))))) kind = "move";
    else if (item && minutes !== undefined) kind = "resize";
    else if (!item && NEED.test(rest) && (start !== undefined || minutes !== undefined)) kind = "add";
    else if (!verb && before && (item || before === "add")) kind = before;
    if (!kind) continue;
    before = kind;

    if (kind === "add") {
      const last = out[out.length - 1];
      const title = titleFrom(rest);
      // "dinner with priya and sam at 8" is one thing.
      if (!verb && last?.type === "add" && /\bwith\b/.test(last.title)) {
        last.title = `${last.title} and ${title}`;
        if (start !== undefined) last.start = start;
        if (minutes !== undefined || span !== undefined) last.minutes = span ?? minutes;
        continue;
      }
      if (!title || title.split(" ").length > 6) continue;
      out.push({
        type: "add", title,
        ...(start !== undefined ? { start } : dayPart ? { part: dayPart } : {}),
        ...(span !== undefined || minutes !== undefined ? { minutes: span ?? minutes } : {}),
      });
      continue;
    }
    if (!item) continue;
    const id = item.id;
    if (kind === "drop" || kind === "keep") out.push({ type: kind, id });
    else if (kind === "resize" && minutes !== undefined) {
      const from = parseTimeToMinutes(item.startTime);
      const to = parseTimeToMinutes(item.endTime);
      const current = (to < from ? to + 24 * 60 : to) - from;
      const length = SHORTER.test(rest) ? current - minutes : LONGER.test(rest) ? current + minutes : minutes;
      if (length > 0) out.push({ type: "resize", id, minutes: length });
    } else if (kind === "move") {
      if (start !== undefined) out.push({ type: "move", id, start });
      else if (dayPart) out.push({ type: "move", id, part: dayPart });
      else if (minutes !== undefined) out.push({ type: "move", id, shift: EARLIER.test(rest) ? -minutes : minutes });
      else out.push({ type: "move", id });
      if (span !== undefined) out.push({ type: "resize", id, minutes: span });
    }
  }
  return out;
}
