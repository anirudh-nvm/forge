/** Opening Forge, and what happens once when a day ends. */
import { sessionAfter } from "../day/ApplyChanges";
import { unkeptPromises } from "../day/CarryOver";
import { addDays, forgeDate, setStartedEarly } from "../day/ForgeDay";
import { letterDue, writeWeeklyLetter } from "../experience/WeeklyLetter";
import * as ExperimentEngine from "../memory/ExperimentEngine";
import type { LifeSeason, MentorPersonality } from "../onboarding/OnboardingTypes";
import { StorageEngine } from "../storage/StorageEngine";
import type { Session, TodayPlan, TrustScore } from "../types/todayPlan";

export type DayArchive = {
  date: string;
  plan: TodayPlan;
  trustScoreAtEnd: number;
};

/** Who someone is, and where their day stands. */
export type Opening = {
  onboarded: boolean;
  /** The first time they open Forge that day. */
  startsDay: boolean;
  userName: string;
  lifeSeason: LifeSeason;
  priorities: string[];
  personality: MentorPersonality;
  /** Who they are becoming, in their words ("interview ready"); null until they say. */
  lifeDirection: string | null;
  /** Used by Forge, never shown. */
  trustScore: TrustScore;
  todayPlan: TodayPlan | null;
  currentSession: Session | null;
};

const SOMEONE_NEW: Opening = {
  onboarded: false,
  startsDay: true,
  userName: "friend",
  lifeSeason: "other",
  priorities: [],
  personality: "supportive",
  lifeDirection: null,
  trustScore: { current: 50, history: [] },
  todayPlan: null,
  currentSession: null,
};

/** What a day leaves behind when it ends. */
type Ending = Pick<Opening, "userName" | "priorities" | "lifeDirection" | "trustScore" | "todayPlan">;

/** Only forward: a day started early is ahead of the clock until 4 AM, and must not roll back. */
export async function dayIsOver(now: Date = new Date()): Promise<boolean> {
  const last = await StorageEngine.getLastActiveDate();
  // Started early before the app was closed: the clock hasn't caught up yet.
  if (last === addDays(forgeDate(now), 1)) setStartedEarly(last);
  return last !== null && last < forgeDate(now);
}

async function writeLetter({ userName, lifeDirection, priorities }: Ending, today: string): Promise<void> {
  const letters = await StorageEngine.loadWeeklyLetters();
  if (!letterDue(letters[letters.length - 1]?.weekEnding ?? null, today)) return;
  await ExperimentEngine.loadExperiments();
  const letter = writeWeeklyLetter({
    days: await StorageEngine.loadDayArchives(),
    experiments: ExperimentEngine.getAll(),
    today,
    userName,
    direction: lifeDirection,
    priorities,
  });
  if (letter) await StorageEngine.saveWeeklyLetter(letter);
}

/**
 * Closes the day they last used Forge on and begins `today`: the plan is
 * archived, what is still owed is kept to offer back, and the weekly letter
 * is written when it's due. The date moves on last, so a day interrupted
 * halfway is simply closed again.
 */
export async function endDay(at: Ending, today: string): Promise<void> {
  const date = await StorageEngine.getLastActiveDate();
  if (date && at.todayPlan) {
    await StorageEngine.saveDayArchive({ date, plan: at.todayPlan, trustScoreAtEnd: at.trustScore.current });
    const owed = unkeptPromises(at.todayPlan, date);
    if (owed.length > 0) await StorageEngine.saveCarryOver(owed);
  }
  // A missing letter is fine; a broken morning is not.
  await writeLetter(at, today).catch(() => {});
  await StorageEngine.saveTodayPlan(null);
  await StorageEngine.saveCurrentSession(null);
  await StorageEngine.setLastActiveDate(today);
}

/** Everything the app starts from, with the day turned over if a new one has begun. */
export async function openForge(now: Date = new Date()): Promise<Opening> {
  try {
    const [onboarded, userName, lifeSeason, priorities, personality, lifeDirection, trustScore, todayPlan, session, over] = await Promise.all([
      StorageEngine.isOnboardingComplete(),
      StorageEngine.loadUserName(),
      StorageEngine.loadLifeSeason(),
      StorageEngine.loadPriorities(),
      StorageEngine.loadPersonality(),
      StorageEngine.loadLifeDirection(),
      StorageEngine.loadTrustScore(),
      StorageEngine.loadTodayPlan(),
      StorageEngine.loadCurrentSession(),
      dayIsOver(now),
    ]);
    const at: Opening = {
      onboarded,
      startsDay: over || !onboarded,
      userName: userName ?? SOMEONE_NEW.userName,
      lifeSeason: lifeSeason ?? SOMEONE_NEW.lifeSeason,
      priorities,
      personality: personality ?? SOMEONE_NEW.personality,
      lifeDirection,
      trustScore: trustScore ?? SOMEONE_NEW.trustScore,
      todayPlan,
      // Still open only while its promise is unanswered.
      currentSession: todayPlan && session && !session.outcome ? sessionAfter(session, todayPlan) : null,
    };
    if (!over) return at;
    await endDay(at, forgeDate(now)).catch(() => {});
    return { ...at, todayPlan: null, currentSession: null };
  } catch {
    // The phone can't read what's saved. Nobody who has been here before is welcomed as someone new.
    return { ...SOMEONE_NEW, onboarded: true };
  }
}

export function firstScreen({ onboarded, todayPlan }: Opening): "OnboardingWelcome" | "Today" | "Conversation" {
  if (!onboarded) return "OnboardingWelcome";
  return todayPlan ? "Today" : "Conversation";
}
