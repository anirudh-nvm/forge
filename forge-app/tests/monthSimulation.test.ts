/**
 * Thirty days of Forge, end to end, without a device: plan each morning,
 * answer each promise like a real person would, then the new-day steps
 * (archive, carry-over, weekly letter), timing experiments and noticing.
 * Storage is real StorageEngine code on an in-memory AsyncStorage.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { generatePlan } from "../src/brain/Brain";
import { StorageEngine } from "../src/storage/StorageEngine";
import { archiveYesterday, checkLifecycleState, startNewDay } from "../src/engine/LifecycleEngine";
import { unkeptPromises, carryOverText, carryOverQuestion, stillCarried } from "../src/day/CarryOver";
import { letterDue, writeWeeklyLetter } from "../src/experience/WeeklyLetter";
import * as ExperimentEngine from "../src/memory/ExperimentEngine";
import { loadLearningPrompt, acceptProposal, resolveExperiment, loadPreferredWindows } from "../src/learning/LearningFlow";
import { chooseObservation, remember } from "../src/observation/Noticing";
import { reflectionReady } from "../src/day/DayEnd";
import { getCurrentDayState } from "../src/day/DayStateEngine";
import { protectedNames } from "../src/day/Protecting";
import { displayTitle, type Commitment } from "../src/types/commitment";
import type { TodayPlan } from "../src/types/todayPlan";
import { parseTimeToMinutes } from "../src/utils/timeUtils";
import { addDays, forgeDate, setStartedEarly, wakeTimeOn } from "../src/day/ForgeDay";

// The user's time zone, so dates fall on the same days as on their phone.
process.env.TZ = "Asia/Kolkata";

const store = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: string) => void store.set(k, v),
    removeItem: async (k: string) => void store.delete(k),
    multiRemove: async (ks: string[]) => ks.forEach((k) => store.delete(k)),
    getAllKeys: async () => [...store.keys()],
  },
}));

const START = new Date(2026, 10, 2); // Monday 2 November 2026
const DAYS = 30;
const PRIORITIES = ["studies", "health"];
const DIRECTION = "interview ready";

function dateOf(day: number, h: number, m = 0): Date {
  return new Date(START.getFullYear(), START.getMonth(), START.getDate() + day, h, m);
}

/** What the user says each morning. */
function conversationFor(day: number): string {
  const weekend = [0, 6].includes(dateOf(day, 12).getDay());
  return weekend
    ? "gym at 8am for an hour, 2 hours of dsa, read for 30 min before bed"
    : "college 9 to 5, gym at 6:30am for an hour, 2 hours of dsa, read for 30 min before bed";
}

/** How a real person keeps (or doesn't keep) each promise. Deterministic. */
function answer(c: Commitment, day: number): Partial<Commitment> {
  if (day === 12) return {}; // the day got away: nothing answered
  const t = c.title.toLowerCase();
  if (c.locked) return { completed: true, outcome: "completed" };
  if (t.startsWith("gym")) return day % 5 === 4 ? { completed: true, outcome: "notCompleted", missReason: "too_tired" } : { completed: true, outcome: "completed" };
  if (t.startsWith("dsa")) {
    const evening = parseTimeToMinutes(c.startTime) >= 17 * 60;
    if (!evening || day % 4 === 0) return { completed: true, outcome: "completed" };
    return { completed: true, outcome: "notCompleted", missReason: "ran_out_of_time" };
  }
  if (t.startsWith("read")) {
    if (day === 20) return { completed: true, outcome: "notCompleted", missReason: "not_important" };
    return day % 3 === 0 ? { completed: true, outcome: "notCompleted", missReason: "forgot" } : { completed: true, outcome: "mostlyCompleted" };
  }
  return { completed: true, outcome: "completed" };
}

type DayLog = {
  date: string;
  lateNight: boolean;
  carryOver: string | null;
  learning: string | null;
  plan: TodayPlan;
  noticed: string | null;
  letter: string | null;
};

const log: DayLog[] = [];
/** Days planned at 2:30 AM "for after I sleep"; days with a 1:15 AM "still going" check. */
const LATE_NIGHTS = [9, 16, 23];
const STILL_GOING = [5, 12];
/** Days with a late movie and "sleep at 1am": the plan runs past midnight, and 12:30 AM is still that day. */
const LATE_PLAN = [3, 18];
const lateRuns: { date: string; pastMidnight: boolean; sameDayAt1230: boolean; activeAt1230: string | null }[] = [];
const WAKE = 8 * 60;
const stillYesterday: boolean[] = [];
const sameDayAtNoon: boolean[] = [];
const userFacing: string[] = [];

beforeAll(async () => {
  // The planner logs every step; keep the test output readable.
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ["Date"] });
  let yesterday: { plan: TodayPlan; date: string } | null = null;
  let observationAnswers = 0;

  for (let day = 0; day < DAYS; day++) {
    const lateNight = LATE_NIGHTS.includes(day);
    let letter: string | null = null;

    // Up late the night before ("I'm still going"): still yesterday's day.
    if (STILL_GOING.includes(day)) {
      vi.setSystemTime(dateOf(day, 1, 15));
      stillYesterday.push((await checkLifecycleState(new Date())).isSameDay);
    }

    let lifecycle;
    if (lateNight) {
      // 2:30 AM, "planning for after you sleep?": yes. Still yesterday by the
      // clock, so the next day is started early (ForgeContext.startNextDayEarly).
      vi.setSystemTime(dateOf(day, 2, 30));
      lifecycle = await checkLifecycleState(new Date());
      stillYesterday.push(lifecycle.isSameDay);
      setStartedEarly(addDays(forgeDate(), 1));
    } else {
      vi.setSystemTime(dateOf(day, 6));
      lifecycle = await checkLifecycleState(new Date());
    }
    const today = forgeDate();
    const startedNewDay = lateNight || !lifecycle.isSameDay;

    // New day: the same steps as ForgeContext.rollOverDay.
    if (yesterday && startedNewDay) {
      await archiveYesterday(yesterday.plan, [], 50);
      const owed = unkeptPromises(yesterday.plan, lifecycle.lastActiveDate ?? yesterday.date);
      if (owed.length > 0) await StorageEngine.saveCarryOver(owed);
      await startNewDay();
      const letters = await StorageEngine.loadWeeklyLetters();
      if (letterDue(letters[letters.length - 1]?.weekEnding ?? null, today)) {
        await ExperimentEngine.loadExperiments();
        const archives = await StorageEngine.loadDayArchives();
        const written = writeWeeklyLetter({
          days: archives.map((a) => ({ date: a.date, plan: a.plan })),
          experiments: ExperimentEngine.getAll(),
          today,
          userName: "Anirudh",
          direction: DIRECTION,
          priorities: PRIORITIES,
        });
        if (written) {
          await StorageEngine.saveWeeklyLetter(written);
          letter = written.text;
        }
      }
    }

    // Morning conversation: carry-over first (always accepted), then one learning prompt.
    const owed = await StorageEngine.loadCarryOver();
    await StorageEngine.clearCarryOver();
    const carryOver = owed.length > 0 ? carryOverQuestion(owed) : null;
    // As ConversationScreen does: anything mentioned again today isn't added twice.
    const stillOwed = stillCarried(owed, conversationFor(day));
    const carryText = stillOwed.length > 0 ? carryOverText(stillOwed) : "";

    const prompt = await loadLearningPrompt(today);
    if (prompt?.kind === "proposal") acceptProposal(prompt.insight);
    if (prompt?.kind === "result") resolveExperiment(prompt.experiment, prompt.result, prompt.result.outcome === "successful");

    const out = await generatePlan({
      conversation: [carryText, conversationFor(day), LATE_PLAN.includes(day) ? "movie at 11:30pm for 90 minutes, sleep at 1am" : ""].filter(Boolean).join("\n"),
      priorities: PRIORITIES,
      // After sleep: plan from wake-up time, not from 2:30 AM.
      currentTime: lateNight ? wakeTimeOn(new Date(), WAKE) : new Date(),
      afterSleep: lateNight,
      preferredWindows: await loadPreferredWindows(),
    });
    await StorageEngine.setLastActiveDate(forgeDate());
    const plan: TodayPlan = {
      ...out.todayPlan,
      status: "active",
      commitments: out.todayPlan.commitments.map((c) => ({ ...c, ...answer(c, day) })),
    };

    // Reopened mid-day: still the same day, including after an early start.
    vi.setSystemTime(dateOf(day, 13));
    sameDayAtNoon.push((await checkLifecycleState(new Date())).isSameDay);

    // Evening reflection.
    vi.setSystemTime(dateOf(day, 22));
    let noticed: string | null = null;
    if (reflectionReady(plan.commitments, 22 * 60)) {
      const archives = await StorageEngine.loadDayArchives();
      const memory = await StorageEngine.loadObservationMemory();
      const o = chooseObservation(archives.map((a) => ({ date: a.date, plan: a.plan })), memory, today, DIRECTION, PRIORITIES);
      if (o) {
        noticed = `${o.text} ${o.nextStep} [${o.confidence}]`;
        // First one: "that's right". After that: "not now".
        const ans = observationAnswers++ === 0 ? "confirmed" : "dismissed";
        await StorageEngine.saveObservationMemory(remember(memory, o.id, ans, new Date().toISOString()));
      }
    }

    if (LATE_PLAN.includes(day)) {
      // 12:30 AM that night: still this day, and the after-midnight block is on now.
      vi.setSystemTime(dateOf(day + 1, 0, 30));
      const state = getCurrentDayState(plan, new Date());
      lateRuns.push({
        date: today,
        pastMidnight: plan.commitments.some((c) => parseTimeToMinutes(c.endTime) > 24 * 60),
        sameDayAt1230: (await checkLifecycleState(new Date())).isSameDay,
        activeAt1230: state.currentCommitment?.title ?? null,
      });
    }

    log.push({ date: today, lateNight, carryOver, learning: prompt?.question ?? null, plan, noticed, letter });
    userFacing.push(...[carryOver, prompt?.question, noticed, letter].filter((x): x is string => !!x));
    yesterday = { plan, date: today };
  }
  vi.useRealTimers();
}, 120_000);

afterAll(async () => {
  if (!process.env.SHOW_MONTH) return;
  const out: string[] = [];
  for (const d of log) {
    const items = d.plan.commitments.map((c) => `${displayTitle(c)} ${c.startTime}-${c.endTime} ${c.outcome ?? "-"}`).join(" | ");
    out.push(`\n${d.date}  protecting: ${protectedNames(d.plan.commitments).join(", ")}\n  ${items}` +
      (d.plan.unscheduled.length ? `\n  couldn't fit: ${d.plan.unscheduled.map((u) => `${u.title} (${u.reason})`).join("; ")}` : "") +
      (d.carryOver ? `\n  carry-over: ${d.carryOver}` : "") +
      (d.learning ? `\n  learning: ${d.learning}` : "") +
      (d.noticed ? `\n  noticed: ${d.noticed}` : "") +
      (d.letter ? `\n  LETTER:\n${d.letter}` : ""));
  }
  const { writeFileSync } = await import("node:fs");
  writeFileSync(process.env.SHOW_MONTH, out.join("\n"));
});

describe("a month of Forge", () => {
  it("plans every day without overlaps, nothing twice, and drops nothing silently", () => {
    for (const d of log) {
      const cs = [...d.plan.commitments].sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
      for (let i = 1; i < cs.length; i++) {
        expect(parseTimeToMinutes(cs[i].startTime), `${d.date}: ${cs[i - 1].title} overlaps ${cs[i].title}`).toBeGreaterThanOrEqual(parseTimeToMinutes(cs[i - 1].endTime));
      }
      const asked = ["gym", "dsa", "read"];
      for (const a of asked) {
        const blocks = d.plan.commitments.filter((c) => c.title.toLowerCase().startsWith(a) && !/\(session/.test(c.title));
        expect(blocks.length, `${d.date}: ${a} planned twice`).toBeLessThanOrEqual(1);
        const present = d.plan.commitments.some((c) => c.title.toLowerCase().startsWith(a)) || d.plan.unscheduled.some((u) => u.title.toLowerCase().startsWith(a));
        expect(present, `${d.date}: ${a} missing`).toBe(true);
      }
    }
  });

  it("offers yesterday's unkept promises, and never the ones let go or fixed", () => {
    for (let i = 1; i < log.length; i++) {
      const owedYesterday = unkeptPromises(log[i - 1].plan, log[i - 1].date);
      expect(!!log[i].carryOver, log[i].date).toBe(owedYesterday.length > 0);
      expect(log[i].carryOver ?? "").not.toMatch(/college/i);
    }
    // Day 20 reading was "not important anymore": not offered on day 21.
    expect(log[21].carryOver ?? "").not.toMatch(/read/i);
  });

  it("keeps a promise in the plan when its preferred time has no room", () => {
    // After an accepted experiment, weekday DSA can't be in the afternoon (college 9 to 5),
    // so it must still be planned somewhere rather than disappear.
    for (const d of log) {
      expect(d.plan.unscheduled.map((u) => u.title), d.date).not.toContain("DSA Practice");
    }
  });

  it("never offers in a letter an experiment that already ran", () => {
    const adopted = log.findIndex((d) => d.learning && !/want to try/.test(d.learning));
    for (const d of log.slice(adopted + 1)) {
      expect(d.letter ?? "", d.date).not.toMatch(/offer a small experiment/);
    }
  });

  it("proposes an experiment from evidence, runs it a week, then reports back", () => {
    const proposals = log.filter((d) => d.learning && /want to try/.test(d.learning));
    const results = log.filter((d) => d.learning && !/want to try/.test(d.learning));
    expect(proposals.length).toBeGreaterThan(0);
    expect(results.length).toBeGreaterThan(0);
    expect(log.indexOf(results[0])).toBeGreaterThan(log.indexOf(proposals[0]) + 6);
  });

  it("writes one letter a week, once there's enough to say", () => {
    const letters = log.filter((d) => d.letter);
    expect(letters.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < letters.length; i++) {
      expect(log.indexOf(letters[i]) - log.indexOf(letters[i - 1])).toBeGreaterThanOrEqual(7);
    }
  });

  it("stays quiet until the evidence is strong, and respects \"not now\"", () => {
    const noticed = log.filter((d) => d.noticed);
    // "Repeated pattern over weeks": nothing in the first two weeks.
    expect(log.slice(0, 14).some((d) => d.noticed)).toBe(false);
    expect(noticed.length).toBeGreaterThan(0);
    const said = noticed.map((d) => d.noticed!.replace(/ \[.*\]$/, ""));
    expect(new Set(said).size).toBe(said.length);
  });

  it("keeps a late night on the day it belongs to", () => {
    // 1:15 AM and 2:30 AM are still the previous day...
    expect(stillYesterday).toEqual(Array(LATE_NIGHTS.length + STILL_GOING.length).fill(true));
    // ...every day has its own date, with none skipped or repeated...
    const dates = log.map((d) => d.date);
    expect(new Set(dates).size).toBe(DAYS);
    expect(dates[DAYS - 1]).toBe(addDays(dates[0], DAYS - 1));
    // ...and reopening at noon, even after an early start, is the same day.
    expect(sameDayAtNoon.every(Boolean)).toBe(true);
  });

  it("uses the night when the user says they'll be up past midnight", () => {
    expect(lateRuns.length).toBe(LATE_PLAN.length);
    for (const r of lateRuns) {
      expect(r.pastMidnight, r.date).toBe(true);
      expect(r.sameDayAt1230, r.date).toBe(true);
      expect(r.activeAt1230, r.date).not.toBeNull();
    }
  });

  it("plans a late-night day from wake-up time, after closing the day before", async () => {
    const archives = await StorageEngine.loadDayArchives();
    for (const d of log.filter((x) => x.lateNight)) {
      expect(d.plan.commitments.length, d.date).toBeGreaterThan(0);
      for (const c of d.plan.commitments) {
        expect(parseTimeToMinutes(c.startTime), `${d.date}: ${c.title} at ${c.startTime}`).toBeGreaterThanOrEqual(WAKE);
      }
      expect(archives.some((a) => a.date === addDays(d.date, -1)), d.date).toBe(true);
      for (const u of d.plan.unscheduled) expect(u.reason, d.date).not.toMatch(/already passed/);
    }
  });

  it("never shows a trust score, streaks, or guilt", () => {
    for (const text of userFacing) {
      expect(text).not.toMatch(/trust score|trust:|\bstreak|\bscore\b|lazy|should have|failed|disappoint/i);
    }
  });
});
