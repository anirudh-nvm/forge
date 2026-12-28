/** Where in the day something goes, in relation to the rest of it: "after college", "before bed", "in the evening". */
import type { StructuredConstraint } from "../types";
import { A_TIME } from "../../utils/spokenTime";
import { extractEntities } from "./EntityExtractor";

const PARTS: [RegExp, StructuredConstraint["type"]][] = [
  [/\bfirst\s+thing(?:\s+in\s+the\s+(?:morning|day))?\b|\bearly\s+in\s+the\s+(?:morning|day)\b/i, "first_thing"],
  [/\blate(?:\s+in\s+the)?\s+afternoon\b/i, "late_afternoon"],
  [/\b(?:in\s+the\s+|this\s+|early\s+)?(?:morning|subah)\b/i, "morning"],
  [/\b(?:in\s+the\s+|this\s+|later\s+this\s+)?(?:afternoon|dopahar)\b/i, "afternoon"],
  [/\b(?:in\s+the\s+|this\s+|later\s+this\s+|early\s+)?(?:evening|shaam)\b|\b(?:later\s+)?tonight\b/i, "evening"],
  [/\b(?:late\s+)?(?:at\s+|in\s+the\s+)?(?:night|raat)\b/i, "night"],
];

const BED = /^(?:bed\s?time|bed|sleeping|sleep)\b/i;
const WAKE = /^(?:waking\s+up|wake\s+up|waking|wake|awake)\b/i;
/** Said after "after", and not something to be after. */
const NOBODY = /^(?:i|he|she|they|we|you|it's|its|some|every\w*|all|few|kids?|both)\b/i;
const THE_LAST_ONE = /^(?:that|this|it|which|then)\b/i;
/** "after six" is a time, not a thing. */
const TIME = new RegExp(`^${A_TIME}`, "i");
const RELATION =
  /\b(?:right\s+|just\s+|soon\s+|sometime\s+|anytime\s+|any\s+time\s+|only\s+)*(before|after|until|till|around|during|once|when|following)\s+(?:(?:i'm|im|i|am|get|getting|done|with|finish(?:ed|ing)?|my|the|a|an|our|his|her|having|have|going|go|to|back|from|heading|taking)\s+)*(?=[a-z])/gi;

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/**
 * The thing named straight after "after" or "before", and how much of the text
 * it takes. In "gym after office meeting" that is the meeting; in "after office
 * meeting at 5" the meeting is what they're doing.
 */
function targetIn(text: string, named: boolean): { target: string; length: number } | null {
  if (NOBODY.test(text) || TIME.test(text)) return null;
  const bed = text.match(BED);
  if (bed) return { target: "Bedtime", length: bed[0].length };
  const wake = text.match(WAKE);
  if (wake) return { target: "Wake", length: wake[0].length };
  const that = text.match(THE_LAST_ONE);
  if (that) return { target: "that", length: that[0].length };
  const known = extractEntities(text);
  if (known.length > 0 && /^(?:[a-z'-]+\s+)?$/i.test(text.slice(0, known[0].start))) {
    let { end } = known[0];
    if (named) for (const next of known.slice(1)) if (next.start - end === 1) end = next.end;
    return { target: capital(text.slice(0, end)), length: end };
  }
  const word = text.match(/^[a-z'-]+/i);
  return word && { target: capital(word[0]), length: word[0].length };
}

/** `rest` is the words without these, with a "·" where each one was. */
export function readPlace(text: string): { where: StructuredConstraint[]; rest: string } {
  const where: StructuredConstraint[] = [];
  const add = (one: StructuredConstraint) => {
    if (!where.some((w) => w.type === one.type && w.target === one.target)) where.push(one);
  };

  let rest = "";
  let from = 0;
  for (const m of text.matchAll(RELATION)) {
    const at = m.index + m[0].length;
    const found = m.index < from || /\blook(?:ing)?\s*$/i.test(text.slice(0, m.index)) ? null : targetIn(text.slice(at), extractEntities(text.slice(0, m.index)).length > 0);
    if (!found) continue;
    const way = m[1].toLowerCase();
    if (/before|until|till|around/.test(way)) add({ type: "before", target: found.target });
    else if (way !== "during") add({ type: "after", target: found.target });
    rest += `${text.slice(from, m.index)} · `;
    from = at + found.length;
  }
  rest += text.slice(from);

  // "gym after", with nothing after it: after whatever came last.
  rest = rest.replace(/\bafter(?:wards?)?\s*[·.]*\s*$/i, () => {
    add({ type: "after", target: "that" });
    return " · ";
  });
  for (const [said, type] of PARTS) {
    if (!said.test(rest)) continue;
    add({ type });
    rest = rest.replace(said, " · ");
  }
  return { where, rest };
}
