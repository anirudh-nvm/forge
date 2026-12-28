import AsyncStorage from "@react-native-async-storage/async-storage";
import { isToldMemory, type ToldMemory } from "../mentor/ToldMemory";
import type { TodayPlan, TrustScore, Session } from "../types/todayPlan";
import type { DayArchive } from "../engine/LifecycleEngine";
import type { CarriedPromise } from "../day/CarryOver";
import type { DayFeeling } from "../day/HowItFelt";
import type { WeeklyLetter } from "../experience/WeeklyLetter";
import type { Experiment } from "../memory/ExperimentTypes";
import type { LifeSeason, MentorPersonality } from "../onboarding/OnboardingTypes";
import type { ObservationMemory } from "../observation/Noticing";
import type { DailyReflection } from "../reflection/DailyReflection";

const MAX_ARCHIVED_DAYS = 90;
const MAX_LETTERS = 52;

const KEYS = {
  TODAY_PLAN: "forge:today_plan",
  TRUST_SCORE: "forge:trust_score",
  CURRENT_SESSION: "forge:current_session",
  USER_NAME: "forge:user_name",
  PRIORITIES: "forge:priorities",
  LAST_ACTIVE_DATE: "forge:last_active_date",
  DAY_ARCHIVES: "forge:day_archives",
  CARRY_OVER: "forge:carry_over",
  DIRECTION_SKIPPED_AT: "forge:direction_skipped_at",
  WEEKLY_LETTERS: "forge:weekly_letters",
  EXPERIMENTS: "forge:experiments",
  IDENTITY: "forge:identity",
  USER_PROFILE: "forge:user_profile",
  PERSONALITY: "forge:personality",
  ONBOARDING_COMPLETE: "forge:onboarding_complete",
  OBSERVATION_MEMORY: "forge:observation_memory",
  TOLD_MEMORIES: "forge:told_memories",
  WAKE_MINUTES: "forge:wake_minutes",
  FEELINGS: "forge:feelings",
  HIGHER_SELF_SPOKE: "forge:higher_self_spoke",
  INVITE_CODE: "forge:invite_code",
} as const;

const reflectionKey = (date: string) => `forge:daily_reflection:${date}`;

/** Everything Forge ever saved on this phone starts like this. */
const FORGES = /^forge[:_]/;

/** A damaged entry loads as nothing, so one bad value never costs the others. */
async function read<T>(key: string, otherwise: T): Promise<T> {
  const saved = await AsyncStorage.getItem(key);
  if (!saved) return otherwise;
  try {
    return (JSON.parse(saved) as T) ?? otherwise;
  } catch {
    return otherwise;
  }
}

/** Null clears it. */
async function write(key: string, value: unknown): Promise<void> {
  if (value === null) await AsyncStorage.removeItem(key);
  else await AsyncStorage.setItem(key, JSON.stringify(value));
}

async function readList<T>(key: string): Promise<T[]> {
  const saved = await read<unknown>(key, []);
  return Array.isArray(saved) ? (saved as T[]) : [];
}

/** What is kept on the phone. */
export class StorageEngine {
  /** Null clears it. */
  static async saveInviteCode(code: string | null): Promise<void> {
    if (code === null) await AsyncStorage.removeItem(KEYS.INVITE_CODE);
    else await AsyncStorage.setItem(KEYS.INVITE_CODE, code);
  }

  static async loadInviteCode(): Promise<string | null> {
    return AsyncStorage.getItem(KEYS.INVITE_CODE);
  }

  static async saveTodayPlan(plan: TodayPlan | null): Promise<void> {
    await write(KEYS.TODAY_PLAN, plan);
  }

  static async loadTodayPlan(): Promise<TodayPlan | null> {
    return read<TodayPlan | null>(KEYS.TODAY_PLAN, null);
  }

  static async saveTrustScore(score: TrustScore): Promise<void> {
    await write(KEYS.TRUST_SCORE, score);
  }

  static async loadTrustScore(): Promise<TrustScore | null> {
    return read<TrustScore | null>(KEYS.TRUST_SCORE, null);
  }

  static async saveCurrentSession(session: Session | null): Promise<void> {
    await write(KEYS.CURRENT_SESSION, session);
  }

  static async loadCurrentSession(): Promise<Session | null> {
    return read<Session | null>(KEYS.CURRENT_SESSION, null);
  }

  static async saveUserName(name: string): Promise<void> {
    await write(KEYS.USER_NAME, name);
  }

  static async loadUserName(): Promise<string | null> {
    return read<string | null>(KEYS.USER_NAME, null);
  }

  static async savePriorities(priorities: string[]): Promise<void> {
    await write(KEYS.PRIORITIES, priorities);
  }

  static async loadPriorities(): Promise<string[]> {
    return readList(KEYS.PRIORITIES);
  }

  static async getLastActiveDate(): Promise<string | null> {
    return AsyncStorage.getItem(KEYS.LAST_ACTIVE_DATE);
  }

  static async setLastActiveDate(date: string): Promise<void> {
    await AsyncStorage.setItem(KEYS.LAST_ACTIVE_DATE, date);
  }

  /** One entry per day, and about three months of them: enough to learn from. */
  static async saveDayArchive(archive: DayArchive): Promise<void> {
    const others = (await StorageEngine.loadDayArchives()).filter((a) => a.date !== archive.date);
    await write(KEYS.DAY_ARCHIVES, [...others, archive].slice(-MAX_ARCHIVED_DAYS));
  }

  static async loadDayArchives(): Promise<DayArchive[]> {
    return readList(KEYS.DAY_ARCHIVES);
  }

  static async saveCarryOver(items: CarriedPromise[]): Promise<void> {
    await write(KEYS.CARRY_OVER, items);
  }

  static async loadCarryOver(): Promise<CarriedPromise[]> {
    return readList(KEYS.CARRY_OVER);
  }

  static async clearCarryOver(): Promise<void> {
    await write(KEYS.CARRY_OVER, null);
  }

  static async saveDirectionSkippedAt(iso: string): Promise<void> {
    await AsyncStorage.setItem(KEYS.DIRECTION_SKIPPED_AT, iso);
  }

  static async loadDirectionSkippedAt(): Promise<string | null> {
    return AsyncStorage.getItem(KEYS.DIRECTION_SKIPPED_AT);
  }

  static async loadWeeklyLetters(): Promise<WeeklyLetter[]> {
    return readList(KEYS.WEEKLY_LETTERS);
  }

  /** Adds or replaces the letter for its week. */
  static async saveWeeklyLetter(letter: WeeklyLetter): Promise<void> {
    const others = (await StorageEngine.loadWeeklyLetters()).filter((l) => l.weekEnding !== letter.weekEnding);
    const letters = [...others, letter].sort((a, b) => a.weekEnding.localeCompare(b.weekEnding));
    await write(KEYS.WEEKLY_LETTERS, letters.slice(-MAX_LETTERS));
  }

  /** What the user said about each observation Forge raised, by its stable id. */
  static async loadObservationMemory(): Promise<ObservationMemory> {
    return read<ObservationMemory>(KEYS.OBSERVATION_MEMORY, {});
  }

  static async saveObservationMemory(memory: ObservationMemory): Promise<void> {
    await write(KEYS.OBSERVATION_MEMORY, memory);
  }

  /** What the user told Forge about themselves. */
  static async loadToldMemories(): Promise<ToldMemory[]> {
    return (await readList<unknown>(KEYS.TOLD_MEMORIES)).filter(isToldMemory);
  }

  static async saveToldMemories(list: ToldMemory[]): Promise<void> {
    await write(KEYS.TOLD_MEMORIES, list);
  }

  /** When the user usually wakes up, in minutes after midnight; null until they've said. */
  static async loadWakeMinutes(): Promise<number | null> {
    return read<number | null>(KEYS.WAKE_MINUTES, null);
  }

  static async saveWakeMinutes(minutes: number): Promise<void> {
    await write(KEYS.WAKE_MINUTES, minutes);
  }

  static async saveExperiments(experiments: Experiment[]): Promise<void> {
    await write(KEYS.EXPERIMENTS, experiments);
  }

  static async loadExperiments(): Promise<Experiment[]> {
    return readList(KEYS.EXPERIMENTS);
  }

  /** Who they are becoming, in their words. */
  static async saveLifeDirection(title: string | null): Promise<void> {
    await write(KEYS.IDENTITY, title === null ? null : { lifeDirections: [{ title }] });
  }

  static async loadLifeDirection(): Promise<string | null> {
    const saved = await read<{ lifeDirections?: { title?: string }[] }>(KEYS.IDENTITY, {});
    return saved.lifeDirections?.[0]?.title ?? null;
  }

  static async saveLifeSeason(lifeSeason: LifeSeason): Promise<void> {
    await write(KEYS.USER_PROFILE, { lifeSeason });
  }

  static async loadLifeSeason(): Promise<LifeSeason | null> {
    return (await read<{ lifeSeason?: LifeSeason }>(KEYS.USER_PROFILE, {})).lifeSeason ?? null;
  }

  static async savePersonality(personality: MentorPersonality): Promise<void> {
    await write(KEYS.PERSONALITY, personality);
  }

  static async loadPersonality(): Promise<MentorPersonality | null> {
    return read<MentorPersonality | null>(KEYS.PERSONALITY, null);
  }

  static async isOnboardingComplete(): Promise<boolean> {
    return (await AsyncStorage.getItem(KEYS.ONBOARDING_COMPLETE)) === "true";
  }

  static async setOnboardingComplete(): Promise<void> {
    await AsyncStorage.setItem(KEYS.ONBOARDING_COMPLETE, "true");
  }

  static async saveFeelings(feelings: DayFeeling[]): Promise<void> {
    await write(KEYS.FEELINGS, feelings);
  }

  static async loadFeelings(): Promise<DayFeeling[]> {
    return readList(KEYS.FEELINGS);
  }

  /** The last thing their higher self said to them, and when. */
  static async saveHigherSelfSpoke(said: { on: string; text: string }): Promise<void> {
    await write(KEYS.HIGHER_SELF_SPOKE, said);
  }

  static async loadHigherSelfSpoke(): Promise<{ on: string; text: string } | null> {
    return read<{ on: string; text: string } | null>(KEYS.HIGHER_SELF_SPOKE, null);
  }

  static async saveReflection(reflection: DailyReflection): Promise<void> {
    await write(reflectionKey(reflection.date), reflection);
  }

  static async loadReflection(date: string): Promise<DailyReflection | null> {
    return read<DailyReflection | null>(reflectionKey(date), null);
  }

  /** Everything but the invite code, which isn't about them. */
  static async clearAll(): Promise<void> {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((k) => FORGES.test(k) && k !== KEYS.INVITE_CODE));
  }
}
