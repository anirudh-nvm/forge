import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { generatePlan } from "../brain/Brain";
import { activeSessionId, confirmChanges, letGo, sessionAfter } from "../day/ApplyChanges";
import { addDays, DAY_START_HOUR, forgeDate, getStartedEarly, setStartedEarly } from "../day/ForgeDay";
import { applyMoreTime, moreTimeMessage, planMoreTime } from "../day/MoreTime";
import type { DayChange, Placed } from "../day/PlaceChanges";
import { eventsFrom } from "../engine/CalendarEngine";
import { dayIsOver, endDay, type Opening } from "../engine/LifecycleEngine";
import { resetForge } from "../engine/ResetEngine";
import { updateTrustScore } from "../engine/TrustEngine";
import { normalizeDirection } from "../identity/IdentityLink";
import { loadPreferredWindows } from "../learning/LearningFlow";
import type { LifeSeason, MentorPersonality } from "../onboarding/OnboardingTypes";
import { StorageEngine } from "../storage/StorageEngine";
import type { MissReason } from "../types/commitment";
import type { Session, SessionOutcome, TodayPlan } from "../types/todayPlan";
import { dayMinutesNow } from "../utils/timeUtils";

/** Who they are and where their day stands: all of it saved, and shared by every screen. */
type Kept = Omit<Opening, "onboarded" | "startsDay">;

const save: { [K in keyof Kept]: (value: Kept[K]) => Promise<void> } = {
  userName: StorageEngine.saveUserName,
  lifeSeason: StorageEngine.saveLifeSeason,
  priorities: StorageEngine.savePriorities,
  personality: StorageEngine.savePersonality,
  lifeDirection: StorageEngine.saveLifeDirection,
  trustScore: StorageEngine.saveTrustScore,
  todayPlan: StorageEngine.saveTodayPlan,
  currentSession: StorageEngine.saveCurrentSession,
};

/** Reminders are a help, never a reason for the day to break. */
const remind = (plan: TodayPlan | null) =>
  void import("../engine/NotificationEngine").then((engine) => engine.keepReminders(plan)).catch(() => {});

type Forge = Omit<Kept, "trustScore"> & {
  setUserName: (name: string) => void;
  setLifeSeason: (season: LifeSeason) => void;
  setPriorities: (priorities: string[]) => void;
  setPersonality: (personality: MentorPersonality) => void;
  /** Tidied to a short phrase; words that say nothing change nothing. */
  setLifeDirection: (text: string) => void;
  /**
   * Plans the day from their words, starting now or at `startAt` (when they wake). With `agreed`, it's a
   * list they said yes to, so every line is something to do. A day with nothing on it isn't kept.
   */
  generateTodayPlan: (conversation: string, options?: { startAt?: Date; agreed?: boolean }) => Promise<TodayPlan>;
  /** Late at night: close the day that's ending and start the next one now. */
  startNextDayEarly: () => Promise<void>;
  /** They said the plan looks good. */
  approvePlan: () => void;
  /** Saves changes agreed in the chat, unless the day has moved on: then it returns the new card. */
  applyChanges: (changes: DayChange[], shown: Placed) => { ok: true } | { ok: false; placed: Placed };
  startSession: (commitmentId: string) => void;
  completeSession: (outcome: SessionOutcome) => void;
  /** Records what got in the way of the current session's promise. */
  recordMissReason: (reason: MissReason) => void;
  /** Returns what Forge says back: the new end time, or why there's no room. */
  extendSession: (minutes: number) => string;
  /** Deletes everything of theirs and opens as it does for someone new. */
  reset: () => Promise<void>;
};

const ForgeContext = createContext<Forge | null>(null);

type Props = {
  opening: Opening;
  /** Opens Forge again from what's saved. */
  reopen: () => Promise<void>;
  children: ReactNode;
};

export function ForgeProvider({ opening, reopen, children }: Props) {
  const [kept, setKept] = useState<Kept>(opening);
  // What a tap acts on: the day as it is now, not as it was when the button was drawn.
  const latest = useRef(kept);

  const update = useCallback((changed: Partial<Kept>) => {
    const before = latest.current;
    latest.current = { ...before, ...changed };
    setKept(latest.current);
    const keep = <K extends keyof Kept>(key: K) => {
      if (latest.current[key] !== before[key]) save[key](latest.current[key]).catch(() => {});
    };
    (Object.keys(changed) as (keyof Kept)[]).forEach(keep);
  }, []);

  useEffect(() => remind(kept.todayPlan), [kept.todayPlan]);

  const actions = useMemo(() => {
    const beginDay = async (today: string) => {
      await endDay(latest.current, today).catch(() => {});
      update({ todayPlan: null, currentSession: null });
    };

    return {
      setUserName: (userName: string) => update({ userName }),
      setLifeSeason: (lifeSeason: LifeSeason) => update({ lifeSeason }),
      setPriorities: (priorities: string[]) => update({ priorities }),
      setPersonality: (personality: MentorPersonality) => update({ personality }),
      setLifeDirection: (text: string) => {
        const lifeDirection = normalizeDirection(text);
        if (lifeDirection) update({ lifeDirection });
      },

      generateTodayPlan: async (conversation: string, { startAt, agreed }: { startAt?: Date; agreed?: boolean } = {}) => {
        // Left open since yesterday: that day is closed before this one is planned.
        if (await dayIsOver().catch(() => false)) await beginDay(forgeDate());
        const currentTime = startAt ?? new Date();
        const [calendarEvents, preferredWindows] = await Promise.all([eventsFrom(currentTime).catch(() => []), loadPreferredWindows().catch(() => ({}))]);
        const { todayPlan } = generatePlan({
          conversation,
          agreed,
          priorities: latest.current.priorities,
          currentTime,
          afterSleep: !!startAt,
          calendarEvents,
          preferredWindows,
        });
        if (todayPlan.commitments.length === 0) return todayPlan;
        await StorageEngine.setLastActiveDate(forgeDate()).catch(() => {});
        update({ todayPlan, currentSession: sessionAfter(latest.current.currentSession, todayPlan) });
        return todayPlan;
      },

      startNextDayEarly: async () => {
        const now = new Date();
        // The new day has already begun: by the clock, or because they said so earlier tonight.
        if (now.getHours() >= DAY_START_HOUR || getStartedEarly() === forgeDate(now)) return;
        const next = addDays(forgeDate(now), 1);
        setStartedEarly(next);
        await beginDay(next);
      },

      approvePlan: () => {
        const { todayPlan } = latest.current;
        if (todayPlan?.status === "draft") update({ todayPlan: { ...todayPlan, status: "active" } });
      },

      applyChanges: (changes: DayChange[], shown: Placed) => {
        const { todayPlan: before, currentSession: session, trustScore } = latest.current;
        if (!before) return { ok: false as const, placed: { ...shown, rows: [], because: "", question: null, left: [] } };
        const now = new Date();
        const result = confirmChanges(before, shown, changes, dayMinutesNow(now), activeSessionId(session, now));
        if (!result.ok) return result;
        update({
          todayPlan: result.plan,
          currentSession: sessionAfter(session, result.plan),
          trustScore: letGo(before, result.plan).reduce(
            (score, { commitment, outcome }) => updateTrustScore(score, commitment.id, outcome, commitment.locked),
            trustScore
          ),
        });
        return { ok: true as const };
      },

      startSession: (commitmentId: string) => {
        const promise = latest.current.todayPlan?.commitments.find((c) => c.id === commitmentId);
        if (!promise || promise.completed) return;
        const currentSession: Session = {
          id: promise.id,
          title: promise.title,
          label: promise.label,
          scheduledStart: promise.startTime,
          scheduledEnd: promise.endTime,
          status: "scheduled",
          isProtected: promise.locked,
        };
        update({ currentSession });
      },

      completeSession: (outcome: SessionOutcome) => {
        const { todayPlan: plan, currentSession: session, trustScore } = latest.current;
        const promise = plan?.commitments.find((c) => c.id === session?.id);
        // An answer counts once.
        if (!plan || !session || !promise || promise.completed) return;
        update({
          todayPlan: {
            ...plan,
            commitments: plan.commitments.map((c) => (c === promise ? { ...c, completed: true, outcome } : c)),
            timeline: plan.timeline.map((t) => (t.id === promise.id ? { ...t, completed: true } : t)),
          },
          currentSession: { ...session, status: "completed", outcome },
          trustScore: updateTrustScore(trustScore, promise.id, outcome, session.isProtected),
        });
      },

      recordMissReason: (missReason: MissReason) => {
        const { todayPlan: plan, currentSession: session } = latest.current;
        if (!plan || !session) return;
        update({
          todayPlan: { ...plan, commitments: plan.commitments.map((c) => (c.id === session.id ? { ...c, missReason } : c)) },
          currentSession: { ...session, missReason },
        });
      },

      extendSession: (minutes: number) => {
        const { todayPlan: plan, currentSession: session } = latest.current;
        const result = plan && session && planMoreTime(plan, session.id, dayMinutesNow(), minutes);
        if (!result) return "";
        if (result.ok) {
          update({
            todayPlan: applyMoreTime(plan, session.id, result.newEnd),
            currentSession: { ...session, scheduledEnd: result.newEnd, status: "active" },
          });
        }
        return moreTimeMessage(result);
      },

      reset: async () => {
        await resetForge();
        await reopen();
      },
    };
  }, [update, reopen]);

  const value = useMemo<Forge>(() => {
    const { trustScore: _never, ...shown } = kept;
    return { ...shown, ...actions };
  }, [kept, actions]);

  return <ForgeContext.Provider value={value}>{children}</ForgeContext.Provider>;
}

export function useForge(): Forge {
  const forge = useContext(ForgeContext);
  if (!forge) throw new Error("useForge must be used within ForgeProvider");
  return forge;
}
