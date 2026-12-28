/** What a thing is called: their own words for it, without the words around them. */
import { extractEntities, type EntityMatch } from "./EntityExtractor";

const set = (words: string) => new Set(words.split(/\s+/));

/** Doing words an errand starts with: "buy milk", "submit the report". */
const VERBS = set(
  `buy fix finish submit write practice practise solve take pick drop send reply order book renew print pack prepare plan make sort return
   collect water feed check learn build record edit post publish upload update apply register sign pay visit go attend watch play draw paint
   sew iron cancel start complete get text message ask talk speak decide draft finalise finalize deposit withdraw transfer file install change
   replace repair mow shave shower bathe train drive ride eat organise organize wash hang move clear charge test review memorise memorize
   translate create plant bake sell donate declutter tidy film shoot discuss respond work call analyse analyze`
);
/** The ones that say it all: "pack". */
const ALONE = set("pack shower shave bathe declutter tidy practice practise write draw paint bake iron train film");
/** Words that are never part of a name: they place it, or say something about it. */
const NEVER = set(
  `i i'll i'm im i've ive we need needs want wanna have has got gotta will should must gonna going some about around like maybe also then just
   least so more less roughly approximately minimum max spend with me from till until by before after in into during but every each today tonight
   tomorrow morning afternoon evening night noon am pm hour hours hr hrs min mins minute minutes while when if because since is are was were be
   been it this that again first later quickly now session sessions block blocks time split please pls lol asap too though yet still except
   besides only yes yeah ok okay hey hi hello do does did done doing can can't cannot cant won't dont don't not no never skip miss forget
   interrupt disturb touch keep protect let let's lets aaj nahi hai karna jana instead probably definitely sometime join give had having plus
   together as to on at all both everything bit little excuses plans the end ends ending starts starting finishes over off out back leave leaves leaving reach gets due`
);
const NEGATIVE = set("no not don't dont doesn't never without");
const SMALL = set("the a an my our his her your tomorrow's today's");
/** "chapter 4", "problems 1 to 20" */
const NUMBERED = set("chapter chapters ch unit units lesson lessons lecture lectures module modules part parts section sections week weeks problem problems set sets page pages question questions level levels");

/** The words before something they only point at: "after my class", "study for cat", "meeting in office". */
const POINTED_AT = new RegExp(
  "(?:\\b(?:before|after|until|till|by|following|around|during|once|when|in|at|about|on|for" +
    "|(?<!\\b(?:done|finished|through)\\s)with|(?<!\\b(?:back|home|free|off|away|returning|returned)\\s)from)" +
    "|\\b(?!(?:hours?|hrs?|minutes?|mins?|sessions?|rounds?|some|bit|lots?|rest)\\b)[a-z]+\\s+of)" +
    "\\s+(?:(?:i'm|im|i|am|get|getting|done|finish|finishing|with|my|the|a|an|our|his|her|going|go|to|back|from|tomorrow's|today's)\\s+)*$",
  "i"
);
/** "work 9 to 6 with lunch at 1" is lunch too. */
const isMealWith = (before: string, e: EntityMatch) => MEALS.has(e.normalized) && /\bwith\s+(?:(?:the|my|a|an|our)\s+)?$/i.test(before);
export const isPointedAt = (text: string, e: EntityMatch) => POINTED_AT.test(text.slice(0, e.start)) && !isMealWith(text.slice(0, e.start), e);

/** What another word can go in front of: "team meeting", "maths class", "family dinner". */
const WHICH = set("College Assignment Meeting Revision Project Presentation Research Appointment Interview Design Standup Exam_Prep Mock_Test Breakfast Lunch Dinner");
const MEALS = set("Breakfast Lunch Dinner");
const PEOPLE = set("Family Friends Client_Work Professor");
const APART = set("Gym Walk Run Yoga Stretch Meditation Physio Swim Sport Groceries Laundry Bills Cleaning Shopping Breakfast Lunch Dinner Coffee Movie Gaming Journal");
const has = (group: Set<string>, e: EntityMatch) => group.has(e.normalized.replace(" ", "_"));

/** Two things side by side that are one: "college assignment", "study dsa". "gym dsa" is a list. */
export function isOneThing(a: EntityMatch, b: EntityMatch): boolean {
  if (a.normalized === b.normalized || /^(?:class|lecture)$/i.test(b.original)) return true;
  if (b.normalized === "Meeting" && MEALS.has(a.normalized)) return true;
  if (a.normalized === "Cooking" && MEALS.has(b.normalized)) return true;
  if (has(APART, a)) return false;
  if (MEALS.has(b.normalized) || b.normalized === "Call") return has(PEOPLE, a) || /^office$/i.test(a.original);
  return has(WHICH, b) || /^work$/i.test(b.original) || (/^(?:study|studying|read|reading|revise|revising|meet|cook|call|clean)$/i.test(a.original) && !has(APART, b));
}

/** "buy gym shoes" is an errand, not a gym session. */
const ERRAND = /\b(?:buy|order|pack|book|pick\s+up|drop\s+off|collect|return|renew|fix|repair|print|sell|install|submit|review|discuss|analy[sz]e)\s+(?:(?:the|my|a|an|some|new)\s+)*$/i;
const HOUSEHOLD = set("Groceries Laundry Bills Cleaning Shopping");
/** "pack for college", "brunch with friends", "pick up my sister from school": the words before say what it is. */
const ABOUT = /\b(?:with|for|from|in|at|about)\s+(?:(?:the|my|a|an|our|his|her|tomorrow's|today's)\s+)*$/i;
const TAKES = /\b(?:take|taking|drop|dropping|bring|drive|send|accompany)\s+(?:[a-z']+\s+){1,3}?to\s+(?:(?:the|my|a|an|our|his|her)\s+)*(?:[a-z]+\s+)?$/i;
/** Before it, these say nothing new: "stay at office", "chill with friends". */
const BEING = set(
  "stay staying stuck busy free sit sitting go going goes went head heading work working focus focusing reach reaching make making start starting late early attend attending chill chilling hang hanging"
);
/** "prepare for cat" is still work for the exam. */
const EXAMS = set("CAT_Prep Competitive_Exam Exam_Prep");

/** Where the errand this belongs to starts, or -1. `before` is what they said up to the activity. */
export const errandAt = (before: string) => before.search(ERRAND);
function isSomethingElse(text: string, e: EntityMatch): boolean {
  const before = text.slice(0, e.start);
  if (TAKES.test(before)) return true;
  const about = before.match(ABOUT);
  const said = about ? before.slice(0, about.index).split("·").pop()!.toLowerCase().match(/[a-z']+/g) ?? [] : [];
  return said.some((w) => !NEVER.has(w) && !SMALL.has(w) && !BEING.has(w) && !(has(EXAMS, e) && /^prac|^prep/.test(w)));
}

export type Activity = {
  entity: string;
  /** The word for it: "class", "work out". */
  word: string;
  start: number;
  end: number;
};

/** The known thing this is about: "meeting in office" is a meeting, and "college assignment" is an assignment. */
export function activityIn(text: string): Activity | null {
  const all = extractEntities(text);
  if (all.length === 0) return null;
  const from = Math.max(all.findIndex((e) => !isPointedAt(text, e)), 0);
  let to = from;
  while (all[to + 1] && /^[\s-]$/.test(text.slice(all[to].end, all[to + 1].start)) && isOneThing(all[to], all[to + 1])) to++;
  if (errandAt(text.slice(0, all[from].start)) >= 0 && !HOUSEHOLD.has(all[to].normalized)) return null;
  if ((from > 0 || isPointedAt(text, all[from]) || TAKES.test(text.slice(0, all[from].start))) && isSomethingElse(text, all[from])) return null;
  // "project work" is the project.
  const head = to > from && /^work$/i.test(all[to].original) ? all[to - 1] : all[to];
  return { entity: head.normalized, word: head.original, start: all[from].start, end: all[to].end };
}

type Word = { word: string; start: number; end: number };

/** The words of a text, up to the first gap that isn't just a space. */
function words(text: string, from = 0): Word[] {
  const found: Word[] = [];
  let at = from;
  for (const m of text.slice(from).matchAll(/[a-z0-9][a-z0-9'’/-]*/gi)) {
    const start = from + m.index;
    if (/[^\s]/.test(text.slice(at, start))) break;
    at = start + m[0].length;
    found.push({ word: m[0], start, end: at });
  }
  return found;
}

const names = (w: Word | undefined) => !!w && !NEVER.has(w.word.toLowerCase()) && !VERBS.has(w.word.toLowerCase()) && !/^\d/.test(w.word);
const known = (w: Word) => extractEntities(w.word).length > 0;
/** "with raj", "with my friends". Not "with breaks", and "with lunch" is lunch too. */
const isSomeone = (w: Word | undefined) => names(w) && !/^breaks?$/i.test(w!.word) && extractEntities(w!.word).every((e) => has(PEOPLE, e));

/** Where the words that say which one end: "physics and chemistry" in "study physics and chemistry before dinner". */
function subjectEnd(text: string, activity: Activity): number {
  const after = words(text, activity.end);
  let end = activity.end;
  let pointing = /\s/.test(text.slice(activity.start, activity.end));
  for (let i = 0; i < Math.min(after.length, 7); i++) {
    const [here, next, later] = after.slice(i, i + 3);
    const said = here.word.toLowerCase();
    const before = (after[i - 1]?.word ?? activity.word).toLowerCase();
    if (/^\d+(?:-\d+)?$/.test(said)) {
      if (!NUMBERED.has(before) && !/^(?:to|and)$/.test(before) && !NUMBERED.has(next?.word.toLowerCase() ?? "")) break;
    } else if (/^(?:to|and)$/.test(said) && /^\d+$/.test(before)) {
      if (!/^\d+$/.test(next?.word ?? "")) break;
      continue;
    } else if (/^(?:for|of|or)$/.test(said) || SMALL.has(said)) {
      // "study for cat", "call the bank"
      if (!names(next) && !(SMALL.has(next?.word.toLowerCase() ?? "") && names(later))) break;
      if (!SMALL.has(said)) pointing = true;
      continue;
    } else if (said === "with") {
      if (!isSomeone(SMALL.has(next?.word.toLowerCase() ?? "") ? later : next)) break;
      pointing = true;
      continue;
    } else if (said === "and") {
      if (!names(next) || known(next) || (i === 0 && !pointing)) break;
      continue;
    } else if (NEVER.has(said) || (known(here) && !pointing)) break;
    end = here.end;
  }
  return end;
}

function whichStart(text: string, activity: Activity): number {
  if (!WHICH.has(activity.entity.replace(" ", "_"))) return activity.start;
  const lead = text.slice(0, activity.start).match(/(?:[a-z][a-z'’-]*\s+)+$/i);
  const before = lead ? words(text, lead.index).filter((w) => w.end <= activity.start) : [];
  const first = before.length - 1;
  let i = first;
  while (i >= 0 && first - i < 2 && names(before[i]) && !SMALL.has(before[i].word.toLowerCase()) && !/^(?:for|of|and|or)$/i.test(before[i].word)) i--;
  if (NEGATIVE.has(before[i]?.word.toLowerCase())) return activity.start;
  // "2 assignments"
  const count = /s$/i.test(activity.word) ? text.slice(0, activity.start).match(/(?<![\d:.]|\b[a-z]\s)\b[2-9]\s+$/i) : null;
  return before[i + 1]?.start ?? count?.index ?? activity.start;
}

const sentenceCase = (said: string) => said.charAt(0).toUpperCase() + said.slice(1).toLowerCase();
/** "read" and "Reading" say the same thing; "football" and "Sport" don't. */
const sameWord = (word: string, title: string) => title.toLowerCase().split(" ").some((t) => t.slice(0, 3) === word.toLowerCase().slice(0, 3));

/** One is the other in fewer words: "gym" and "Gym with Sam". */
export function sameName(a: string, b: string): boolean {
  const [one, other] = [a, b].map((name) => name.toLowerCase().replace(/ \(session .*$/, "").split(/\s+/));
  return one.every((w) => other.includes(w)) || other.every((w) => one.includes(w));
}

export type Name = {
  /** What Forge knows it as ("Study"), or their words for something it doesn't know. */
  title: string;
  /** Their own words for it ("Study physics"), when they say something the title doesn't. */
  label?: string;
  /** Where in the text it's named. */
  start: number;
  end: number;
};

function knownName(text: string, activity: Activity): Name {
  const [start, end] = [whichStart(text, activity), subjectEnd(text, activity)];
  const said = text.slice(start, end).replace(/\s+/g, " ").replace(/\b(\w+)(?: \1\b)+/gi, "$1").trim();
  // Only an exam when they say so.
  const guessed = activity.entity === "Exam Prep" && !/exam/i.test(said);
  const adds = guessed || (/\s/.test(said) ? said.toLowerCase() !== activity.entity.toLowerCase() : !sameWord(said, activity.entity));
  return { title: activity.entity, label: adds ? sentenceCase(said) : undefined, start, end };
}

/** "i need to", "there's a", "remember to": what follows is something to do. */
const ASKS = new RegExp(
  "^(?:" +
    "(?:(?:i|we)(?:'ll|'ve|'d|'m|\\s+am|\\s+will|\\s+would)?|im|ive|ill)\\s+(?:(?:also|still|really|just|definitely|probably|only)\\s+)*" +
    "(?:have|need|want|wanna|got|gotta|must|should|gonna|going|planning|supposed|hoping|trying|plan|like)" +
    "|(?:i|we)(?:'ll|\\s+will)" +
    "|there(?:'s|s|\\s+is|\\s+are)" +
    "|make\\s+sure(?:\\s+(?:i|that\\s+i))?|remember|remind\\s+me|(?:don'?t|do\\s+not)\\s+(?:let\\s+me\\s+)?(?:forget|miss)|make\\s+time|find\\s+time|time" +
    "|(?:can|could)\\s+(?:you|i|we)(?:\\s+(?:add|plan|put|schedule))?|add|schedule|include|need|needs|have|want|gotta|must|should|let'?s|let\\s+me|going|gonna|wanna|do|doing" +
    ")\\b(?:\\s+(?:to|for|about|in))*\\s+",
  "i"
);
const LEADING = /^(?:no|not|skip(?:ping)?|cancel(?:l?ing)?|without|(?:don'?t|can'?t|won'?t)(?:\s+(?:do|have|need|want|make))?|and|also|then|so|plus|maybe|hopefully|first|finally|ok(?:ay)?|well|u[mh]+|hey|hi|hello|yeah|yes|please|pls|just|btw|oh|now|today|tonight|aaj|again|to|some|an?|the|my|our|for|of|about|around|at\s+least|more|another|like)\b[\s,]*/i;
const TRAILING = /[\s,]+(?:today|tonight|please|pls|too|also|maybe|later|again|now|asap|sometime|somehow|first|hopefully|due|as\s+well|or\s+so|or\s+something|if\s+possible|a\s+bit|a\s+little|and|or|then|to|for|at|by|in|on|of|with|the|a|an|my|is|are)$/i;
const CLAUSE = /\s+(?:because|since|if|so\s+that|when|while|which|who|but|before|after)\b.*$/i;

/** They're talking, not planning. */
const TALK =
  /^(?:is|are|looks?|seems?|feels?)\b|\b(?:it|its|it's|you|your|he|she|they|i|i'm|im|me|nothing|something|anything|everything|things?|stuff|lots?|much|many|sure|what|how|why|who|where|am|was|were|been|be|being|feel|feeling|felt|know|think|thinking|guess|idea|life|myself|usual|(?:my|the|an?|good|great|busy|long|short|light|easy|chill|slow|rough|tough|bad|whole|full|new|big|lazy|hard|heavy|packed|crazy|hectic|normal|free|rest)\s+days?|days?\s+(?:ahead|off)|morning|(?:this|that)$)\b|^(?:day|home|there|here|forge|traffic)$/i;
const NOTHING_TO_DO = /^(?:no|not|very|really|too|help|time|energy|motivation|fun|food|sleep|sleeping|asleep|wake|rest|resting|relax|relaxing|chill|chilling|decompress|unwind|breathe|break|stay|keep|stop|see|believe|get\s+(?:up|better|home|there|over)|a?wake|recover|back|go\s+home|commute|travel|deadline|days?|take\s+(?:\w+\s+)?breaks?)\b|\b(?:birthday|anniversary)$/i;
const FEELING =
  /^(?:sick|ill|good|great|fine|bad|sad|mad|down|low|high|free|bored|calm|happy|busy|tired|lazy|sleepy|hungry|angry|cranky|moody|groggy|anxious|nervous|excited|exhausted|drained|stuck|lost|late|early|ready|alone|sore|numb|meh|nope|nah|yep|sure|sorry|thanks|thank|cool|nice|wow|lol|haha|idk|hmm+|bro|dude|man|perfect|awesome|alright|right|whatever|bye|goodnight|test|testing|headaches?|colds?|fever|cough|flu|migraine|hangover|pain|cramps?|[a-z]+(?:whelmed|austed|ressed|trated|vated|oring|ustrating))\b/i;

/** The name of something Forge doesn't know, or null when it's only talk. */
function unknownName(text: string, { timed, listed, agreed, asked = false }: Around & { asked?: boolean }): Name | null {
  for (const part of text.matchAll(/[^·]+/g)) {
    let said = part[0];
    let start = part.index;
    const cut = (length: number) => {
      said = said.slice(length);
      start += length;
    };
    cut(said.match(/^[^a-z0-9]*/i)![0].length);
    for (let m; (m = said.match(ASKS) ?? said.match(LEADING)); cut(m[0].length)) {
      if (ASKS.test(said)) asked = true;
    }
    said = said.replace(CLAUSE, "").replace(/[^a-z0-9)]+$/i, "");
    while (TRAILING.test(said)) said = said.replace(TRAILING, "");
    if (!/[a-z]{2}/i.test(said)) continue;

    const count = said.split(/\s+/).length;
    const verb = said.split(/\s+/)[0].toLowerCase();
    const errand = VERBS.has(verb) && (count > 1 || ALONE.has(verb));
    const bare = !errand && FEELING.test(said);
    if (!agreed && (TALK.test(said) || bare || (!timed && NOTHING_TO_DO.test(said)))) return null;
    if (!(agreed || errand || (timed && count <= 6) || (asked && count <= 6) || (listed && count <= 3))) return null;
    const name = said.split(/\s+/).slice(0, 8).join(" ");
    return { title: sentenceCase(name), start, end: start + name.length };
  }
  return null;
}

type Around = {
  /** They gave it a time or a length. */
  timed: boolean;
  /** It's in a list with things Forge knows. */
  listed: boolean;
  /** It's a list they already said yes to, so every line is something to do. */
  agreed?: boolean;
};

/** `text` is what they said about one thing, with a "·" where a time or a place was. */
export function nameOf(text: string, around: Around): Name | null {
  const activity = activityIn(text);
  // With something Forge knows in it, it's more than a word on its own.
  if (!activity) return unknownName(text, { ...around, asked: extractEntities(text).length > 0 });
  // "i have a lot of work" is a feeling, not a day at the office.
  const much = text.slice(0, activity.start).match(/\b(?:lots?|bit|ton|tons|load|loads|bunch|much|enough|more|less|no\s+more)\s+(?:of\s+)?$/i)?.[0];
  if (much && !around.timed && (activity.entity === "Office" || !/^bit/i.test(much))) return null;
  return knownName(text, activity);
}

/** "prepare for it", "then analyse it" */
const WITH_IT = /\b([a-z]+)((?:\s+(?:for|on|about|with))?)\s+(?:it|them)\b(?!\s+(?:a|an|the|my|to|is|was|all|up|out|easy|slow|light|simple|short)\b)/i;
const NOT_WITH_IT = set("make get go do call take start keep");

/** What they said, with "it" as the thing they said before: "prepare for interview". */
export function withoutIt(text: string, last: string): string {
  return text.replace(WITH_IT, (said, verb: string, way: string) => {
    if (!VERBS.has(verb.toLowerCase()) || NOT_WITH_IT.has(verb.toLowerCase())) return said;
    const [first, ...rest] = last.toLowerCase().split(" ");
    // "write the report, then review it" is about the report, not about writing it.
    const it = VERBS.has(first) && rest.length > 0 ? rest.join(" ").replace(/^(?:for|on|about|with)\s+/, "") : last.toLowerCase();
    return `${verb}${way} ${it}`;
  });
}
