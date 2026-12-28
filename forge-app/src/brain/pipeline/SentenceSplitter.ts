/** Cuts what they said into sentences, and each sentence into one part for each thing in it. */
import { A_LENGTH } from "../../utils/spokenTime";
import { extractEntities } from "./EntityExtractor";
import { errandAt, isOneThing, isPointedAt } from "./Naming";
import { CLOCK_TIME } from "./When";

const SENTENCE_END = /[;!?\n]+|\.(?!\d)|(?<!\d)\./;
const LISTED = /[,|•]+|\s\/\s|:(?!\d)|\bbut\b/i;
/** "1. gym 2. dsa" */
const NUMBERED_LIST = /(?:^|\s)\d{1,2}[.)]\s+(?=[a-z])/gi;
const BULLET = /^\s*[-–*•]+\s*/gm;

const TIME = `(?:(?:at|from|by|around|about|before|after|till|until|to|for|between|@|-|–|and)\\s*)*(?:${A_LENGTH}|${CLOCK_TIME})`;
const HAS_TIME = new RegExp(`${A_LENGTH}|${CLOCK_TIME}`, "i");
const NEXT_THING = /\b(?=(?:and|(?<!\b(?:till|until|til|by|since)\s)then|also|plus|followed\s+by|(?:because|cause|cuz|coz)|(?<!\bor\s)so(?!\s+(?:that|much|many|far|long|on)\b))\b)/i;

/** Words that go with the thing after them: "no gym", "2 hours of dsa", "i need to finish assignment". */
const LEAD = `(?:no|not|dont|don't|do|doing|without|skip|skipping|cancel|then|and|also|plus|some|a|an|the|my|go|going|to|need|have|want|finish|finished|done|did|had|i|i'll|i'm|will|start|complete|prepare|attend|maybe|just|${A_LENGTH}\\s+of)`;
const LEADING_WORDS = new RegExp(`(?:^|(?<=\\s))(?:${LEAD}\\s+)+$`, "i");
/** "6pm gym 8pm dsa": the time comes first. */
const LEADING_TIME = new RegExp(`(?:^|(?<=\\s))${TIME}\\s+$`, "i");

/** Words that join a time to what came before it: "gym at 6 with rahul for 1 hour" is one thing. */
const JOINS = /^(?:with|split|divided|spread|in|at|for|to|on|from|by|before|after|till|until|and|or|then|of|as|so|because|if|when|while|today|tonight|tomorrow|please|every|sharp|max|only|daily|though|too|also|again|each|every\w*|this|the|my|morning|evening|afternoon|night)\b/i;

/** "haircut at 5 party at 8": a new name with a time of its own starts a new thing. */
const TIMED_RUN = new RegExp(`^(.*?[a-z]{3,}.*?${TIME})\\s+(?=([a-z][a-z' ]*?)\\s+(?:${TIME})(?!\\w))`, "i");

function cutAtTimes(text: string): string[] {
  const m = text.match(TIMED_RUN);
  if (!m || JOINS.test(m[2]) || !/[a-z]{3,}/i.test(m[1].replace(new RegExp(TIME, "gi"), " "))) return [text];
  return [m[1], ...cutAtTimes(text.slice(m[0].length))];
}

/** Said about their day, not part of a name: "back from college". */
const STATED = /\b(?:(?:back|home|free|off|returned|returning)\s+from|(?:done|finished|through)\s+with)\s+(?:(?:the|my)\s+)?$/i;

/** "gym 6 dsa 8 dinner 9" */
function cutAtActivities(text: string): string[] {
  const things = extractEntities(text).filter((e) => !isPointedAt(text, e));
  const timeFirst = things.length > 0 && HAS_TIME.test(text.slice(0, things[0].start));
  const cuts: number[] = [];
  things.forEach((thing, i) => {
    if (i === 0) return;
    const before = things[i - 1];
    const gap = text.slice(before.end, thing.start);
    if (/^\s*(?:or|nor|\/)\s*$/i.test(gap)) return;
    const errand = errandAt(text.slice(0, thing.start));
    if (errand >= 0) {
      if (errand >= before.end) cuts.push(errand);
      return;
    }
    if (/^[\s-]?$/.test(gap) && isOneThing(before, thing) && !STATED.test(text.slice(0, before.start))) return;
    const lead = gap.match(LEADING_WORDS)?.[0] ?? (timeFirst ? gap.match(LEADING_TIME)?.[0] : undefined) ?? "";
    cuts.push(thing.start - lead.length);
  });
  return [0, ...cuts].map((from, i) => text.slice(from, cuts[i]).trim()).filter(Boolean).flatMap(cutAtTimes).map((part) => part.trim());
}

const OWN_PEOPLE = /^(?:and\s+)?(?:my\s+)?(?:friends?|family)\b/i;
const DOES = /^and\s+(?:then\s+|also\s+)?(?:i\b|i'|need|have|want|must|should|gotta|buy|fix|finish|submit|write|solve|take|pick|drop|send|reply|order|renew|pack|prepare|make|return|collect|water|learn|record|post|apply|register|pay|visit|go|watch|start|complete|get|text|message|do|wash|clean|call|meet)\b/i;

/** Whether "and …" starts another thing, or goes on with this one: "gym and haircut", "call mom and dad". */
function isOwnThing(before: string, part: string): boolean {
  if (!/^and\b/i.test(part)) return true;
  const said = part.replace(/^and\s+/i, "");
  const hasTime = HAS_TIME.test(said);
  const words = said.replace(new RegExp(TIME, "gi"), " ").match(/[a-z]{2,}/gi) ?? [];
  if (words.length === 0) return false;
  const withSomeone = /\bwith\b/i.test(before);
  if (extractEntities(said).length > 0) return !(withSomeone && OWN_PEOPLE.test(said));
  if (DOES.test(part)) return true;
  if (withSomeone) return false;
  if (hasTime) return true;
  // "gym and haircut", but not "study physics and chemistry".
  const [thing] = extractEntities(before);
  if (!thing || words.length > 3) return false;
  const rest = before.slice(thing.end).replace(new RegExp(TIME, "gi"), " ").replace(/\b(?:today|tonight|tomorrow|in the \w+)\b/gi, " ");
  return !/[a-z]/i.test(rest) && !/\s/.test(thing.original);
}

/** Things on a shopping list. */
const GOODS =
  "milk|eggs?|bread|butter|cheese|curd|yogh?urt|paneer|chicken|meat|fish|rice|flour|atta|dal|sugar|salt|oil|spices|tea|water|juice|fruits?|vegetables?|veggies|snacks|chips|" +
  "chocolates?|biscuits?|cereal|oats|pasta|noodles|onions?|tomatoes|potatoes|bananas?|apples?|soap|shampoo|toothpaste|detergent|tissues?|batteries|bulbs?|pens?|pencils?|notebooks?|stationery|diapers";
const ONLY_GOODS = new RegExp(`^(?=.*\\b(?:${GOODS})\\b)(?:(?:${GOODS}|and|some|a|an|the|more|few|new|fresh|\\d+)\\b[\\s,]*)+$`, "i");
const SHOPPING = /^(?:and\s+)?(?:buy|get|order|pick\s+up|bring)\b|\b(?:grocer(?:y|ies)|shopping)\b/i;

/** "buy milk, eggs, bread" is one errand. */
function joinShopping(parts: string[]): string[] {
  const joined: string[] = [];
  for (const part of parts) {
    const last = joined[joined.length - 1];
    if (last && ONLY_GOODS.test(part) && (SHOPPING.test(last) || ONLY_GOODS.test(last))) joined[joined.length - 1] = `${last}, ${part}`;
    else joined.push(part);
  }
  return joined;
}

function cutSentence(sentence: string): string[] {
  const parts: string[] = [];
  for (const listed of sentence.split(LISTED)) {
    let open = "";
    for (const piece of listed.split(NEXT_THING)) {
      if (open.trim() && piece.trim() && isOwnThing(open, piece.trim())) {
        parts.push(open);
        open = piece;
      } else open += piece;
    }
    parts.push(open);
  }
  return joinShopping(parts.map((p) => p.trim()).filter(Boolean)).flatMap(cutAtActivities);
}

/** "classes at 9, 11 and 2", "3 meetings: 10, 12 and 4" */
const TIMES = new RegExp(
  `([^,;:|•\\n]*?)(?:\\s+at|(?<!\\d)\\s*:)\\s+(${CLOCK_TIME}(?:\\s*,\\s*${CLOCK_TIME})*(?:\\s*,\\s*|\\s+and\\s+|\\s*,\\s*and\\s+)${CLOCK_TIME})(?=\\s*(?:[,.;!?\\n]|$|(?:then|and|also|plus)\\b))`,
  "gi"
);

/** A class at each of those times. */
function atEachTime(sentence: string): string {
  return sentence.replace(TIMES, (_, said: string, times: string) => {
    const pieces = said.split(NEXT_THING);
    const thing = pieces.pop()!.replace(/^(\s*(?:and\s+|then\s+)?)(?:\d|two|three|four|five)\s+/i, "$1");
    const again = thing.replace(/^\s*(?:and|then|also|plus)\s+/i, "").trim();
    const all = times.split(/\s*,\s*(?:and\s+)?|\s+and\s+/i);
    return `${pieces.join("")}${thing.trimEnd()} at ${all.join(`, ${again} at `)}`;
  });
}

/** "before the 3pm meeting" is a meeting at 3 as well. */
const WITH_ITS_TIME = new RegExp(`\\b(before|after|until|till)\\s+(?:the|my|our)\\s+(${CLOCK_TIME})\\s+([a-z]+)`, "gi");
const nameItToo = (sentence: string) =>
  sentence.replace(WITH_ITS_TIME, (said, way: string, time: string, thing: string) => (extractEntities(thing).length > 0 ? `${way} ${thing}, ${thing} at ${time}` : said));

/** Expects times written plainly (see asClock). */
export function splitSentences(text: string): string[][] {
  const numbered = /^\s*1[.)]\s/.test(text) ? text.replace(NUMBERED_LIST, "\n") : text;
  return numbered
    .replace(BULLET, "")
    .replace(/&/g, " and ")
    .split(SENTENCE_END)
    .map((sentence) => cutSentence(atEachTime(nameItToo(sentence.replace(/[ \t]+/g, " ")))))
    .filter((parts) => parts.length > 0);
}
