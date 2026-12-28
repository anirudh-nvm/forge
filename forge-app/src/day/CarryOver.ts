import type { TodayPlan } from "../types/todayPlan";
import type { Commitment } from "../types/commitment";
import { parseTimeToMinutes as timeToMinutes } from "../utils/timeUtils";
import { extractEntities } from "../brain/pipeline/EntityExtractor";
import { shortDate } from "../mentor/ToldMemory";
import { daysBetween, weekday } from "./ForgeDay";
import { promisesOn } from "./Promises";

/**
 * A promise from an earlier day that wasn't kept and wasn't let go.
 * Forge offers it back at the next planning conversation; it is never
 * added to a plan without the user saying so.
 */
export type CarriedPromise = {
  /** Canonical title, e.g. "DSA Practice". */
  title: string;
  /** The user's own words, when the plan kept them. */
  label?: string;
  /** Planned minutes that were left undone. */
  minutes: number;
  /** The day it was planned for (YYYY-MM-DD). */
  fromDate: string;
};

const SESSION_SUFFIX = / \(session \d+\/\d+\)$/;

function plannedMinutes(c: Commitment): number {
  const start = timeToMinutes(c.startTime);
  const end = timeToMinutes(c.endTime);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 60;
  const span = end >= start ? end - start : end + 24 * 60 - start;
  return span > 0 ? span : 60;
}

/**
 * Whether a promise is still owed. One they let go ("skipped") was a choice,
 * so it doesn't carry. Kept and mostly kept ones are done.
 */
function isOwed(c: Commitment): boolean {
  if (c.missReason === "not_important") return false;
  if (!c.completed) return true; // never answered: it silently slipped
  return c.outcome === "notCompleted";
}

/** Unkept promises from a finished day, with split sessions merged back together. */
export function unkeptPromises(plan: TodayPlan | null, fromDate: string): CarriedPromise[] {
  if (!plan) return [];
  const byTitle = new Map<string, CarriedPromise>();
  // College or a meeting was tied to its day; only promises carry.
  for (const c of promisesOn(plan)) {
    if (!isOwed(c)) continue;
    const title = c.title.replace(SESSION_SUFFIX, "");
    const label = c.label?.replace(SESSION_SUFFIX, "");
    const existing = byTitle.get(title);
    if (existing) {
      existing.minutes += plannedMinutes(c);
    } else {
      byTitle.set(title, { title, label, minutes: plannedMinutes(c), fromDate });
    }
  }
  return [...byTitle.values()];
}

/** "2h", "45 min", "1h 30m" */
export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** "yesterday", "friday", or "dec 14" for something longer ago. */
function dayName(date: string, today: string): string {
  const ago = daysBetween(date, today);
  if (ago <= 1) return "yesterday";
  return ago < 7 ? weekday(date) : shortDate(date);
}

/** What Forge says when offering an earlier day's promises back. */
export function carryOverQuestion(items: CarriedPromise[], today: string): string {
  const names = items.map((i) => `${(i.label ?? i.title).toLowerCase()} (${formatMinutes(i.minutes)})`);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const from = dayName(items[0].fromDate, today);
  return items.length === 1
    ? `${from}'s ${list} didn't happen. want to carry it into today?`
    : `a few things from ${from} didn't happen: ${list}. want to carry them into today?`;
}

/**
 * Planning text for carried promises, in the same words the planner reads
 * from the user ("dsa practice for 120 minutes").
 */
export function carryOverText(items: CarriedPromise[]): string {
  return items
    .map((i) => `${(i.label ?? i.title).toLowerCase()} for ${i.minutes} minutes`)
    .join(". ");
}

/**
 * The carried promises still worth adding once the user has described today.
 * Anything they mention again ("read for 30 min before bed") is already in
 * today's plan; adding the carried copy too would plan it twice.
 */
export function stillCarried(items: CarriedPromise[], message: string): CarriedPromise[] {
  const lower = message.toLowerCase();
  const mentioned = new Set(extractEntities(message).map((e) => e.normalized.toLowerCase()));
  return items.filter((i) => !mentioned.has(i.title.toLowerCase()) && !(i.label && lower.includes(i.label.toLowerCase())));
}

