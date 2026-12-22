/** What is left of today, in the two lines above the chat, and what a spoken time means. */
import { displayTitle, type Commitment } from "../types/commitment";
import type { TodayPlan } from "../types/todayPlan";
import { formatTime, parseTimeToMinutes } from "../utils/timeUtils";

const SHOWN = 4;
/** From here on, a bare "1" or "12" is tonight. */
const LATE = 21 * 60;
const DAY_START = 4 * 60;
const DAY_END = 28 * 60;
const HALF_DAY = 12 * 60;

const name = (c: Commitment) => displayTitle(c).toLowerCase();
const short = (time: string) => time.replace(/ [AP]M$/, "");

function length(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h}h` : "", m ? `${m}m` : ""].filter(Boolean).join(" ");
}

export function dayAhead(plan: TodayPlan, now: number, activeId?: string): { now: string; next: string } {
  const open = plan.commitments
    .filter((c) => !c.completed)
    .map((c) => {
      const start = parseTimeToMinutes(c.startTime);
      const end = parseTimeToMinutes(c.endTime);
      return { c, start, end: end < start ? end + 24 * 60 : end };
    })
    .sort((a, b) => a.start - b.start);
  const current = open.find((s) => s.c.id === activeId) ?? open.find((s) => s.start <= now && now < s.end);
  const ahead = open.filter((s) => s !== current && s.start > now);
  const say = (s: (typeof open)[number]) => `${name(s.c)} ${short(s.c.startTime)}`;

  const listed = ahead.slice(0, SHOWN).map(say);
  if (ahead.length > SHOWN) listed.push(`+ ${ahead.length - SHOWN} more`);
  const next = listed.join(" · ");

  if (current) {
    const doing = now < current.end ? `${name(current.c)} until ${short(current.c.endTime)}` : `still in ${name(current.c)}`;
    return { now: `${doing} · then ${ahead[0] ? say(ahead[0]) : "nothing else planned"}`, next };
  }
  const clock = formatTime(now / 60).toLowerCase();
  return {
    now: ahead[0] ? `${clock} · ${length(ahead[0].start - now)} free before ${name(ahead[0].c)}` : `${clock} · nothing else planned today`,
    next,
  };
}

const NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
const WORDS = Object.keys(NUMBERS).join("|");
const UNIT = "(?:hours?|hrs?|h|minutes?|mins?|m)\\b";

const LENGTH = new RegExp(
  `\\bhalf an? hour\\b|\\b(?:(\\d+(?:\\.\\d+)?|an?|${WORDS})\\s*(?:hours?|hrs?|h)(?:\\s*(and a half)|\\s*(?:and\\s+)?(\\d+)\\s*(?:minutes?|mins?|m))?|(\\d+|${WORDS})\\s*(?:minutes?|mins?|m))\\b`,
  "i"
);
const count = (word: string) => (/^an?$/i.test(word) ? 1 : NUMBERS[word.toLowerCase()] ?? parseFloat(word));

/** The first length in the text ("an hour and a half", "30 mins"), and the words used for it. */
export function findLength(text: string): { minutes: number; said: string } | null {
  const m = text.match(LENGTH);
  if (!m) return null;
  let minutes = 30;
  if (m[1]) minutes = count(m[1]) * 60 + (m[2] ? 30 : m[3] ? parseInt(m[3], 10) : 0);
  else if (m[4]) minutes = count(m[4]);
  return { minutes: Math.round(minutes), said: m[0] };
}

const HOURS = `(?:\\d{1,2}|${WORDS})`;
const HINDI: Record<string, number> = {
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, panch: 5, paanch: 5, che: 6, chhe: 6, chah: 6, saat: 7, sat: 7, aath: 8, aat: 8, nau: 9, das: 10, gyarah: 11, barah: 12,
};
const hourOf = (word: string) => NUMBERS[word.toLowerCase()] ?? HINDI[word.toLowerCase()] ?? parseInt(word, 10);
const PAST_HALF = new RegExp(`\\b(half|quarter)\\s+(?:(past|to)\\s+)?(${HOURS})\\b(?!\\s*${UNIT})`, "gi");
const THIRTY = new RegExp(`\\b(${WORDS})\\s+(fifteen|thirty|forty[\\s-]?five)\\b(?!\\s*${UNIT})`, "gi");
const DIGITS = /\b(at|by|around|to|till|until)\s+(\d{1,2})([0-5]\d)\b(?!\s*[a-z%]*s\b)/gi;
const BAJE = new RegExp(`\\b(?:(sa+dhe)\\s+)?(\\d{1,2}|${Object.keys(HINDI).join("|")})\\s+baje\\b`, "gi");

/** "half past seven", "at 730", "saat baje" written as clock times. */
export function asClock(text: string): string {
  return text
    .replace(PAST_HALF, (said, part: string, way: string | undefined, word: string) => {
      const hour = hourOf(word);
      if (/quarter/i.test(part) && !way) return said;
      if (/^to$/i.test(way ?? "")) return `${hour === 1 ? 12 : hour - 1}:${/half/i.test(part) ? "30" : "45"}`;
      return `${hour}:${/half/i.test(part) ? "30" : "15"}`;
    })
    .replace(THIRTY, (_, word: string, minutes: string) => `${hourOf(word)}:${/^fif/i.test(minutes) ? "15" : /^thi/i.test(minutes) ? "30" : "45"}`)
    .replace(DIGITS, (said, at: string, hour: string, minutes: string) => (parseInt(hour, 10) < 24 ? `${at} ${hour}:${minutes}` : said))
    .replace(BAJE, (_, half: string | undefined, word: string) => `${hourOf(word)}${half ? ":30" : ""}`);
}

const WAIT = new RegExp(`\\b(?:in|after)\\s+(?:about\\s+)?(?:${LENGTH.source})|(?:${LENGTH.source})\\s+from\\s+now\\b`, "gi");
const NOW_WORD = /\b(?:right now|now|abhi)\b/i;
const nextFive = (minutes: number) => Math.ceil(minutes / 5) * 5;

/** "in 30 minutes" and "an hour from now", written as the time that is. */
export function waitsAsClock(text: string, now: number): string {
  return text.replace(WAIT, (said) => `at ${formatTime(nextFive(now + (findLength(said)?.minutes ?? 0)) / 60)}`);
}

/** Times counted from now: "now", "in 30 minutes". */
export function timesFromNow(text: string, now: number): number[] {
  return [...(NOW_WORD.test(text) ? [now] : []), ...(text.match(WAIT) ?? []).map((said) => now + (findLength(said)?.minutes ?? 0))];
}

const TIME = new RegExp(
  `\\b(noon|midnight|(\\d{1,2}|${WORDS})(?:[:.](\\d{2}))?\\s*([ap]\\.?m\\b\\.?)?)(?![:.]?\\d)(?!\\s*${UNIT})`,
  "i"
);
const MORNING = /\b(?:morning|subah)\b/i;
const LATER = /\b(?:afternoon|evening|tonight|night|dopahar|shaam|raat)\b/i;

/** Day minutes for a spoken time, as the next one after `now`. null if it is not a time. */
export function nextTime(said: string, now: number): number | null {
  const wait = /\bin\s/i.test(said) ? findLength(said) : null;
  if (wait && new RegExp(`\\bin\\s+${wait.said}`, "i").test(said)) return Math.ceil((now + wait.minutes) / 5) * 5;

  const m = asClock(said).match(TIME);
  if (!m) return null;
  if (/^noon$/i.test(m[1])) return HALF_DAY;
  if (/^midnight$/i.test(m[1])) return 24 * 60;
  const hour = NUMBERS[m[2].toLowerCase()] ?? parseInt(m[2], 10);
  const minute = m[3] ? parseInt(m[3], 10) : 0;
  if (hour > 23 || minute > 59) return null;

  /** 12:00 to 3:59 in the morning is the end of today. */
  const inDay = (minutes: number) => (minutes < DAY_START ? minutes + 24 * 60 : minutes);
  if (hour > 12 || hour === 0) return inDay(hour * 60 + minute);
  const am = inDay((hour % 12) * 60 + minute);
  const pm = (hour % 12) * 60 + HALF_DAY + minute;
  if (m[4]) return /^a/i.test(m[4]) ? am : pm;
  if (MORNING.test(said)) return am;
  if (LATER.test(said)) return /\b(?:night|raat)\b/i.test(said) && am > 24 * 60 - 1 ? am : pm;

  const possible = [am, pm].filter((t) => t < DAY_END && (t < 24 * 60 || now >= LATE)).sort((a, b) => a - b);
  return possible.find((t) => t >= now - 5) ?? possible[possible.length - 1];
}

const EVERY_TIME = new RegExp(TIME.source, "gi");

/** Every time that could be meant in the text. */
export function timesIn(text: string, now: number): number[] {
  return [...(asClock(text).match(EVERY_TIME) ?? []).flatMap((said) => nextTime(said, now) ?? []), ...timesFromNow(text, now).map(nextFive)];
}
