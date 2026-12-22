import { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import type { TodayPlan, Session, SessionOutcome, TrustScore } from "../types/todayPlan";
import type { MissReason } from "../types/commitment";
import type { Adjustment } from "../engine/AdjustmentEngine";
import type { MentorPersonality } from "../onboarding/OnboardingTypes";
import type { CalendarEvent } from "../types/calendar";
import type { DailyHealth } from "../engine/HealthEngine";
import type { GitHubData } from "../engine/GitHubEngine";
import { adjustPlan as runAdjustment } from "../engine/AdjustmentEngine";
import { useConversation } from "../ai/ConversationProvider";
import { createForgeAI, type ForgeAIServices } from "../ai/services";
import { createAwareness, type Awareness } from "../ai/AwarenessEngine";
import { createEmptyPatternMemory } from "../ai/PatternLearner";
import { createEmptyConversationMemory } from "../ai/ConversationMemory";
import { explainChanges, formatChangeExplanation } from "../ai/ChangeExplainer";
import { updateTrustScore } from "../engine/TrustEngine";
import * as MemoryEngine from "../memory/MemoryEngine";
import * as BeliefsEngine from "../memory/BeliefsEngine";
import { unkeptPromises } from "../day/CarryOver";
import { loadPreferredWindows } from "../learning/LearningFlow";
import * as IdentityEngine from "../identity/IdentityEngine";
import * as ExperimentEngine from "../memory/ExperimentEngine";
import { letterDue, writeWeeklyLetter } from "../experience/WeeklyLetter";
import { normalizeDirection } from "../identity/IdentityLink";
import {
  checkLifecycleState,
  archiveYesterday,
  startNewDay,
  resumeSession,
  completeAbandonedSession,
  getRecoveryMessage,
  getMorningGreeting,
  type LifecycleState,
} from "../engine/LifecycleEngine";
import { generateMorningSentence } from "../engine/Summarizer";
import { promoteToActive } from "../engine/PlanStatusEngine";
import { loadTimeline, recordChange, recordStarted, recordCompleted, recordSkipped } from "../engine/TimelineEngine";
import { StorageEngine } from "../storage/StorageEngine";
import { activeSessionId, confirmChanges, letGo, sessionAfter } from "../day/ApplyChanges";
import type { DayChange, Placed } from "../day/PlaceChanges";
import { applyMoreTime, moreTimeMessage, planMoreTime } from "../day/MoreTime";
import { addDays, DAY_START_HOUR, forgeDate, setStartedEarly } from "../day/ForgeDay";
import { dayMinutesNow } from "../utils/timeUtils";

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

async function tryImportNative<T>(importFn: () => Promise<T>): Promise<T | null> {
  try {
    return await importFn();
  } catch {
    return null;
  }
}

type ForgeState = {
  userName: string;
  priorities: string[];
  personality: MentorPersonality;
  todayPlan: TodayPlan | null;
  currentSession: Session | null;
  completedCommitments: string[];
  isLoading: boolean;
  trustScore: TrustScore;
  morningSentence: string;
  morningGreeting: string;
  recoveryMessage: string | null;
  calendarEvents: CalendarEvent[];
  dailyHealth: DailyHealth | null;
  githubData: GitHubData | null;
};

type ForgeContextType = ForgeState & {
  ai: ForgeAIServices;
  setUserName: (name: string) => void;
  setPriorities: (priorities: string[]) => void;
  setPersonality: (personality: MentorPersonality) => void;
  setTodayPlan: (plan: TodayPlan) => void;
  setCurrentSession: (session: Session | null) => void;
  toggleCommitment: (id: string) => void;
  setLoading: (loading: boolean) => void;
  completeSession: (outcome: SessionOutcome) => void;
  /** Records what got in the way of the current session's promise. */
  recordMissReason: (reason: MissReason) => void;
  /** Returns what Forge says back: the new end time, or why there's no room. */
  extendSession: (minutes: number) => string;
  /** Who the user is becoming, in their words ("interview ready"); null until they say. */
  lifeDirection: string | null;
  setLifeDirection: (text: string) => Promise<void>;
  generateTodayPlan: (
    conversation: string,
    options?: { startAt?: Date }
  ) => Promise<import("../brain/types").BrainOutput>;
  /** Late at night: close the day that's ending and start the next one now. */
  startNextDayEarly: () => Promise<void>;
  adjustPlan: (adjustment: Adjustment) => void;
  adjustFromText: (text: string) => Promise<AdjustFromTextResult>;
  /** Saves changes agreed in the chat, unless the day has moved on: then it returns the new card. */
  applyChanges: (changes: DayChange[], shown: Placed) => Promise<{ ok: true } | { ok: false; placed: Placed }>;
  approvePlan: () => void;
  startSession: (commitmentId: string) => void;
  initializeDay: () => Promise<void>;
  resumeAbandonedSession: () => Promise<void>;
  syncCalendar: () => Promise<void>;
  syncHealth: () => Promise<void>;
  syncGitHub: (username: string, token?: string) => Promise<void>;
};

export type AdjustFromTextResult = {
  explanation: string;
  applied: boolean;
  aiUsed: boolean;
  plan?: TodayPlan;
  learningPrompts?: { patternId: string; message: string; options: { label: string; value: string }[] }[];
};

const ForgeContext = createContext<ForgeContextType | null>(null);

/**
 * Everything that happens once when a new day starts: archive yesterday,
 * keep its unkept promises to offer back, and write the weekly letter when
 * a week has passed. `yesterdayPlan` must be the saved plan: the lifecycle
 * check only loads plans for the same day, so it has none to give here.
 */
async function rollOverDay(
  yesterdayPlan: TodayPlan | null,
  lifecycleState: LifecycleState,
  trust: number,
  who: { userName?: string; direction: string | null; priorities: string[] }
): Promise<void> {
  await archiveYesterday(
    yesterdayPlan,
    lifecycleState.hasActiveSession && lifecycleState.activeSession ? [lifecycleState.activeSession] : [],
    trust
  );
  if (lifecycleState.lastActiveDate) {
    const owed = unkeptPromises(yesterdayPlan, lifecycleState.lastActiveDate);
    if (owed.length > 0) await StorageEngine.saveCarryOver(owed);
  }
  await startNewDay();

  try {
    const today = forgeDate();
    const letters = await StorageEngine.loadWeeklyLetters();
    const last = letters[letters.length - 1]?.weekEnding ?? null;
    if (letterDue(last, today)) {
      await ExperimentEngine.loadExperiments();
      const archives = await StorageEngine.loadDayArchives();
      const letter = writeWeeklyLetter({
        days: archives.map((a) => ({ date: a.date, plan: a.plan })),
        experiments: ExperimentEngine.getAll(),
        today,
        userName: who.userName,
        direction: who.direction,
        priorities: who.priorities,
      });
      if (letter) await StorageEngine.saveWeeklyLetter(letter);
    }
  } catch {
    // A missing letter is fine; a broken morning is not.
  }
}

export function ForgeProvider({ children }: { children: ReactNode }) {
  const { understand } = useConversation();
  const [userName, setUserName] = useState("friend");
  const [priorities, setPriorities] = useState<string[]>([]);
  const [personality, setPersonality] = useState<MentorPersonality>("supportive");
  const [todayPlan, setTodayPlan] = useState<TodayPlan | null>(null);
  const [lifeDirection, setLifeDirectionState] = useState<string | null>(null);
  const [currentSession, setCurrentSession] = useState<Session | null>(null);
  const [completedCommitments, setCompletedCommitments] = useState<string[]>([]);
  const [isLoading, setLoading] = useState(false);
  const [trustScore, setTrustScore] = useState<TrustScore>({ current: 50, history: [], stage: "new" });
  const [morningSentence, setMorningSentence] = useState("");
  const [morningGreeting, setMorningGreeting] = useState("");
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [dailyHealth, setDailyHealth] = useState<DailyHealth | null>(null);
  const [githubData, setGithubData] = useState<GitHubData | null>(null);

  const ai = useMemo(() => createForgeAI(), []);

  useEffect(() => {
    ai.client.warmup();
  }, []);
  const [awareness, setAwareness] = useState<Awareness>(() =>
    createAwareness(createEmptyPatternMemory(), createEmptyConversationMemory())
  );

  useEffect(() => {
    (async () => {
      try {
        const [savedTrust, savedName, savedPriorities, savedPersonality, savedPlan] = await Promise.all([
          StorageEngine.loadTrustScore(),
          StorageEngine.loadUserName(),
          StorageEngine.loadPriorities(),
          StorageEngine.loadPersonality(),
          StorageEngine.loadTodayPlan(),
        ]);

        await IdentityEngine.loadIdentity().catch(() => {});
        setLifeDirectionState(IdentityEngine.getCurrentLifeDirection()?.title ?? null);

        if (savedTrust) setTrustScore(savedTrust);
        if (savedName) setUserName(savedName);
        if (savedPriorities.length > 0) setPriorities(savedPriorities);
        if (savedPersonality) setPersonality(savedPersonality);

        const now = new Date();
        const lifecycleState = await checkLifecycleState(now);

        if (!lifecycleState.isSameDay) {
          await rollOverDay(savedPlan, lifecycleState, savedTrust?.current ?? 50, {
            userName: savedName ?? undefined,
            direction: IdentityEngine.getCurrentLifeDirection()?.title ?? null,
            priorities: savedPriorities,
          });
          setTodayPlan(null);
          setCurrentSession(null);
          setCompletedCommitments([]);
          setRecoveryMessage(null);
          setMorningSentence("");
        } else {
          if (savedPlan) setTodayPlan(savedPlan);
          if (lifecycleState.hasActiveSession && lifecycleState.activeSession) {
            const recovery = getRecoveryMessage(lifecycleState.activeSession);
            setRecoveryMessage(recovery);
            setCurrentSession(lifecycleState.activeSession);
          }
        }

        const [patternMemory, conversationMemory] = await Promise.all([
          StorageEngine.loadPatternMemory(),
          StorageEngine.loadConversationMemory(),
        ]);
        setAwareness(
          createAwareness(
            patternMemory ?? createEmptyPatternMemory(),
            conversationMemory ?? createEmptyConversationMemory()
          )
        );

        await withTimeout(loadTimeline(), 3000, undefined);

        const CalendarEngine = await tryImportNative(() => import("../engine/CalendarEngine"));
        if (CalendarEngine) {
          const hasCalPermission = await withTimeout(CalendarEngine.checkPermission(), 2000, false);
          if (hasCalPermission) {
            const cached = await StorageEngine.loadCalendarEvents();
            if (cached.length > 0) setCalendarEvents(cached);
          }
        }

        const NotificationEngine = await tryImportNative(() => import("../engine/NotificationEngine"));
        if (NotificationEngine) {
          await withTimeout(NotificationEngine.requestPermission(), 2000, false);
        }

        const HealthEngine = await tryImportNative(() => import("../engine/HealthEngine"));
        if (HealthEngine) {
          const healthAvailable = await withTimeout(HealthEngine.isAvailable(), 2000, false);
          if (healthAvailable) {
            const granted = await withTimeout(HealthEngine.requestPermission(), 3000, false);
            if (granted) {
              const health = await withTimeout(HealthEngine.getDailyHealth(), 5000, null);
              if (health) {
                setDailyHealth(health);
                await StorageEngine.saveHealthData(health);
                await StorageEngine.setHealthSyncedAt(new Date().toISOString());
              }
            }
          }
        }

        const GitHubEngine = await tryImportNative(() => import("../engine/GitHubEngine"));
        if (GitHubEngine) {
          const ghUsername = await StorageEngine.loadGitHubUsername();
          if (ghUsername) {
            const cached = await StorageEngine.loadGitHubData();
            if (cached) setGithubData(cached);
            const token = await StorageEngine.loadGitHubToken();
            const ghData = await withTimeout(
              GitHubEngine.syncGitHub(ghUsername, token ?? undefined),
              5000,
              null
            );
            if (ghData) {
              setGithubData(ghData);
              await StorageEngine.saveGitHubData(ghData);
            }
          }
        }

        await StorageEngine.setVersion();
      } catch {
        // Fall back to fresh state, never block the user
      }
    })();
  }, []);

  useEffect(() => {
    if (todayPlan) StorageEngine.saveTodayPlan(todayPlan).catch(() => {});
  }, [todayPlan]);

  useEffect(() => {
    StorageEngine.saveTrustScore(trustScore).catch(() => {});
  }, [trustScore]);

  useEffect(() => {
    if (userName !== "friend") {
      StorageEngine.saveUserName(userName).catch(() => {});
    }
  }, [userName]);

  useEffect(() => {
    if (priorities.length > 0) {
      StorageEngine.savePriorities(priorities).catch(() => {});
    }
  }, [priorities]);

  useEffect(() => {
    StorageEngine.savePersonality(personality).catch(() => {});
  }, [personality]);

  useEffect(() => {
    StorageEngine.saveCurrentSession(currentSession).catch(() => {});
  }, [currentSession]);

  useEffect(() => {
    const store = awareness.store;
    if (store.patternMemory.patterns.length > 0 || store.patternMemory.observations.length > 0) {
      StorageEngine.savePatternMemory(store.patternMemory).catch(() => {});
    }
    if (store.conversationMemory.turns.length > 0) {
      StorageEngine.saveConversationMemory(store.conversationMemory).catch(() => {});
    }
  }, [awareness]);

  const toggleCommitment = useCallback((id: string) => {
    setCompletedCommitments((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  }, []);

  const completeSession = useCallback((outcome: SessionOutcome) => {
    if (!currentSession) return;
    // An answered commitment must not move the trust score a second time.
    const already = todayPlan?.commitments.find((c) => c.id === currentSession.id);
    if (already?.completed) return;

    const newScore = updateTrustScore(
      trustScore,
      currentSession.id,
      outcome,
      currentSession.isProtected
    );
    setTrustScore(newScore);

    if (outcome === "skipped") {
      recordSkipped(currentSession.id, currentSession.title);
    } else {
      recordCompleted(currentSession.id, currentSession.title);
    }

    // Mark commitment as completed in the plan so DayStateEngine skips it
    setTodayPlan((plan) => {
      if (!plan) return plan;
      return {
        ...plan,
        commitments: plan.commitments.map((c) =>
          c.id === currentSession.id
            ? { ...c, completed: true, outcome }
            : c
        ),
        timeline: plan.timeline.map((t) =>
          t.id === currentSession.id
            ? { ...t, completed: true }
            : t
        ),
      };
    });

    setCompletedCommitments((prev) =>
      prev.includes(currentSession.id)
        ? prev
        : [...prev, currentSession.id]
    );

    const now = new Date();
    MemoryEngine.recordOutcome({
      title: currentSession.title,
      plannedDate: forgeDate(now),
      plannedStart: currentSession.scheduledStart,
      plannedEnd: currentSession.scheduledEnd,
      actualStart: currentSession.actualStart,
      actualEnd: currentSession.actualEnd ?? `${now.getHours()}:${String(now.getMinutes()).padStart(2, "0")}`,
      outcome,
    }).then(() => {
      BeliefsEngine.buildBeliefsFromMemory().catch(() => {});
    }).catch(() => {});

    setCurrentSession((prev) =>
      prev ? { ...prev, status: "completed", outcome } : null
    );
  }, [currentSession, trustScore, todayPlan]);

  /** "Need more time": run the current promise on, only into free space before what's next. */
  const extendSession = useCallback((minutes: number): string => {
    if (!currentSession || !todayPlan) return "";
    const now = new Date();
    const result = planMoreTime(todayPlan, currentSession.id, dayMinutesNow(now), minutes);
    if (!result) return "";
    if (result.ok) {
      setTodayPlan((plan) => (plan ? applyMoreTime(plan, currentSession.id, result.newEnd) : plan));
      setCurrentSession((prev) => (prev ? { ...prev, scheduledEnd: result.newEnd, status: "active" } : prev));
    }
    return moreTimeMessage(result);
  }, [currentSession, todayPlan]);

  const setLifeDirection = useCallback(async (text: string) => {
    const title = normalizeDirection(text);
    if (!title) return;
    await IdentityEngine.loadIdentity().catch(() => {});
    const direction = IdentityEngine.setCurrentLifeDirection(title);
    setLifeDirectionState(direction.title);
    const profile = await StorageEngine.loadUserProfile().catch(() => null);
    if (profile && profile.lifeDirectionId !== direction.id) {
      await StorageEngine.saveUserProfile({ ...profile, lifeDirectionId: direction.id }).catch(() => {});
    }
  }, []);

  const recordMissReason = useCallback((reason: MissReason) => {
    if (!currentSession) return;
    const id = currentSession.id;
    setCurrentSession((prev) => (prev ? { ...prev, missReason: reason } : prev));
    setTodayPlan((plan) =>
      plan
        ? { ...plan, commitments: plan.commitments.map((c) => (c.id === id ? { ...c, missReason: reason } : c)) }
        : plan
    );
  }, [currentSession]);

  const generateTodayPlan = useCallback(async (conversation: string, options?: { startAt?: Date }) => {
    setLoading(true);

    const windows = await loadPreferredWindows().catch(() => ({}));
    const { output } = await understand(conversation, priorities, calendarEvents, windows, options?.startAt);
    setTodayPlan(output.todayPlan);

    const sentence = generateMorningSentence(output.todayPlan, trustScore);
    setMorningSentence(sentence);

    await StorageEngine.setLastActiveDate(forgeDate());
    const NE = await tryImportNative(() => import("../engine/NotificationEngine"));
    if (NE) await NE.schedulePlanReminders(output.todayPlan.commitments);

    setLoading(false);
    return output;
  }, [understand, priorities, trustScore, calendarEvents]);

  const startNextDayEarly = useCallback(async () => {
    const now = new Date();
    if (now.getHours() >= DAY_START_HOUR) return; // the new day has already begun
    const lifecycleState = await checkLifecycleState(now);
    // The plan in memory has the latest answers; storage is the fallback.
    const ending = todayPlan ?? (await StorageEngine.loadTodayPlan().catch(() => null));
    setStartedEarly(addDays(forgeDate(now), 1));
    await rollOverDay(ending, lifecycleState, trustScore.current, {
      userName: userName || undefined,
      direction: lifeDirection,
      priorities,
    });
    setTodayPlan(null);
    setCurrentSession(null);
    setCompletedCommitments([]);
    setRecoveryMessage(null);
    setMorningSentence("");
  }, [todayPlan, trustScore, userName, lifeDirection, priorities]);

  // The tap must see the latest day, not the one from when the card was drawn.
  const latest = useRef({ plan: todayPlan, session: currentSession });
  useEffect(() => {
    latest.current = { plan: todayPlan, session: currentSession };
  }, [todayPlan, currentSession]);

  const applyChanges = useCallback(async (changes: DayChange[], shown: Placed) => {
    const { plan: before, session } = latest.current;
    if (!before) return { ok: false as const, placed: { ...shown, rows: [], because: "", question: null } };
    const now = new Date();
    const result = confirmChanges(before, shown, changes, dayMinutesNow(now), activeSessionId(session, now));
    if (!result.ok) return result;

    const { plan } = result;
    const nextSession = sessionAfter(session, plan);
    latest.current = { plan, session: nextSession };
    setTodayPlan(plan);
    if (nextSession !== session) setCurrentSession(nextSession);

    const gone = letGo(before, plan);
    if (gone.length > 0) {
      setTrustScore((score) => gone.reduce((sum, g) => updateTrustScore(sum, g.commitment.id, g.outcome, g.commitment.locked), score));
      setCompletedCommitments((prev) => [...new Set([...prev, ...gone.map((g) => g.commitment.id)])]);
      for (const { commitment, outcome } of gone) {
        recordSkipped(commitment.id, commitment.title);
        await MemoryEngine.recordOutcome({
          title: commitment.title,
          plannedDate: forgeDate(now),
          plannedStart: commitment.startTime,
          plannedEnd: commitment.endTime,
          outcome,
        }).catch(() => {});
      }
      BeliefsEngine.buildBeliefsFromMemory().catch(() => {});
    }
    for (const row of shown.rows) {
      if (row.kind !== "let_go") recordChange(row);
    }
    const NE = await tryImportNative(() => import("../engine/NotificationEngine"));
    if (NE) await NE.schedulePlanReminders(plan.commitments).catch(() => {});
    return { ok: true as const };
  }, []);

  const adjustPlan = useCallback((adjustment: Adjustment) => {
    if (!todayPlan) return;

    const { plan: newPlan } = runAdjustment(todayPlan, adjustment);
    setTodayPlan(newPlan);
  }, [todayPlan]);

  const adjustFromText = useCallback(
    async (text: string): Promise<AdjustFromTextResult> => {
      if (!todayPlan) return { explanation: "no plan yet.", applied: false, aiUsed: false };

      const before = todayPlan;

      const { resolveReference } = await import("../ai/ReferenceResolver");
      const { resolved } = resolveReference(text, before, awareness.store.conversationMemory, new Date());

      const aiResult = await ai.intent.understand(resolved, before);
      const aiApplied =
        aiResult.apply?.plan &&
        aiResult.apply.changes.length > 0;

      if (aiApplied && aiResult.apply) {
        const after = aiResult.apply.plan;
        const planChanged = before.commitments.some((c, i) => {
          const a = after.commitments.find((x) => x.id === c.id);
          return !a || a.startTime !== c.startTime || a.endTime !== c.endTime;
        }) || before.commitments.length !== after.commitments.length;

        let explanation: string;
        if (planChanged) {
          explanation = formatChangeExplanation(explainChanges(before, after));
        } else {
          const rejections = aiResult.apply.changes
            .filter((c) => c.detail.includes("can't"))
            .map((c) => `${c.title}: ${c.detail}`);
          explanation = rejections.length > 0
            ? rejections.join("\n")
            : "nothing changed.";
        }

        if (aiResult.failure && !planChanged) {
          explanation = `${aiResult.failure.userMessage}\n${explanation}`;
        }

        if (planChanged) {
          setTodayPlan(after);
          awareness.learn(before, after);
          awareness.addTurn(text, before);
          const NE = await tryImportNative(() => import("../engine/NotificationEngine"));
          if (NE) await NE.schedulePlanReminders(after.commitments);
        }

        const learningPrompts = awareness.getLearningPrompts();

        return { explanation, applied: planChanged, aiUsed: aiResult.source === "ai", plan: after, learningPrompts };
      }

      const explanation = formatChangeExplanation(explainChanges(before, before));
      return { explanation, applied: false, aiUsed: aiResult.source === "ai" };
    },
    [todayPlan, ai, awareness]
  );

  const approvePlan = useCallback(() => {
    if (!todayPlan) return;
    setTodayPlan((plan) => (plan ? promoteToActive(plan) : plan));
  }, [todayPlan]);

  const startSession = useCallback(
    (commitmentId: string) => {
      if (!todayPlan) return;
      const commitment = todayPlan.commitments.find((c) => c.id === commitmentId);
      if (!commitment || commitment.completed) return;

      const session: Session = {
        id: commitment.id,
        title: commitment.title,
        label: commitment.label,
        scheduledStart: commitment.startTime,
        scheduledEnd: commitment.endTime,
        status: "scheduled",
        durationMinutes: 90,
        message: [commitment.note ?? "we'll take it from here."],
        isProtected: commitment.locked,
      };

      setCurrentSession(session);
      recordStarted(commitment.id, commitment.title);

      setTodayPlan((plan) =>
        plan ? runAdjustment(plan, { type: "lock", taskId: commitmentId }).plan : plan
      );
    },
    [todayPlan]
  );

  const initializeDay = useCallback(async () => {
    setLoading(true);

    try {
      const now = new Date();
      const lifecycleState = await checkLifecycleState(now);

      setMorningGreeting(getMorningGreeting(now));

      if (!lifecycleState.isSameDay) {
        await rollOverDay(await StorageEngine.loadTodayPlan(), lifecycleState, trustScore.current, {
          userName: userName || undefined,
          direction: lifeDirection,
          priorities,
        });

        setTodayPlan(null);
        setCurrentSession(null);
        setCompletedCommitments([]);
        setRecoveryMessage(null);
        setMorningSentence("");
      } else {
        if (lifecycleState.todaysPlan) {
          setTodayPlan(lifecycleState.todaysPlan);
          const sentence = generateMorningSentence(lifecycleState.todaysPlan, trustScore);
          setMorningSentence(sentence);
          const NE = await tryImportNative(() => import("../engine/NotificationEngine"));
          if (NE) await NE.schedulePlanReminders(lifecycleState.todaysPlan.commitments);
        }

        if (lifecycleState.hasActiveSession && lifecycleState.activeSession) {
          const recovery = getRecoveryMessage(lifecycleState.activeSession);
          setRecoveryMessage(recovery);
          setCurrentSession(lifecycleState.activeSession);
        }
      }
    } catch {
      // Fall back to fresh state, never block the user
    }

    setLoading(false);
  }, [trustScore, userName, lifeDirection, priorities]);

  const resumeAbandonedSession = useCallback(async () => {
    if (!currentSession) return;

    const resumed = await resumeSession(currentSession);
    setCurrentSession(resumed);
    setRecoveryMessage(null);
  }, [currentSession]);

  const syncCalendar = useCallback(async () => {
    const mod = await tryImportNative(() => import("../engine/CalendarEngine"));
    if (!mod) return;
    const hasPermission = await mod.requestPermission();
    if (!hasPermission) return;

    const result = await mod.syncCalendar();
    setCalendarEvents(result.events);
    await StorageEngine.saveCalendarEvents(result.events);
    await StorageEngine.saveCalendarPatterns(result.patterns);
    await StorageEngine.setCalendarSyncedAt(result.syncedAt);
  }, []);

  const syncHealth = useCallback(async () => {
    const mod = await tryImportNative(() => import("../engine/HealthEngine"));
    if (!mod) return;
    const available = await mod.isAvailable();
    if (!available) return;

    const granted = await mod.requestPermission();
    if (!granted) return;

    const health = await mod.getDailyHealth();
    setDailyHealth(health);
    await StorageEngine.saveHealthData(health);
    await StorageEngine.setHealthSyncedAt(new Date().toISOString());
  }, []);

  const syncGitHub = useCallback(async (username: string, token?: string) => {
    const mod = await tryImportNative(() => import("../engine/GitHubEngine"));
    if (!mod) return;
    await StorageEngine.saveGitHubUsername(username);
    if (token) await StorageEngine.saveGitHubToken(token);

    const data = await mod.syncGitHub(username, token);
    setGithubData(data);
    await StorageEngine.saveGitHubData(data);
  }, []);

  return (
    <ForgeContext.Provider
      value={{
        ai,
        userName,
        priorities,
        personality,
        todayPlan,
        currentSession,
        completedCommitments,
        isLoading,
        trustScore,
        morningSentence,
        morningGreeting,
        recoveryMessage,
        calendarEvents,
        dailyHealth,
        githubData,
        setUserName,
        setPriorities,
        setPersonality,
        setTodayPlan,
        setCurrentSession,
        toggleCommitment,
        setLoading,
        completeSession,
        recordMissReason,
        extendSession,
        startNextDayEarly,
        lifeDirection,
        setLifeDirection,
        generateTodayPlan,
        adjustPlan,
        adjustFromText,
        applyChanges,
        approvePlan,
        startSession,
        initializeDay,
        resumeAbandonedSession,
        syncCalendar,
        syncHealth,
        syncGitHub,
      }}
    >
      {children}
    </ForgeContext.Provider>
  );
}

export function useForge() {
  const ctx = useContext(ForgeContext);
  if (!ctx) throw new Error("useForge must be used within ForgeProvider");
  return ctx;
}
