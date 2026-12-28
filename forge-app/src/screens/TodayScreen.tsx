import { useState, useSyncExternalStore } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import { inviteCode } from "../ai/InviteCode";
import CommitmentRow from "../components/commitment/CommitmentRow";
import ItsTime from "../components/experience/ItsTime";
import Button from "../components/ui/Button";
import Heading, { EVEN_LINES } from "../components/ui/Heading";
import Hello from "../components/ui/Hello";
import { Colors } from "../constants/colors";
import { Type } from "../constants/typography";
import { useAIDevPanel } from "../context/AIDevPanelContext";
import { useForge } from "../context/ForgeContext";
import { currentWarnings } from "../day/CurrentWarnings";
import { reflectionReady } from "../day/DayEnd";
import { liveBrief, onNow, upNext } from "../day/LiveBrief";
import { isPromise, isUnanswered } from "../day/Promises";
import { howItFits } from "../day/WhyHere";
import { useMinute } from "../hooks/useMinute";
import { useReminderTaps } from "../hooks/useReminderTaps";
import { useUnreadLetter } from "../hooks/useUnreadLetter";
import { nameOf } from "../types/commitment";
import { dayMinutesNow, parseTimeToMinutes } from "../utils/timeUtils";

type Nav = NativeStackNavigationProp<RootStackParamList, "Today">;

/** The day: all of it until they say it looks good, then only what's on now. */
export default function TodayScreen() {
  const navigation = useNavigation<Nav>();
  const { todayPlan: plan, personality, lifeDirection, priorities, currentSession, approvePlan, startSession } = useForge();
  const codeStatus = useSyncExternalStore(inviteCode.subscribe, inviteCode.status);
  const { openPanel } = useAIDevPanel();
  const unreadLetter = useUnreadLetter();
  const now = useMinute();
  /** What they looked past to see the rest of the day. The next thing to begin comes up again by itself. */
  const [lookedPast, setLookedPast] = useState<string | null>(null);

  const day = [...(plan?.commitments ?? [])].sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
  const draft = plan?.status === "draft";
  const current = draft ? null : onNow(plan, now);
  const focused = !!current && current.id !== lookedPast;
  const begun = !!current && currentSession?.id === current.id && !currentSession.outcome;
  const lit = plan && upNext(plan, now)?.id;
  const brief = plan && day.length > 0 ? liveBrief(plan, now, { personality, lifeDirection, priorities }) : null;
  const about = (draft && howItFits(plan)) || [brief?.headline, brief?.subline].filter(Boolean).join(" ");

  const talk = () => navigation.navigate("Talk");
  const begin = (id: string) => {
    startSession(id);
    navigation.navigate("Session");
  };
  const openPromise = (id: string) => {
    const promise = plan?.commitments.find((c) => c.id === id);
    if (!plan || !promise) return;
    // Nothing to see on something that's over, only something to say.
    if (isUnanswered(promise, new Date())) begin(id);
    else navigation.navigate("Commitment", { commitmentId: id });
  };
  useReminderTaps(openPromise);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Hello onHold={openPanel}>
          {plan && !draft && <Button kind="small" title="talk to forge" onPress={talk} accessibilityHint="change or add something today" />}
        </Hello>

        {focused ? (
          <View style={styles.now}>
            <ItsTime about="it's time." name={nameOf(current)} until={current.endTime} line={`until ${current.endTime.toLowerCase()}`} />
          </View>
        ) : (
          <>
            <Heading>{day.length === 0 ? "today is open." : day.some(isPromise) ? "today's promises" : "today"}</Heading>
            {about !== "" && <Text {...EVEN_LINES} style={[Type.body, styles.quiet, styles.about]}>{about}</Text>}

            <View style={styles.day}>
              {unreadLetter && (
                <Pressable style={styles.letter} onPress={() => navigation.navigate("WeeklyLetter")} accessibilityRole="button">
                  <Text style={Type.name}>a letter from this week</Text>
                </Pressable>
              )}
              {day.map((commitment) => (
                <CommitmentRow
                  key={commitment.id}
                  commitment={commitment}
                  upNext={commitment.id === lit}
                  asksHow={isUnanswered(commitment, now)}
                  onPress={() => openPromise(commitment.id)}
                />
              ))}
            </View>

            {draft && plan.unscheduled.length > 0 && (
              <View style={styles.leftOut}>
                <Text style={Type.small}>not today</Text>
                {plan.unscheduled.map((item, i) => (
                  <View key={i}>
                    <Text style={[Type.name, styles.quiet]}>{item.title.toLowerCase()}</Text>
                    <Text style={Type.small}>{item.reason}</Text>
                  </View>
                ))}
              </View>
            )}

            {plan && currentWarnings(plan, now).map((warning) => (
              <Text key={warning} style={[Type.body, styles.warning]}>{warning}</Text>
            ))}

            <View style={styles.links}>
              <Button kind="quiet" title="what forge knows" onPress={() => navigation.navigate("Known")} />
              {codeStatus !== "on" && <Button kind="quiet" title="invite code" onPress={() => navigation.navigate("OnboardingCode", { from: "today" })} />}
            </View>
          </>
        )}
      </ScrollView>

      <View style={styles.footer}>
        {draft && day.length > 0 && (
          <>
            <Button title="looks good" onPress={approvePlan} />
            <Button kind="quiet" title="adjust today" onPress={talk} />
          </>
        )}
        {day.length === 0 && <Button title="plan something for later" onPress={() => (plan ? talk() : navigation.navigate("Conversation"))} />}
        {current && <Button title={begun ? "continue" : "begin"} onPress={() => begin(current.id)} />}
        {focused && <Button kind="quiet" title="view today's schedule" onPress={() => setLookedPast(current.id)} />}
        {plan && reflectionReady(plan.commitments, dayMinutesNow(now)) && (
          <Button kind="second" title="reflect on today" onPress={() => navigation.navigate("Reflection")} />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { flexGrow: 1, paddingHorizontal: 24, paddingBottom: 24 },
  quiet: { color: Colors.secondary },
  now: { paddingTop: 24 },
  about: { marginTop: 8 },
  day: { gap: 10, marginTop: 24 },
  letter: { paddingVertical: 16, paddingHorizontal: 20, borderRadius: 20, borderWidth: 1, borderColor: Colors.divider },
  leftOut: { gap: 12, marginTop: 28 },
  warning: { marginTop: 20, color: Colors.secondary },
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: 28, marginTop: "auto", paddingTop: 24 },
  footer: { gap: 4, paddingHorizontal: 24, paddingTop: 8, paddingBottom: 12 },
});
