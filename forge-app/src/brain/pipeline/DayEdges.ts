/** What they say about the day itself: when they get up, go to bed, and have time. None of it is something to do. */
import { A_LENGTH, A_TIME, timesFor } from "../../utils/spokenTime";
import type { DayEdges } from "../types";
import { readWhen } from "./When";

const SAYS = "(?:(?:and|then|but|i|i'll|i'm|im|i've|will|am|be|need|want|have|has|got|going|gonna|should|must|gotta|to|also|only|planning|probably|usually)\\s+)*";
const AT = "(?:(?:at|by|around|about|before|till|until|is|like|latest|no\\s+later\\s+than)\\s+)";
const TO = "\\s*(?:-|–|\\b(?:to|till|until|and)\\b)\\s*";

const BED = new RegExp(
  `\\b(before\\s+(?:i\\s+|going\\s+to\\s+|go\\s+to\\s+|heading\\s+to\\s+|my\\s+)*)?${SAYS}(?:(?:go|get)\\s+to\\s+|in\\s+)?(?:sleep(?:ing)?|bed(?:\\s?time)?|asleep)\\s+(?:${AT}+(${A_TIME})|(?:from\\s+)?(${A_TIME})${TO}(${A_TIME}))(?!\\w)`,
  "gi"
);
const UP_TILL = new RegExp(`\\b${SAYS}(?:stay(?:ing)?\\s+up|up|awake)\\s+(?:till|until|til|upto)\\s+(?:around\\s+|about\\s+|like\\s+)?(${A_TIME})`, "gi");
const SLEEP_FOR = new RegExp(`\\b${SAYS}(?:sleep(?:ing)?\\s+(?:for\\s+)?(?:at\\s+least\\s+)?${A_LENGTH}|(?:at\\s+least\\s+)?${A_LENGTH}(?:\\s+of)?\\s+sleep\\b)`, "gi");
const WAKE = new RegExp(`\\b${SAYS}(?:wake|waking|woke|get|getting|got)\\s+up\\s+${AT}+(${A_TIME})`, "gi");

const WHEN = `(?:(?:from|after|by|at|around|about|till|until|til|before|between|past|only)\\s+)*${A_TIME}(?:${TO}${A_TIME})?`;
const TIME_FOR = new RegExp(
  `\\b${SAYS}(?:(not\\s+(?:be\\s+)?(?:free|available)|busy|occupied|tied\\s+up|unavailable)|(?:free|available|(?<!\\bleav(?:e|ing)\\s)(?:come\\s+|coming\\s+|get\\s+|getting\\s+|got\\s+|reach\\s+|reaching\\s+|return\\s+)?(?:back\\s+)?(?:at\\s+)?home|time))\\s+(${WHEN}(?:\\s+and\\s+(?:from\\s+)?${A_TIME}${TO}${A_TIME})*)`,
  "gi"
);

/** Bedtimes are said without am or pm: "sleep at 11", "sleep at 2". */
const BEDTIMES: [number, number] = [20 * 60, 28 * 60];
const MORNINGS: [number, number] = [4 * 60, 12 * 60];
const LONGEST_NAP = 3 * 60;
const within = ([from, to]: [number, number], said: string) => timesFor(said).find((t) => t >= from && t <= to);

/** `rest` is what they said without these, so nobody is told to "sleep, 11 PM to midnight". */
export function readDay(text: string, now: number): DayEdges & { rest: string } {
  const day: DayEdges = { wake: undefined, bed: undefined, free: [], busy: [] };
  const goesToBed = (said: string) => {
    const bed = within(BEDTIMES, said);
    if (bed !== undefined && bed > now) day.bed = bed;
  };

  const rest = text
    .replace(BED, (all, before: string | undefined, at: string | undefined, from: string | undefined, to: string | undefined) => {
      const [first, last] = [from, to].map((said) => (said ? timesFor(said)[0] : 0));
      if (from && (last - first + 12 * 60) % (12 * 60) <= LONGEST_NAP) return all;
      goesToBed(at ?? from!);
      return before ? "before bed" : ",";
    })
    .replace(UP_TILL, (_, at: string) => {
      goesToBed(at);
      return ",";
    })
    .replace(SLEEP_FOR, ",")
    .replace(WAKE, (all, at: string) => {
      const wake = /\bwoke\b/i.test(all) ? undefined : within(MORNINGS, at);
      if (wake !== undefined && wake > now) day.wake = wake;
      return ",";
    })
    .replace(TIME_FOR, (_, busy: string | undefined, when: string) => {
      for (const stretch of when.split(/\s+and\s+(?=(?:from\s+)?\S+\s*(?:-|–|to|till|until)\s*\S+\s*$)/i)) {
        // "home by 6" is free from 6.
        const { start, end, after, before } = readWhen(stretch.replace(/\bby\b/gi, "at"), { entity: null, now });
        const from = after ?? start;
        const until = before ?? end;
        const open = { start: until !== undefined && from === undefined ? now : from ?? now, end: until ?? Infinity };
        if (!busy) day.free.push(open);
        else if (from !== undefined && until !== undefined) day.busy.push(open);
        // "busy till 4" is free from 4, and "busy after 8" is free until then.
        else day.free.push(until !== undefined ? { start: until, end: Infinity } : { start: now, end: from! });
      }
      return ",";
    });
  return { ...day, rest: rest.replace(/\s*,(?:\s*,)+/g, ",").trim() };
}
