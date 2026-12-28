/**
 * What they say they aren't doing, or have done already: "no gym today",
 * "college is cancelled", "finished gym". When it isn't clear, it stays on:
 * they can see one thing too many, but not one that is missing.
 */

/** Words that can stand between "not" and the thing: "can't make it to the gym". */
const SMALL = new Set(
  ("a an any the my our this that to at in of for from with about do doing go going get getting make making have having had need want wanna gonna be been being it me us let " +
    "plan planning attend attending time really even much today time again up hit hitting and").split(" ")
);
const NOT = new Set("no not without neither nor never cannot cant dont doesnt wont isnt arent aint shouldnt wouldnt couldnt nahi nhi".split(" "));
/** Letting go of it. "don't skip gym" turns that round again. */
const LET_GO = new Set(
  "skip skips skipping skipped miss missing missed cancel canceling cancelling cancelled canceled drop dropping dropped forget forgetting avoid avoiding ditch ditching off holiday leave".split(" ")
);
const DONE = new Set("did done finished completed went had attended ate back wrapped".split(" "));
/** "haven't done dsa" is still to do. */
const NOT_YET = new Set("havent hasnt hadnt didnt almost nearly half".split(" "));

const DONE_AFTER = /^\s*(?:(?:is|was|are|has been|got|gets|all|ho|just)\s+)*(?:done|over|finished|completed?|gaya|gayi)\b(?!\s*(?:at|by|before|after|around|·|\d))/;
const OFF_AFTER =
  /^\s*(?:(?:is|was|are|has been|got|gets|today|also|now)\s+)*(?:cancell?ed|closed|called off|scrapped|nahi|nhi|off(?!\s*(?:at|by|·|\d))|postponed(?!\s+(?:to|till|until|by))|not\s+(?:happening|on|there|today)|isnt\s+(?:happening|on|there)|can wait|can be skipped)\b/;
const GET_IT_DONE = /\b(?:get|getting|have|want|need)\b/;
const BEFORE_TODAY = /\b(?:yesterday|last (?:night|week|time))\b/;
/** "college was tiring" */
const WAS = /^\s*(?:was|were)\b(?!\s+(?:moved|shifted|pushed|changed|rescheduled|postponed))/;

/** About a day that's over: "i missed gym yesterday". */
export const isPast = (text: string) => BEFORE_TODAY.test(text.toLowerCase()) && !/\btoday\b/i.test(text);

const plain = (text: string) => text.toLowerCase().replace(/['’]/g, "").replace(/\bcan not\b/g, "cannot");

/** Whether the words around something take it off the day. */
export function isOff(before: string, after: string): boolean {
  const lead = plain(before);
  const rest = plain(after);
  if (isPast(`${lead} ${rest}`) || WAS.test(rest)) return true;
  if (/\btoo (?:tired|busy|sick|sleepy|lazy|late) (?:for|to)\b/.test(lead)) return true;
  if (OFF_AFTER.test(rest) || (DONE_AFTER.test(rest) && !GET_IT_DONE.test(lead))) return true;

  let off = false;
  /** Off because it's done, which "haven't" turns round. */
  let done = false;
  const words = lead.replace(/\bhad to\b/g, "must").replace(/\bleav(?:e|ing) for\b/g, "go to").split(/[^a-z]+/).filter(Boolean);
  while (words.length > 0) {
    const word = words.pop()!;
    if (NOT.has(word)) {
      off = !off;
      done = false;
    } else if (LET_GO.has(word)) off = !off;
    else if (NOT_YET.has(word)) {
      // "haven't got college today" is a day without it.
      if (done || /^(?:havent|hasnt)$/.test(word)) off = !off;
      done = false;
    } else if (DONE.has(word)) {
      if (!off) [off, done] = [true, true];
    } else if (!SMALL.has(word) && !/^(?:just|already|now|i|im|ive|we|got|and|so)$/.test(word)) break;
  }
  return off;
}
