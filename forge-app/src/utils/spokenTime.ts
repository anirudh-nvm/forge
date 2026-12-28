/** What spoken times and lengths mean: "half past six", "in 30 minutes", "an hour and a half". */
import { formatTime } from "./timeUtils";

/** From here on, a bare "1" or "12" is tonight. */
export const LATE = 21 * 60;
/** A day runs from 4 AM to 4 AM. */
const DAY_START = 4 * 60;
const HALF_DAY = 12 * 60;

const NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
const HINDI: Record<string, number> = {
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, panch: 5, paanch: 5, che: 6, chhe: 6, chah: 6, saat: 7, sat: 7, aath: 8, aat: 8, nau: 9, das: 10, gyarah: 11, barah: 12,
};
const WORDS = Object.keys(NUMBERS).join("|");
const HINDI_WORDS = Object.keys(HINDI).join("|");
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
const hourOf = (word: string) => NUMBERS[word.toLowerCase()] ?? HINDI[word.toLowerCase()] ?? parseInt(word, 10);
const PAST_HALF = new RegExp(`\\b(half|quarter)\\s+(?:(past|to)\\s+)?(${HOURS})\\b(?!\\s*${UNIT})`, "gi");
const THIRTY = new RegExp(`\\b(${WORDS})\\s+(fifteen|thirty|forty[\\s-]?five)\\b(?!\\s*${UNIT})`, "gi");
const DIGITS = /\b(at|by|around|to|till|until)\s+(\d{1,2})([0-5]\d)\b(?!\s*[a-z%]*s\b)/gi;
const BAJE = new RegExp(`\\b(?:(sa+dhe)\\s+)?(\\d{1,2}|${HINDI_WORDS})\\s+baje\\b`, "gi");
const OCLOCK = new RegExp(`\\b(${HOURS})\\s*o'?\\s?clock\\b`, "gi");
const DIGIT_TIME = "\\d{1,2}(?::\\d{2})?(?:[ap]m)?";

const HOURS_HINDI = new RegExp(`\\b(?:(${HINDI_WORDS})\\s+|(aadh[ae])\\s+)?(?:ghant[ae])\\b`, "gi");
const AND_A_HALF = new RegExp(`\\b(\\d+|an?|${WORDS})\\s+and\\s+(?:a\\s+)?half\\s+(?=hours?\\b|hrs?\\b)`, "gi");
const LENGTHS_BETWEEN = /\b(\d+(?:\.\d+)?)\s*(?:-|–|to|or)\s*(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?)\b/gi;

/** Lengths written one way: "2 and a half hours", "a couple of hours", "2-3 hours", "90-minute". */
const asLength = (text: string) =>
  text
    .replace(HOURS_HINDI, (_, n: string | undefined, half: string | undefined) => (half ? "30 minutes" : n ? `${hourOf(n)} hours` : "hours"))
    .replace(/(\d+)½/g, "$1.5")
    .replace(/\b(\d+)h(\d{2})\b/gi, "$1 hours $2 minutes")
    .replace(/\b(?:a\s+)?couple\s+(?:of\s+)?(?=hours?\b|hrs?\b|minutes\b|mins\b)/gi, "2 ")
    .replace(/\b(?:a\s+)?few\s+(?=hours\b|hrs\b)/gi, "3 ")
    .replace(/\bhalf\s+(?:an?\s+)?(?:hour|hr)\b/gi, "30 minutes")
    .replace(AND_A_HALF, (_, n: string) => `${count(n) + 0.5} `)
    .replace(/\b(?:an?\s+)?hour\s+and\s+(?:a\s+)?half\b/gi, "1.5 hours")
    .replace(LENGTHS_BETWEEN, (_, from: string, to: string, unit: string) => {
      const minutes = ((parseFloat(from) + parseFloat(to)) / 2) * (/^h/i.test(unit) ? 60 : 1);
      return `${Math.round(minutes / 5) * 5} minutes`;
    })
    .replace(/(\d)-(?=(?:hours?|hrs?|minutes?|mins?)\b)/gi, "$1 ");

/** Times and lengths written one way: "half past seven", "at 730", "saat baje", "6ish", "9 se 4", "7 p.m.". */
export function asClock(text: string): string {
  return asLength(text.replace(/[‘’]/g, "'"))
    .replace(/(\d)\s*([ap])\.\s?m\b\.?/gi, "$1$2m")
    .replace(/(\d)\s+([ap]m)\b/gi, "$1$2")
    .replace(/\b(\d{1,2}(?:[ap]m)?)to(?=\d)/gi, "$1 to ")
    .replace(/\b12\s*(?=noon\b|midnight\b)/gi, "")
    .replace(PAST_HALF, (said, part: string, way: string | undefined, word: string) => {
      const hour = hourOf(word);
      if (/quarter/i.test(part) && !way) return said;
      if (/^to$/i.test(way ?? "")) return `${hour === 1 ? 12 : hour - 1}:${/half/i.test(part) ? "30" : "45"}`;
      return `${hour}:${/half/i.test(part) ? "30" : "15"}`;
    })
    .replace(THIRTY, (_, word: string, minutes: string) => `${hourOf(word)}:${/^fif/i.test(minutes) ? "15" : /^thi/i.test(minutes) ? "30" : "45"}`)
    .replace(DIGITS, (said, at: string, hour: string, minutes: string) => (parseInt(hour, 10) < 24 ? `${at} ${hour}:${minutes}` : said))
    .replace(BAJE, (_, half: string | undefined, word: string) => `${hourOf(word)}:${half ? "30" : "00"}`)
    .replace(OCLOCK, (_, word: string) => `${hourOf(word)}:00`)
    .replace(new RegExp(`\\b(${DIGIT_TIME})\\s*-?\\s*ish\\b`, "gi"), "around $1")
    .replace(new RegExp(`\\b(${DIGIT_TIME})\\s+se\\s+pehle\\b`, "gi"), "before $1")
    .replace(new RegExp(`\\b(${DIGIT_TIME})\\s+se\\s+(${DIGIT_TIME})(?:\\s+tak)?\\b`, "gi"), "$1 to $2")
    .replace(new RegExp(`\\b(${DIGIT_TIME})\\s+tak\\b`, "gi"), "till $1")
    .replace(new RegExp(`\\b(${DIGIT_TIME})\\s+(?:ke\\s+)?baad\\b`, "gi"), "after $1");
}

const NOT_A_WAIT = "(?!\\s+(?:of|blocks?|sessions?|chunks?|parts?|slots?|each)\\b)";
const WAIT = new RegExp(`\\b(?:in|after)\\s+(?:about\\s+)?(?:${LENGTH.source})${NOT_A_WAIT}|(?:${LENGTH.source})\\s+from\\s+now\\b`, "gi");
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
  `\\b(noon|midnight|(\\d{1,2}|${WORDS})(?:[:.](\\d{2}))?\\s*([ap]\\.?m\\b\\.?)?)(?![:.]?\\d|\\w)(?!\\s*${UNIT})`,
  "i"
);
const MORNING = /\b(?:morning|subah)\b/i;
const LATER = /\b(?:afternoon|evening|tonight|night|dopahar|shaam|raat)\b/i;
const NIGHT = /\b(?:tonight|night|raat)\b/i;

/** Patterns for finding a time or a length inside a longer one, with nothing captured. */
const inside = (pattern: RegExp) => `(?:${pattern.source.replace(/\((?!\?)/g, "(?:")})`;
export const A_TIME = inside(TIME);
export const A_LENGTH = inside(LENGTH);

/** Every day minute a spoken time could be, in order: "6" is 6 AM or 6 PM, "6 pm" is one. The words around it can settle it. */
export function timesFor(said: string, around: string = said): number[] {
  const m = asClock(said).match(TIME);
  if (!m) return [];
  if (/^noon$/i.test(m[1])) return [HALF_DAY];
  if (/^midnight$/i.test(m[1])) return [24 * 60];
  const hour = NUMBERS[m[2].toLowerCase()] ?? parseInt(m[2], 10);
  const minute = m[3] ? parseInt(m[3], 10) : 0;
  if (hour > 23 || minute > 59) return [];

  /** 12:00 to 3:59 in the morning is the end of today. */
  const inDay = (minutes: number) => (minutes < DAY_START ? minutes + 24 * 60 : minutes);
  if (hour > 12 || hour === 0) return [inDay(hour * 60 + minute)];
  const am = inDay((hour % 12) * 60 + minute);
  const pm = (hour % 12) * 60 + HALF_DAY + minute;
  if (m[4]) return [/^a/i.test(m[4]) ? am : pm];
  if (MORNING.test(around)) return [am];
  if (LATER.test(around)) return [NIGHT.test(around) && am >= 24 * 60 ? am : pm];
  return am < pm ? [am, pm] : [pm, am];
}

/** Without am or pm, a time past midnight is only meant once it's late. */
export const likely = (times: number[], now: number) => (times.length === 1 || now >= LATE ? times : times.filter((t) => t < 24 * 60));

/** Day minutes for a spoken time, as the next one after `now`. null if it is not a time. */
export function nextTime(said: string, now: number): number | null {
  const wait = /\bin\s/i.test(said) ? findLength(said) : null;
  if (wait && new RegExp(`\\bin\\s+${wait.said}`, "i").test(said)) return nextFive(now + wait.minutes);
  const possible = likely(timesFor(said), now);
  return possible.find((t) => t >= now - 5) ?? possible[possible.length - 1] ?? null;
}

const EVERY_TIME = new RegExp(TIME.source, "gi");

/** Every time that could be meant in the text. */
export function timesIn(text: string, now: number): number[] {
  return [...(asClock(text).match(EVERY_TIME) ?? []).flatMap((said) => nextTime(said, now) ?? []), ...timesFromNow(text, now).map(nextFive)];
}
