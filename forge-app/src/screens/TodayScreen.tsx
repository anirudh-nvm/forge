import { useCallback, useState, useSyncExternalStore } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";

import { Colors } from "../constants/colors";
import { FontFamily, Typography } from "../constants/typography";
import { Spacing } from "../constants/spacing";
import Divider from "../components/ui/Divider";
import CommitmentRow from "../components/commitment/CommitmentRow";
import FadeInView from "../components/ui/FadeInView";
import PredictionCard from "../components/intelligence/PredictionCard";
import { inviteCode } from "../ai/InviteCode";
import { useForge } from "../context/ForgeContext";
import { useAIDevPanel } from "../context/AIDevPanelContext";
import { useDayState } from "../hooks/useDayState";
import { generateLiveBrief } from "../day/LiveBriefEngine";
import { resetForge } from "../engine/ResetEngine";
import { getPersonalizedGreeting } from "../utils/greeting";
import { narratePlan } from "../brain/PlanNarrator";
import type { PlanStatus, TodayPlan } from "../types/todayPlan";
import { displayTitle, isKept, type Commitment } from "../types/commitment";
import { StorageEngine } from "../storage/StorageEngine";
import { protectedNames } from "../day/Protecting";
import { currentWarnings } from "../day/CurrentWarnings";
import { reflectionReady } from "../day/DayEnd";
import { dayMinutesNow, parseTimeToMinutes as sharedTimeToMinutes } from "../utils/timeUtils";

type Nav = NativeStackNavigationProp<RootStackParamList, "Today">;

function parseTimeToMinutes(timeStr: string): number {
  // Shared parser: 12–4 AM is tonight, the end of today's plan.
  if (!/\d/.test(timeStr)) return -1;
  return sharedTimeToMinutes(timeStr);
}

function getNowMinutes(): number {
  const now = new Date();
  return dayMinutesNow(now);
}

function getContextLine(commitments: Commitment[], hasPlan: boolean): string {
  if (!hasPlan || commitments.length === 0) {
    return "what does today look like?";
  }

  const nowMinutes = getNowMinutes();
  const allCompleted = commitments.every((c) => c.completed);
  if (allCompleted) return "today is complete.";

  for (const c of commitments) {
    const start = parseTimeToMinutes(c.startTime);
    const end = parseTimeToMinutes(c.endTime);
    if (start !== -1 && end !== -1 && nowMinutes >= start && nowMinutes <= end) {
      return `you're currently in ${displayTitle(c).toLowerCase()}.`;
    }
  }

  const upcoming = commitments
    .filter((c) => !c.completed)
    .map((c) => ({ ...c, startMinutes: parseTimeToMinutes(c.startTime) }))
    .filter((c) => c.startMinutes !== -1 && c.startMinutes > nowMinutes)
    .sort((a, b) => a.startMinutes - b.startMinutes);

  if (upcoming.length > 0) {
    const next = upcoming[0];
    return `next up: ${displayTitle(next).toLowerCase()} at ${next.startTime}.`;
  }

  return "today is complete.";
}

function normalizeTitle(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function dedupeByTitle(commitments: Commitment[]): Commitment[] {
  const earliestByTitle = new Map<string, Commitment>();
  for (const c of commitments) {
    const key = normalizeTitle(c.title);
    const existing = earliestByTitle.get(key);
    if (!existing || parseTimeToMinutes(c.startTime) < parseTimeToMinutes(existing.startTime)) {
      earliestByTitle.set(key, c);
    }
  }
  return [...earliestByTitle.values()].sort(
    (a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime)
  );
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function getEmptyDayTitle(plan: TodayPlan): string {
  const summary = plan.summary.join(" ").toLowerCase();
  if (summary.includes("sick") || summary.includes("tired") || summary.includes("recovery") || summary.includes("rest")) {
    return pickRandom([
      "rest is productive too.",
      "your body is asking for rest.",
      "today is for recovery.",
    ]);
  }
  if (summary.includes("break") || summary.includes("free") || summary.includes("open")) {
    return pickRandom([
      "open day, open possibilities.",
      "today is yours to shape.",
      "a blank canvas.",
    ]);
  }
  return pickRandom([
    "today is yours to shape.",
    "nothing scheduled yet.",
    "today is open.",
  ]);
}

function getEmptyDayMessage(plan: TodayPlan): string {
  const summary = plan.summary.join(" ").toLowerCase();
  if (summary.includes("sick") || summary.includes("tired") || summary.includes("recovery")) {
    return pickRandom([
      "your body is asking for rest. listen to it. tomorrow will be better because you did.",
      "rest isn't falling behind. it's making sure you can keep going when it matters.",
      "taking care of yourself today means showing up stronger tomorrow.",
    ]);
  }
  if (summary.includes("break")) {
    return pickRandom([
      "taking a break isn't falling behind. it's making sure you can keep going when it matters.",
      "breaks are how you sustain momentum. this is strategic, not lazy.",
      "even the best performers need downtime. this is yours.",
    ]);
  }
  return pickRandom([
    "no commitments scheduled. add something when you're ready, or just enjoy the space.",
    "today is unstructured. that can be a gift if you let it.",
    "nothing on the agenda. add something when you feel ready.",
  ]);
}

export default function TodayScreen() {
  const navigation = useNavigation<Nav>();
  // A quiet link while this week's letter is unread; it goes once it's opened.
  const [unreadLetter, setUnreadLetter] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      StorageEngine.loadWeeklyLetters()
        .then((letters) => {
          const latest = letters[letters.length - 1];
          if (!cancelled) setUnreadLetter(!!latest && !latest.readAt);
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }, [])
  );
  const { todayPlan, personality, approvePlan, isLoading, userName } = useForge();
  const codeStatus = useSyncExternalStore(inviteCode.subscribe, inviteCode.status);
  const { openPanel } = useAIDevPanel();
  const dayState = useDayState(todayPlan);
  const commitments = todayPlan?.commitments ?? [];
  const displayCommitments = dedupeByTitle(commitments);
  const sessionCountFor = (title: string) =>
    commitments.filter((c) => normalizeTitle(c.title) === normalizeTitle(title)).length;
  const unscheduled = todayPlan?.unscheduled ?? [];
  const warnings = todayPlan ? currentWarnings(todayPlan) : [];
  const brief = todayPlan ? generateLiveBrief(dayState, todayPlan, personality, userName) : null;
  const narration = todayPlan ? narratePlan(todayPlan) : null;
  const planStatus: PlanStatus | null = todayPlan?.status ?? null;
  const [showFullSchedule, setShowFullSchedule] = useState(false);

  const completedToday = commitments.filter(isKept).length;
  const contextLine = getContextLine(commitments, !!todayPlan);

  const handleLooksGood = () => {
    approvePlan();
  };

  const handleTalk = () => {
    navigation.navigate("Talk");
  };

  const handleReflect = () => {
    navigation.navigate("Reflection");
  };

  const handleReset = () => {
    Alert.alert("reset forge?", "this clears everything and starts fresh.", [
      { text: "cancel", style: "cancel" },
      {
        text: "reset",
        style: "destructive",
        onPress: async () => {
          await resetForge();
          navigation.reset({
            index: 0,
            routes: [{ name: "OnboardingWelcome" }],
          });
        },
      },
    ]);
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centered}>
          <Text style={styles.loadingText}>preparing your day...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {todayPlan && planStatus !== "archived" && (
        <FadeInView delay={200} style={styles.corner}>
          <Pressable style={styles.talkButton} onPress={handleTalk} accessibilityRole="button" accessibilityHint="change or add something today">
            <Text style={styles.talkText}>talk to forge</Text>
          </Pressable>
        </FadeInView>
      )}
      <ScrollView contentContainerStyle={[styles.content, todayPlan && planStatus !== "archived" && styles.contentUnderCorner]}>
        <FadeInView delay={200}>
          <Pressable onLongPress={openPanel} delayLongPress={600}>
            <Text style={styles.greeting}>{getPersonalizedGreeting(userName)}</Text>
          </Pressable>
        </FadeInView>

        {unreadLetter && (
          <FadeInView delay={300}>
            <Pressable onPress={() => navigation.navigate("WeeklyLetter")}>
              <Text style={styles.letterLink}>a letter from this week →</Text>
            </Pressable>
          </FadeInView>
        )}

        {!brief?.subheadline && (
          <FadeInView delay={400}>
            <Text style={styles.contextLine}>{contextLine}</Text>
          </FadeInView>
        )}

        {narration && planStatus === "draft" && (
          <FadeInView delay={500}>
            <Text style={styles.narration}>{narration.headline}</Text>
          </FadeInView>
        )}

        <FadeInView delay={600} style={styles.dividerContainer}>
          <Divider />
        </FadeInView>

        {todayPlan && planStatus === "draft" && dayState.phase === "active_commitment" && dayState.currentCommitment && !showFullSchedule && (
          <View style={styles.activeCommitmentCard}>
            <FadeInView delay={400}>
              <Text style={styles.activeLabel}>it's time.</Text>
            </FadeInView>

            <FadeInView delay={600}>
              <Text style={styles.activeTitle}>{displayTitle(dayState.currentCommitment)}</Text>
            </FadeInView>

            <FadeInView delay={800}>
              <Text style={styles.activeTimeRange}>
                {dayState.currentCommitment.startTime} – {dayState.currentCommitment.endTime}
              </Text>
            </FadeInView>

            <FadeInView delay={1000} style={styles.activeDividerContainer}>
              <Divider />
            </FadeInView>

            <FadeInView delay={1200}>
              <Text style={styles.activeRemaining}>
                {(() => {
                  const end = parseTimeToMinutes(dayState.currentCommitment.endTime);
                  const now = getNowMinutes();
                  const mins = Math.max(0, end - now);
                  if (mins <= 0) return "finishing up.";
                  if (mins < 60) return `${mins} minute${mins !== 1 ? "s" : ""} remaining.`;
                  const h = Math.floor(mins / 60);
                  const m = mins % 60;
                  return m > 0 ? `${h}h ${m}m remaining.` : `${h} hour${h !== 1 ? "s" : ""} remaining.`;
                })()}
              </Text>
            </FadeInView>
          </View>
        )}

        {todayPlan && planStatus === "draft" && (showFullSchedule || !(dayState.phase === "active_commitment" && dayState.currentCommitment)) && (
          <>
            {brief && (
              <View style={styles.briefSection}>
                <FadeInView delay={400}>
                  <Text style={styles.briefFocus}>{brief.subheadline}</Text>
                </FadeInView>
              </View>
            )}

            {displayCommitments.length > 0 && (
              <FadeInView delay={600}>
                <Text style={styles.sectionTitle}>today we're protecting</Text>
                {protectedNames(displayCommitments).map((name) => (
                  <Text key={name} style={styles.protectedItem}>○  {name}</Text>
                ))}
              </FadeInView>
            )}

            <FadeInView delay={750}>
              <Text style={styles.sectionTitle}>
                {displayCommitments.length > 0 ? "how the day fits" : "today's space"}
              </Text>
            </FadeInView>

            <FadeInView delay={900}>
              {displayCommitments.length > 0 ? (
                displayCommitments.map((commitment) => (
                  <CommitmentRow
                    key={commitment.id}
                    commitment={commitment}
                    sessionCount={sessionCountFor(commitment.title)}
                    isCalendar={commitment.id.startsWith("cal-")}
                    onPress={() => navigation.navigate("Commitment", { commitmentId: commitment.id })}
                  />
                ))
              ) : (
                <View style={styles.emptyDayCard}>
                  <Text style={styles.emptyDayTitle}>{getEmptyDayTitle(todayPlan)}</Text>
                  <Text style={styles.emptyDayMessage}>{getEmptyDayMessage(todayPlan)}</Text>
                  <Pressable
                    style={styles.emptyDayButton}
                    onPress={handleTalk}
                  >
                    <Text style={styles.emptyDayButtonText}>plan something for later</Text>
                  </Pressable>
                </View>
              )}
            </FadeInView>

            {unscheduled.length > 0 && (
              <>
                <FadeInView delay={1050}>
                  <Text style={styles.sectionTitle}>couldn't fit today</Text>
                </FadeInView>
                <FadeInView delay={1150}>
                  {unscheduled.map((item) => (
                    <View key={item.title} style={styles.unscheduledRow}>
                      <Text style={styles.unscheduledTitle}>{item.title}</Text>
                      <Text style={styles.unscheduledReason}>{item.reason}</Text>
                    </View>
                  ))}
                </FadeInView>
              </>
            )}

            {warnings.length > 0 && (
              <FadeInView delay={1250}>
                {warnings.map((warning, index) => (
                  <Text key={index} style={styles.warning}>{warning}</Text>
                ))}
              </FadeInView>
            )}

            {/* Trust stays internal (accountability-engine.md: "This value is never shown directly"). */}

            {todayPlan.warnings.some(w => w.includes("buffer") || w.includes("longer")) && (
              <FadeInView delay={1550}>
                <PredictionCard
                  predictions={todayPlan.warnings
                    .filter(w => w.includes("buffer") || w.includes("longer"))
                    .slice(0, 2)
                    .map(w => ({
                      title: "Task",
                      trigger: w,
                      suggestion: w,
                      confidence: 0.7,
                      type: "adjust_duration" as const,
                    }))}
                />
              </FadeInView>
            )}
          </>
        )}

        {todayPlan && planStatus === "active" && dayState.phase === "active_commitment" && dayState.currentCommitment && !showFullSchedule && (
          <View style={styles.activeCommitmentCard}>
            <FadeInView delay={400}>
              <Text style={styles.activeLabel}>it's time.</Text>
            </FadeInView>

            <FadeInView delay={600}>
              <Text style={styles.activeTitle}>{displayTitle(dayState.currentCommitment)}</Text>
            </FadeInView>

            <FadeInView delay={800}>
              <Text style={styles.activeTimeRange}>
                {dayState.currentCommitment.startTime} – {dayState.currentCommitment.endTime}
              </Text>
            </FadeInView>

            <FadeInView delay={1000} style={styles.activeDividerContainer}>
              <Divider />
            </FadeInView>

            <FadeInView delay={1200}>
              <Text style={styles.activeRemaining}>
                {(() => {
                  const end = parseTimeToMinutes(dayState.currentCommitment.endTime);
                  const now = getNowMinutes();
                  const mins = Math.max(0, end - now);
                  if (mins <= 0) return "finishing up.";
                  if (mins < 60) return `${mins} minute${mins !== 1 ? "s" : ""} remaining.`;
                  const h = Math.floor(mins / 60);
                  const m = mins % 60;
                  return m > 0 ? `${h}h ${m}m remaining.` : `${h} hour${h !== 1 ? "s" : ""} remaining.`;
                })()}
              </Text>
            </FadeInView>
          </View>
        )}

        {todayPlan && planStatus === "active" && (showFullSchedule || !(dayState.phase === "active_commitment" && dayState.currentCommitment)) && (
          <>
            {brief && (
              <View style={styles.briefSection}>
                <FadeInView delay={400}>
                  <Text style={styles.briefFocus}>{brief.subheadline}</Text>
                </FadeInView>
                {brief.cta && (
                  <FadeInView delay={550}>
                    <Text style={styles.briefEncouragement}>{brief.cta.label}</Text>
                  </FadeInView>
                )}
              </View>
            )}

            <FadeInView delay={850}>
              <Text style={styles.sectionTitle}>today's commitments</Text>
            </FadeInView>

            <FadeInView delay={1000}>
              {displayCommitments.map((commitment) => (
                <CommitmentRow
                  key={commitment.id}
                  commitment={commitment}
                  sessionCount={sessionCountFor(commitment.title)}
                  isCalendar={commitment.id.startsWith("cal-")}
                  onPress={() => navigation.navigate("Commitment", { commitmentId: commitment.id })}
                />
              ))}
            </FadeInView>

            {warnings.length > 0 && (
              <FadeInView delay={1350}>
                {warnings.map((warning, index) => (
                  <Text key={index} style={styles.warning}>{warning}</Text>
                ))}
              </FadeInView>
            )}
          </>
        )}

        {todayPlan && planStatus === "completed" && (
          <>
            <FadeInView delay={400}>
              <Text style={styles.completedTitle}>day complete.</Text>
            </FadeInView>

            <FadeInView delay={550}>
              <Text style={styles.completedSubtitle}>
                {completedToday} commitment{completedToday !== 1 ? "s" : ""} kept.
              </Text>
            </FadeInView>

            <FadeInView delay={700} style={styles.dividerContainer}>
              <Divider />
            </FadeInView>

            <FadeInView delay={850}>
              <Text style={styles.sectionTitle}>today's commitments</Text>
            </FadeInView>

            <FadeInView delay={1000}>
              {displayCommitments.map((commitment) => (
                <CommitmentRow
                  key={commitment.id}
                  commitment={commitment}
                  sessionCount={sessionCountFor(commitment.title)}
                  isCalendar={commitment.id.startsWith("cal-")}
                  onPress={() => navigation.navigate("Commitment", { commitmentId: commitment.id })}
                />
              ))}
            </FadeInView>
          </>
        )}

        {todayPlan && planStatus === "archived" && (
          <>
            <FadeInView delay={400}>
              <Text style={styles.completedTitle}>this day is archived.</Text>
            </FadeInView>

            <FadeInView delay={550}>
              <Text style={styles.completedSubtitle}>
                {completedToday} commitment{completedToday !== 1 ? "s" : ""} were kept.
              </Text>
            </FadeInView>
          </>
        )}
      </ScrollView>

      <FadeInView delay={1100} style={styles.footer}>
        {todayPlan && planStatus === "draft" && !showFullSchedule && dayState.phase === "active_commitment" && dayState.currentCommitment && (
          <>
            <Pressable style={styles.primaryButton} onPress={handleLooksGood}>
              <Text style={styles.primaryButtonText}>looks good</Text>
            </Pressable>
            <Pressable style={styles.secondaryButton} onPress={() => setShowFullSchedule(true)}>
              <Text style={styles.secondaryButtonText}>view today's schedule</Text>
            </Pressable>
          </>
        )}

        {todayPlan && planStatus === "draft" && (showFullSchedule || !(dayState.phase === "active_commitment" && dayState.currentCommitment)) && (
          <Pressable style={styles.primaryButton} onPress={handleLooksGood}>
            <Text style={styles.primaryButtonText}>looks good</Text>
          </Pressable>
        )}

        {todayPlan && planStatus === "active" && !showFullSchedule && dayState.phase === "active_commitment" && dayState.currentCommitment && (
          <Pressable style={styles.secondaryButton} onPress={() => setShowFullSchedule(true)}>
            <Text style={styles.secondaryButtonText}>view today's schedule</Text>
          </Pressable>
        )}

        {todayPlan && reflectionReady(commitments, getNowMinutes()) && (
          <Pressable style={styles.reflectButton} onPress={handleReflect}>
            <Text style={styles.reflectButtonText}>reflect on today</Text>
          </Pressable>
        )}

        <View style={styles.quietRow}>
          <Pressable style={styles.resetButton} onPress={() => navigation.navigate("Known")} accessibilityRole="button">
            <Text style={styles.resetButtonText}>what forge knows</Text>
          </Pressable>
          {codeStatus !== "on" && (
            <Pressable style={styles.resetButton} onPress={() => navigation.navigate("OnboardingCode", { from: "today" })} accessibilityRole="button">
              <Text style={styles.resetButtonText}>invite code</Text>
            </Pressable>
          )}
          <Pressable style={styles.resetButton} onPress={handleReset}>
            <Text style={styles.resetButtonText}>reset forge</Text>
          </Pressable>
        </View>
      </FadeInView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  quietRow: {
    flexWrap: "wrap",
    columnGap: 16,
    flexDirection: "row",
    justifyContent: "center",
    gap: 32,
  },
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  loadingText: {
    fontSize: Typography.headline,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 48,
  },
  contentUnderCorner: {
    paddingTop: 0,
  },
  corner: {
    alignItems: "flex-end",
    paddingHorizontal: 24,
    paddingTop: 12,
  },
  talkButton: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 22,
    backgroundColor: Colors.surface,
  },
  talkText: {
    fontSize: Typography.callout,
    fontFamily: FontFamily.medium,
    color: Colors.primary,
  },
  protectedItem: {
    fontSize: Math.round(Typography.body * 1.1),
    fontFamily: FontFamily.regular,
    color: Colors.primary,
    lineHeight: 28,
  },
  letterLink: {
    fontSize: Typography.footnote,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
    marginBottom: 4,
  },
  greeting: {
    fontSize: Typography.title,
    fontFamily: FontFamily.semibold,
    color: Colors.primary,
    letterSpacing: -0.5,
    marginTop: Spacing.lg,
    marginBottom: 4,
  },
  contextLine: {
    fontSize: Typography.headline,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
    lineHeight: 28,
    marginBottom: Spacing.lg,
  },
  briefSection: {
    marginBottom: 8,
  },
  briefFocus: {
    fontSize: Typography.headline,
    fontFamily: FontFamily.regular,
    color: Colors.secondary,
    lineHeight: 28,
    marginBottom: 8,
  },
  briefEncouragement: {
    fontSize: Typography.body,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
    lineHeight: 24,
    marginBottom: 8,
  },
  narration: {
    fontSize: Typography.headline,
    fontFamily: FontFamily.regular,
    color: Colors.secondary,
    lineHeight: 28,
    marginBottom: 8,
  },
  heresWhy: {
    fontSize: Typography.subheadline,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
    lineHeight: 20,
    marginBottom: 4,
    opacity: 0.7,
  },
  dividerContainer: {
    marginVertical: 8,
  },
  sectionTitle: {
    fontSize: Typography.body,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
    marginTop: 16,
    marginBottom: 8,
  },
  unscheduledRow: {
    marginBottom: 8,
  },
  unscheduledTitle: {
    fontSize: Typography.headline,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
  },
  unscheduledReason: {
    fontSize: Typography.callout,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
    marginTop: 2,
  },
  warning: {
    fontSize: Typography.callout,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
    marginTop: 8,
  },
  emptyDayCard: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 24,
    marginTop: 8,
  },
  emptyDayTitle: {
    fontSize: Typography.headline,
    fontFamily: FontFamily.medium,
    color: Colors.primary,
    marginBottom: 8,
  },
  emptyDayMessage: {
    fontSize: Typography.body,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
    lineHeight: 24,
    marginBottom: 16,
  },
  emptyDayButton: {
    backgroundColor: Colors.divider,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 12,
    alignSelf: "flex-start",
  },
  emptyDayButtonText: {
    fontSize: Typography.callout,
    fontFamily: FontFamily.regular,
    color: Colors.primary,
  },
  activeCommitmentCard: {
    marginTop: 24,
    gap: 12,
  },
  activeLabel: {
    fontSize: Typography.body,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
  },
  activeTitle: {
    fontSize: Typography.hero,
    fontFamily: FontFamily.semibold,
    color: Colors.primary,
    letterSpacing: -0.5,
  },
  activeTimeRange: {
    fontSize: Typography.headline,
    fontFamily: FontFamily.regular,
    color: Colors.secondary,
    letterSpacing: 2,
  },
  activeDividerContainer: {
    marginVertical: 8,
  },
  activeRemaining: {
    fontSize: Typography.body,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
  },
  completedTitle: {
    fontSize: Typography.title,
    fontFamily: FontFamily.semibold,
    color: Colors.primary,
    letterSpacing: -0.5,
    marginBottom: Spacing.sm,
  },
  completedSubtitle: {
    fontSize: Typography.headline,
    fontFamily: FontFamily.regular,
    color: Colors.secondary,
    lineHeight: 28,
  },
  footer: {
    paddingHorizontal: 24,
    paddingBottom: 16,
    paddingTop: 8,
    gap: 10,
  },
  primaryButton: {
    backgroundColor: Colors.surface,
    paddingVertical: 14,
    borderRadius: 20,
    alignItems: "center",
  },
  primaryButtonText: {
    fontSize: Typography.headline,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
  },
  secondaryButton: {
    backgroundColor: Colors.surface,
    paddingVertical: 14,
    borderRadius: 20,
    alignItems: "center",
  },
  secondaryButtonText: {
    fontSize: Typography.headline,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
  },
  reflectButton: {
    backgroundColor: Colors.surface,
    paddingVertical: 14,
    borderRadius: 20,
    alignItems: "center",
    borderLeftWidth: 2,
    borderLeftColor: Colors.muted,
  },
  reflectButtonText: {
    fontSize: Typography.headline,
    fontFamily: FontFamily.regular,
    color: Colors.secondary,
  },
  resetButton: {
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 8,
  },
  resetButtonText: {
    fontSize: Typography.footnote,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
  },
});
