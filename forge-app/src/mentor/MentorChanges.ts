/**
 * Changing a planned day by talking. The mentor names items by short ids and
 * repeats the user's words for a time; this turns that into changes the phone
 * can place, and drops whatever the user didn't say.
 */
import { mergeChanges, placeChanges, spoken, isOnCalendar, type DayChange, type DayPart } from "../day/PlaceChanges";
import { readLine } from "../day/ChangesFromText";
import { asClock, timesFromNow, timesIn } from "../day/DayAhead";
import { displayTitle, isKept, type Commitment } from "../types/commitment";
import type { TodayPlan } from "../types/todayPlan";
import { parseTimeToMinutes } from "../utils/timeUtils";
import { soundsLikeDanger } from "./ToldMemory";

export type PlannedDay = {
  plan: TodayPlan;
  /** Day minutes. */
  now: number;
  activeId?: string;
  /** Agreed in this conversation, not saved yet. */
  soFar: DayChange[];
};

const MOST_CHANGES = 6;
const LONGEST = 16 * 60;
const HALF_DAY = 12 * 60;
/** "in half an hour" may be rounded. */
const A_MOMENT = 5;
const PARTS = ["morning", "afternoon", "evening"];

const nameOf = (c: Commitment) => displayTitle(c).toLowerCase();
const inOrder = (plan: TodayPlan) => [...plan.commitments].sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
const added = (changes: DayChange[]) => changes.flatMap((c) => (c.type === "add" && c.id ? [{ ...c, id: c.id }] : []));

/** Short ids to real ones: c1 is on the plan, n1 was added in this conversation. */
function idsOf({ plan, soFar }: PlannedDay): Map<string, string> {
  return new Map([...inOrder(plan).map((c, i) => [`c${i + 1}`, c.id] as const), ...added(soFar).map((c, i) => [`n${i + 1}`, c.id] as const)]);
}

export function planLines(planned: PlannedDay): string {
  const { plan, soFar, activeId } = planned;
  const short = new Map([...idsOf(planned)].map(([a, b]) => [b, a]));
  const names = new Map(plan.commitments.map((c) => [c.id, nameOf(c)]));
  const state = (c: Commitment) =>
    c.completed ? (isKept(c) ? "finished" : "let go") : c.id === activeId ? "happening now" : isOnCalendar(c, plan) ? "calendar" : c.locked ? "fixed" : "flexible";
  const lines = inOrder(plan).map((c) => `${short.get(c.id)} | ${nameOf(c)} | ${c.startTime} to ${c.endTime} | ${state(c)}`);
  const agreed = soFar.map((c) => {
    const id = short.get(c.id ?? "");
    const at = "start" in c && c.start !== undefined ? ` at ${spoken(c.start)}` : "part" in c && c.part ? ` in the ${c.part}` : "after" in c && c.after ? ` after ${names.get(c.after) ?? "that"}` : "before" in c && c.before ? ` before ${names.get(c.before) ?? "that"}` : "";
    switch (c.type) {
      case "add":
        return `${id} | add ${c.title.toLowerCase()}${at}${c.minutes ? ` for ${c.minutes} minutes` : ""}`;
      case "move":
        return `${id} | move ${names.get(c.id)}${at || ` by ${c.shift ?? 0} minutes`}`;
      case "resize":
        return `${id} | make ${names.get(c.id)} ${c.minutes} minutes`;
      case "drop":
        return `${id} | let go of ${names.get(c.id)}${c.tomorrow ? " until tomorrow" : ""}`;
      case "keep":
        return `${id} | keep ${names.get(c.id)} where it is`;
    }
  });
  return [
    `today's plan:\n${lines.length > 0 ? lines.join("\n") : "nothing planned."}`,
    agreed.some(Boolean) ? `changes agreed in this conversation, not saved until they tap:\n${agreed.filter(Boolean).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}

/** What the plan itself backs up, when the mentor talks about it. */
export function plannedSources({ plan }: PlannedDay): string[] {
  return plan.commitments.map((c) => `today ${nameOf(c)} ${c.startTime} to ${c.endTime}${c.completed ? ` ${c.outcome === "skipped" || c.outcome === "notCompleted" ? "missed skipped" : "finished completed done"}` : " planned"}`);
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const whole = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : undefined);

function clockTime(v: unknown): number | null {
  const m = text(v).match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const minutes = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  if (minutes >= 28 * 60 || parseInt(m[2], 10) > 59) return null;
  return minutes < 4 * 60 ? minutes + 24 * 60 : minutes;
}

/** The same time on a clock face, whichever half of the day. */
const sameFace = (a: number, b: number) => (a - b) % HALF_DAY === 0;

export function readChanges(raw: unknown, planned: PlannedDay, theirWords: string): { changes: DayChange[]; ask: string } {
  if (!Array.isArray(raw)) return { changes: [], ask: "" };
  const { plan, now, soFar } = planned;
  const ids = idsOf(planned);
  const changes: DayChange[] = [];
  const unsure: string[] = [];
  const spokenTimes = timesIn(theirWords, now);
  // "5pm" can't mean 5 in the morning. Only a bare hour may be either, and the mentor knows dinner is at night.
  const counted = timesFromNow(theirWords, now);
  const theirs = (time: number) => spokenTimes.some((t) => t === time) || counted.some((t) => Math.abs(t - time) <= A_MOMENT) || (saidBare(theirWords, time) && time >= now - 5);

  for (const item of raw.slice(0, MOST_CHANGES)) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const kind = text(o.do);
    const id = ids.get(text(o.id));
    const title = text(o.title).toLowerCase().slice(0, 60);
    const minutes = whole(o.minutes);
    const length = minutes !== undefined && minutes >= 5 && minutes <= LONGEST ? minutes : undefined;
    if (kind === "add" ? !title : !id) continue;

    if (kind === "drop") {
      changes.push({ type: "drop", id: id!, ...(o.tomorrow === true ? { tomorrow: true } : {}), ...(o.mistake === true ? { mistake: true } : {}) });
      continue;
    }
    if (kind === "keep") {
      changes.push({ type: "keep", id: id! });
      continue;
    }
    if (kind === "resize") {
      if (length) changes.push({ type: "resize", id: id!, minutes: length });
      continue;
    }
    if (kind !== "add" && kind !== "move") continue;

    const own = plan.commitments.find((c) => c.id === id);
    const name = kind === "add" ? title : own ? nameOf(own) : added(soFar).find((c) => c.id === id)?.title.toLowerCase() ?? "that";
    const other = (v: unknown) => {
      const found = ids.get(text(v));
      return found !== id ? found : undefined;
    };
    const time = clockTime(o.time);
    const part = PARTS.includes(text(o.part)) ? (text(o.part) as DayPart) : undefined;
    const shift = whole(o.shift);

    if (time !== null && !theirs(time)) {
      unsure.push(name);
      continue;
    }
    const [after, before] = [other(o.after), other(o.before)];
    const where = time !== null ? { start: time } : after ? { after } : before ? { before } : part ? { part } : null;

    if (kind === "add") {
      changes.push({ type: "add", title, ...where, ...(length ? { minutes: length } : {}) });
      continue;
    }
    if (where) changes.push({ type: "move", id: id!, ...where });
    else if (shift && Math.abs(shift) <= LONGEST) changes.push({ type: "move", id: id!, shift });
    else unsure.push(name);
    if (length && changes[changes.length - 1]?.type === "move") changes.push({ type: "resize", id: id!, minutes: length });
  }
  return { changes, ask: unsure.length > 0 ? `what time did you want for ${unsure.join(" and ")}?` : "" };
}

/** Whether they said this time without am or pm, so it could be either. */
function saidBare(words: string, time: number): boolean {
  const hour = Math.floor(time / 60) % 12 || 12;
  const minute = time % 60;
  const names = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
  const face = `(?:${hour}|${names[hour]})${minute ? `[:.]${String(minute).padStart(2, "0")}` : "(?:[:.]00)?"}`;
  return new RegExp(`(?<![\\d:.])${face}(?![:.]?\\d)(?!\\s*[ap]\\.?m\\b)(?!\\s*(?:hours?|hrs?|h|minutes?|mins?|m)\\b)`, "i").test(asClock(words));
}

/** Clock times as people write them: "8pm", "8:30", "at 8", "by 5". Not "30 minutes" or "5 problems". */
const SAYS_TIME = /\b\d{1,2}(?::\d{2})?\s*[ap]\.?m\b|\b\d{1,2}:\d{2}\b|\b(?:at|by|until|till|from|to|before|after|around)\s+\d{1,2}\b(?![:.]?\d|\s*(?:hours?|hrs?|h|minutes?|mins?|m|%|percent|[a-z]+s)\b)/gi;
/** Only the card, after a tap, may say the day changed. */
const SAYS_DONE = /(?:^|[,;:]\s*|\band )(?:moved|added|dropped|removed|scheduled|shifted|pushed|rescheduled|updated|swapped)\b|\bi(?:'ve| have)?(?: just| already| also)? (?:moved|added|updated|changed|dropped|removed|scheduled|shifted|pushed|rescheduled|put|cleared|swapped)\b|\b(?:has|have) been (?:moved|added|updated|changed|dropped|removed|scheduled|shifted|rescheduled|cleared)\b|\b(?:it's|it is|that's|all) (?:done|set|updated|sorted)\b|\b(?:is|are) now\b|\byour (?:day|plan|schedule) (?:is|has been) (?:updated|changed|set)\b/i;

/** Adds what they just said to what was agreed. "30 minutes later" counts from where the card shows it. */
function combine({ plan, now, activeId, soFar }: PlannedDay, next: DayChange[]): DayChange[] {
  const shown = new Map(placeChanges(plan, soFar, now, activeId).plan.commitments.map((c) => [c.id, c.startTime]));
  const planned = new Map(plan.commitments.map((c) => [c.id, c.startTime]));
  const settled = next.map((c): DayChange => {
    if (c.type !== "move" || !c.shift || c.start !== undefined) return c;
    const at = shown.get(c.id);
    return at && at !== planned.get(c.id) ? { type: "move", id: c.id, start: parseTimeToMinutes(at) + c.shift } : c;
  });
  return mergeChanges(soFar, settled, plan.commitments.map((c) => c.id));
}

/** Drops sentences that give a time the user didn't, or say something is already changed. */
export function keepKnownTimes(reply: string, planned: PlannedDay, changes: DayChange[], theirWords: string): string {
  const { plan, now, activeId } = planned;
  const placed = placeChanges(plan, combine(planned, changes), now, activeId);
  const changing = new Set(placed.rows.map((r) => r.id));
  const known = [
    now,
    ...timesIn(theirWords, now),
    ...plan.commitments.filter((c) => !changing.has(c.id)).flatMap((c) => [parseTimeToMinutes(c.startTime), parseTimeToMinutes(c.endTime)]),
  ];
  return reply
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => {
      const plain = sentence.replace(/’/g, "'");
      if (SAYS_DONE.test(plain)) return false;
      return (plain.match(SAYS_TIME) ?? []).every((said) => timesIn(said, now).every((t) => known.some((k) => sameFace(k, t))));
    })
    .join(" ")
    .trim();
}

/** What is agreed after this message. Anything that can't be done becomes a question instead of staying in the way. */
export function agree(planned: PlannedDay, next: DayChange[]): { changes: DayChange[]; question: string | null } {
  const { plan, now, activeId } = planned;
  const all = combine(planned, next);
  const { left, question } = placeChanges(plan, all, now, activeId);
  return { changes: all.filter((c) => !left.includes(c)), question };
}

/** One question at a time, and the one the phone needs answered wins. */
export function withQuestion(reply: string, question: string | null): string {
  if (!question) return reply;
  return [...reply.split(/(?<=[.!?])\s+/).filter((s) => s && !s.endsWith("?")), question].join(" ");
}

/** For someone in danger when the mentor can't be reached. */
export const OFFLINE_CARE =
  "i'm really glad you said that. i can't answer properly right now, and you shouldn't be alone with this. please call someone you trust or your local emergency number now.";

/** When the mentor can't be reached: simple changes still work, and nobody in danger is handed a schedule. */
export function answerOffline(text: string, planned: PlannedDay): { changes: DayChange[]; reply: string } {
  const { plan, now, activeId, soFar } = planned;
  if (soundsLikeDanger(text)) {
    return { changes: soFar, reply: OFFLINE_CARE };
  }
  const shown = placeChanges(plan, soFar, now, activeId);
  const { changes: next, ask } = readLine(text, shown.plan, now);
  if (next.length === 0) return { changes: soFar, reply: ask || "i can't think that through offline, but i can still add, move or skip something." };
  const { changes, question } = agree(planned, next);
  const did = JSON.stringify(placeChanges(plan, changes, now, activeId).rows) !== JSON.stringify(shown.rows);
  return { changes, reply: withQuestion(did ? "here's what i can do." : "", question ?? (ask || null)) || "okay." };
}
