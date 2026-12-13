/**
 * The weekly letter. "Not statistics. Not charts. A letter."
 *
 * Written from what actually happened (archived days, miss reasons,
 * experiments, the user's direction), deterministically. It says one thing
 * it noticed with the evidence behind it and at most one suggestion, and it
 * never mentions the trust score, streaks or guilt.
 */
import type { Commitment, MissReason } from "../types/commitment";
import { isKept } from "../types/commitment";
import type { Experiment } from "../memory/ExperimentTypes";
import { attemptsFrom, baseTitle, findTimingInsight, type PastDay } from "../learning/TimingLearning";
import { areasFor, servesDirection } from "../identity/IdentityLink";
import { titlesNotToPropose } from "../learning/LearningFlow";

export type WeeklyLetter = {
  /** Last day the letter covers (YYYY-MM-DD). */
  weekEnding: string;
  text: string;
  createdAt: string;
  readAt?: string;
};

export type LetterInput = {
  /** Archived days, any order; the letter looks at the 7 days up to `today` (exclusive). */
  days: PastDay[];
  experiments: Experiment[];
  today: string;
  userName?: string;
  direction?: string | null;
  priorities?: string[];
};

/** A week needs this many planned days before there's anything honest to say. */
export const MIN_DAYS_FOR_LETTER = 3;
export const LETTER_INTERVAL_DAYS = 7;

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

const REASON_TEXT: Record<MissReason, string> = {
  ran_out_of_time: "you ran out of time",
  unexpected: "something came up",
  too_tired: "you were too tired",
  poor_planning: "the plan didn't fit",
  forgot: "it slipped your mind",
  not_important: "it stopped mattering",
};

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function weekday(date: string): string {
  return WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
}

function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Flexible promises the user made (fixed events like college aren't promises to keep). */
function promises(day: PastDay): Commitment[] {
  return day.plan.commitments.filter((c) => !c.locked);
}

function kept(c: Commitment): boolean {
  return c.completed && isKept(c);
}

/** The days the letter covers: the 7 before `today`. */
export function weekOf(days: PastDay[], today: string): PastDay[] {
  const from = shiftDate(today, -LETTER_INTERVAL_DAYS);
  return days
    .filter((d) => d.date >= from && d.date < today && promises(d).length > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

type Notice = { text: string; suggestion?: string; weight: number };

/** "dsa slipped 3 times, each time because you ran out of time." */
function reasonNotice(week: PastDay[]): Notice | null {
  const byTitle = new Map<string, MissReason[]>();
  for (const d of week) {
    for (const c of promises(d)) {
      if (!c.missReason || c.missReason === "not_important") continue;
      const t = baseTitle(c.label ?? c.title).toLowerCase();
      byTitle.set(t, [...(byTitle.get(t) ?? []), c.missReason]);
    }
  }
  let best: Notice | null = null;
  for (const [title, reasons] of byTitle) {
    const tally = new Map<MissReason, number>();
    reasons.forEach((r) => tally.set(r, (tally.get(r) ?? 0) + 1));
    const [reason, n] = [...tally.entries()].sort((a, b) => b[1] - a[1])[0];
    if (n < 2) continue;
    const every = n === reasons.length ? "each time because" : `${n} of those times because`;
    const suggestion =
      reason === "ran_out_of_time" || reason === "poor_planning"
        ? `if it helps, tell me "${title} in 2 sessions" when we plan. smaller pieces are easier to start.`
        : reason === "too_tired"
          ? `if you want, we can try ${title} at a different time of day.`
          : undefined;
    const notice: Notice = {
      text: `${title} slipped ${count(reasons.length, "time")}, ${every} ${REASON_TEXT[reason]}. that points at the day, not at you.`,
      suggestion,
      weight: n * 2,
    };
    if (!best || notice.weight > best.weight) best = notice;
  }
  return best;
}

/** "thursdays were hard: 1 of 5 kept, against 9 of 11 on other days." Needs a few weeks of history. */
function weekdayNotice(history: PastDay[]): Notice | null {
  const stats = new Map<string, { kept: number; total: number; days: number }>();
  let allKept = 0;
  let allTotal = 0;
  for (const d of history) {
    const ps = promises(d);
    const s = stats.get(weekday(d.date)) ?? { kept: 0, total: 0, days: 0 };
    s.days += 1;
    for (const c of ps) {
      s.total += 1;
      allTotal += 1;
      if (kept(c)) {
        s.kept += 1;
        allKept += 1;
      }
    }
    stats.set(weekday(d.date), s);
  }
  let best: Notice | null = null;
  for (const [day, s] of stats) {
    const otherKept = allKept - s.kept;
    const otherTotal = allTotal - s.total;
    if (s.days < 2 || s.total < 3 || otherTotal < 5) continue;
    const rate = s.kept / s.total;
    const otherRate = otherKept / otherTotal;
    if (otherRate - rate < 0.35) continue;
    const notice: Notice = {
      text: `${day}s were harder: ${s.kept} of ${s.total} kept, against ${otherKept} of ${otherTotal} on other days.`,
      suggestion: `maybe plan ${day}s lighter, and protect just the one thing that matters most.`,
      weight: (otherRate - rate) * s.days * 3,
    };
    if (!best || notice.weight > best.weight) best = notice;
  }
  return best;
}

/** "you kept gym every time it was planned (4 of 4)." */
function steadyNotice(week: PastDay[]): Notice | null {
  const byTitle = new Map<string, { kept: number; total: number }>();
  for (const d of week) {
    for (const c of promises(d)) {
      const t = baseTitle(c.label ?? c.title).toLowerCase();
      const s = byTitle.get(t) ?? { kept: 0, total: 0 };
      s.total += 1;
      if (kept(c)) s.kept += 1;
      byTitle.set(t, s);
    }
  }
  const steady = [...byTitle.entries()]
    .filter(([, s]) => s.total >= 3 && s.kept === s.total)
    .sort((a, b) => b[1].total - a[1].total)[0];
  if (!steady) return null;
  const [title, s] = steady;
  return { text: `you kept ${title} every time it was planned (${s.kept} of ${s.total}).`, weight: s.total };
}

function experimentLine(experiments: Experiment[], week: PastDay[], today: string): string | null {
  const running = experiments.find((e) => e.status === "active" && e.endDate >= shiftDate(today, -1));
  if (!running) return null;
  const attempts = attemptsFrom(week).filter(
    (a) => a.title.toLowerCase() === running.commitmentTitle.toLowerCase() && a.date >= running.startDate
  );
  const name = running.title.toLowerCase();
  if (attempts.length === 0) return `the ${name} experiment is still running. no days to judge yet.`;
  const k = attempts.filter((a) => a.kept).length;
  return `the ${name} experiment is still running: ${k} of ${attempts.length} so far.`;
}

/**
 * The letter for the week before `today`, or null when there isn't enough
 * evidence to say anything honest.
 */
export function writeWeeklyLetter(input: LetterInput): WeeklyLetter | null {
  const { days, experiments, today, userName, direction, priorities = [] } = input;
  const week = weekOf(days, today);
  if (week.length < MIN_DAYS_FOR_LETTER) return null;

  const all = week.flatMap(promises);
  const keptCount = all.filter(kept).length;

  const lines: string[] = [];
  lines.push(userName ? `${userName.toLowerCase()},` : "hi,");
  lines.push(
    `this week you made ${count(all.length, "promise")} to yourself across ${count(week.length, "day")}, and kept ${keptCount}.`
  );

  if (direction) {
    const areas = areasFor(direction, priorities);
    const linked = all.filter((c) => servesDirection(c, areas));
    if (linked.length > 0) {
      lines.push(
        linked.length === all.length
          ? `all of them were toward becoming ${direction}.`
          : `of the ${linked.length} toward becoming ${direction}, you kept ${linked.filter(kept).length}.`
      );
    }
  }

  // One thing noticed: the strongest evidence wins.
  const history = days.filter((d) => d.date >= shiftDate(today, -28) && d.date < today);
  // Only promise an experiment Forge would really offer.
  const timing = findTimingInsight(attemptsFrom(history), titlesNotToPropose(experiments, today));
  const timingNotice: Notice | null = timing
    ? {
        text: `${timing.title.toLowerCase()} went better in the ${timing.to} (${timing.toKept} of ${timing.toTotal}) than in the ${timing.from} (${timing.fromKept} of ${timing.fromTotal}).`,
        suggestion: "i'll offer a small experiment for it next time we plan.",
        weight: 3,
      }
    : null;
  const notice = [reasonNotice(week), weekdayNotice(history), timingNotice, steadyNotice(week)]
    .filter((n): n is Notice => !!n)
    .sort((a, b) => b.weight - a.weight)[0];

  if (notice) {
    lines.push(`one thing i noticed: ${notice.text}`);
    if (notice.suggestion) lines.push(notice.suggestion);
  }

  const exp = experimentLine(experiments, week, today);
  if (exp) lines.push(exp);

  lines.push(keptCount === 0 ? "a quiet week is still a week. we start again tomorrow." : "see you tomorrow.");

  return { weekEnding: shiftDate(today, -1), text: lines.join("\n\n"), createdAt: new Date().toISOString() };
}

/** Whether it's time for a new letter. */
export function letterDue(lastWeekEnding: string | null, today: string): boolean {
  if (!lastWeekEnding) return true;
  return lastWeekEnding <= shiftDate(today, -1 - LETTER_INTERVAL_DAYS);
}
