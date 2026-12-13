import { useState } from "react";
import Screen from "../components/ui/Screen";
import { Title, Body } from "../components/ui/Typography";
import { View, Text, StyleSheet } from "react-native";
import { Spacing } from "../constants/spacing";
import { Colors } from "../constants/colors";
import { FontFamily, Typography } from "../constants/typography";
import Divider from "../components/ui/Divider";
import Button from "../components/ui/Button";
import FadeInView from "../components/ui/FadeInView";
import IdentityCard from "../components/intelligence/IdentityCard";
import SessionStreak from "../components/intelligence/SessionStreak";
import TaskCheckInModal from "../components/modals/TaskCheckInModal";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import { useForge } from "../context/ForgeContext";
import { useCurrentTime } from "../hooks/useCurrentTime";
import {
  getSessionState,
  getTimeUntilSession,
  getTimeRemainingInSession,
  formatCountdown,
} from "../engine/SessionEngine";
import { getOutcomeMessage } from "../engine/PromiseEngine";
import { buildIdentityCard, buildSessionStreak } from "../intelligence/IntelligenceBuilder";
import { addTaskCheckIn } from "../ai/ConversationThreadEngine";
import type { IdentityProgress } from "../identity/IdentityTypes";
import type { TaskCheckInResponse } from "../types/companion";
import { displayTitle, MISS_REASONS, missReasonReply } from "../types/commitment";
import { MORE_TIME_OPTIONS } from "../day/MoreTime";

type Nav = NativeStackNavigationProp<RootStackParamList, "Session">;

export default function SessionScreen() {
  const navigation = useNavigation<Nav>();
  const {
    currentSession,
    isLoading,
    completeSession,
    recordMissReason,
    extendSession,
    trustScore,
    recoveryMessage,
    resumeAbandonedSession,
    completedCommitments,
  } = useForge();
  const currentTime = useCurrentTime();
  const [showCheckIn, setShowCheckIn] = useState(false);
  // Set when the user says they're done before the session's time is up.
  // Finishing early still goes through "did you keep this promise?" —
  // ending a session must never count as kept on its own.
  const [finishingEarly, setFinishingEarly] = useState(false);
  // "Need more time": the choice of how much, then what Forge says back.
  const [askingMoreTime, setAskingMoreTime] = useState(false);
  const [moreTimeNote, setMoreTimeNote] = useState<string | null>(null);

  if (isLoading) {
    return (
      <Screen>
        <Body>loading...</Body>
      </Screen>
    );
  }

  if (!currentSession) {
    return (
      <Screen>
        <Body>no active session.</Body>
      </Screen>
    );
  }

  const sessionState = getSessionState(currentSession, currentTime);
  const timeUntil = getTimeUntilSession(currentSession, currentTime);
  const timeRemaining = getTimeRemainingInSession(currentSession, currentTime);

  const identityCard = buildIdentityCard(
    {
      trustScore,
      observations: [],
      memory: {
        stable: { lifeSeason: "", priorities: [], values: [], rhythm: { preferredWakeTime: "", preferredSleepTime: "", studyPreference: "morning" }, constraints: [], lastUpdated: "" },
        working: { weekOf: "", activeGoals: [], currentExperiments: [], activeFocus: [], recentDecisions: [], lastUpdated: "" },
        recent: { date: "", planId: null, observations: [], adjustments: [], reflections: [], lastUpdated: "" },
        lastBuilt: "",
      },
      identity: { lifeDirectionId: "", lifeDirectionTitle: "", goalProgress: [], generatedAt: "" },
      completedSessions: [],
    },
    currentSession.title
  );

  const streak = buildSessionStreak({
    trustScore,
    observations: [],
    memory: {
      stable: { lifeSeason: "", priorities: [], values: [], rhythm: { preferredWakeTime: "", preferredSleepTime: "", studyPreference: "morning" }, constraints: [], lastUpdated: "" },
      working: { weekOf: "", activeGoals: [], currentExperiments: [], activeFocus: [], recentDecisions: [], lastUpdated: "" },
      recent: { date: "", planId: null, observations: [], adjustments: [], reflections: [], lastUpdated: "" },
      lastBuilt: "",
    },
    identity: { lifeDirectionId: "", lifeDirectionTitle: "", goalProgress: [], generatedAt: "" },
    completedSessions: [],
  });

  if (recoveryMessage && sessionState === "active") {
    return (
      <Screen>
        <Title>{displayTitle(currentSession)}</Title>

        <View style={{ height: Spacing.sm }} />

        <Body>
          {currentSession.scheduledStart} – {currentSession.scheduledEnd}
        </Body>

        {identityCard && (
          <>
            <View style={{ height: Spacing.md }} />
            <IdentityCard identity={identityCard} />
          </>
        )}

        <View style={{ height: Spacing.sm }} />

        <Divider />

        <View style={{ height: Spacing.xl }} />

        <Body style={styles.recoveryMessage}>{recoveryMessage}</Body>

        <View style={{ height: Spacing.lg }} />

        <Text style={styles.timer}>{formatCountdown(timeRemaining)}</Text>

        <View style={{ height: Spacing.xl }} />

        <Button title="Continue session" onPress={resumeAbandonedSession} />
        <View style={{ height: Spacing.sm }} />
        <Button title="Skip this one" onPress={() => completeSession("skipped")} />
      </Screen>
    );
  }

  // Every way a session ends goes through this question: the user's own
  // report is what moves the trust score, never the button that ends it.
  const outcomeQuestion = (
    <View>
      <Body>did you keep this promise?</Body>

      <View style={{ height: Spacing.xl }} />

      <Button
        title="Yes, completed"
        onPress={() => completeSession("completed")}
      />
      <View style={{ height: Spacing.sm }} />
      <Button
        title="Mostly"
        onPress={() => completeSession("mostlyCompleted")}
      />
      <View style={{ height: Spacing.sm }} />
      <Button
        title="Not really"
        onPress={() => completeSession("notCompleted")}
      />
      {finishingEarly && !currentSession.outcome && (
        <>
          <View style={{ height: Spacing.sm }} />
          <Button title="Not done yet" onPress={() => setFinishingEarly(false)} />
        </>
      )}
    </View>
  );

  const moreTimeChoice = (
    <View>
      <Body>how much more?</Body>
      <View style={{ height: Spacing.lg }} />
      {MORE_TIME_OPTIONS.map((minutes) => (
        <View key={minutes}>
          <Button
            title={`${minutes} minutes`}
            onPress={() => {
              setMoreTimeNote(extendSession(minutes));
              setAskingMoreTime(false);
            }}
          />
          <View style={{ height: Spacing.sm }} />
        </View>
      ))}
      <Button title="Never mind" onPress={() => setAskingMoreTime(false)} />
    </View>
  );

  const missed = currentSession.outcome === "notCompleted" || currentSession.outcome === "skipped";

  // After a promise isn't kept Forge asks what happened, once, and learns
  // from the answer. Failure becomes feedback; skipping the question is fine.
  const missReasonQuestion = (
    <View>
      <Body>what got in the way?</Body>
      <View style={{ height: Spacing.lg }} />
      {MISS_REASONS.map(({ reason, label }) => (
        <View key={reason}>
          <Button title={label} onPress={() => recordMissReason(reason)} />
          <View style={{ height: Spacing.sm }} />
        </View>
      ))}
    </View>
  );

  const result = currentSession.outcome ? (
    <View>
      <Body>{getOutcomeMessage(currentSession.outcome)}</Body>

      {missed && !currentSession.missReason ? (
        <>
          <View style={{ height: Spacing.xl }} />
          {missReasonQuestion}
          <Button title="Move on" onPress={() => setShowCheckIn(true)} />
        </>
      ) : (
        <>
          {currentSession.missReason && (
            <>
              <View style={{ height: Spacing.lg }} />
              <Body style={styles.trustMessage}>{missReasonReply(currentSession.missReason)}</Body>
            </>
          )}

          {/* The trust score stays internal: Forge uses it, the user never sees a number. */}
          {streak && (
            <>
              <View style={{ height: Spacing.sm }} />
              <SessionStreak streak={streak} />
            </>
          )}

          <View style={{ height: Spacing.xl }} />

          <Button title="Move on" onPress={() => setShowCheckIn(true)} />
          <View style={{ height: Spacing.sm }} />
          <Button title="View today's schedule" onPress={() => navigation.navigate("Today")} />
        </>
      )}
    </View>
  ) : null;

  return (
    <Screen>
      <Title>{displayTitle(currentSession)}</Title>

      <View style={{ height: Spacing.sm }} />

      <Body>
        {currentSession.scheduledStart} – {currentSession.scheduledEnd}
      </Body>

      {identityCard && (
        <>
          <View style={{ height: Spacing.md }} />
          <IdentityCard identity={identityCard} />
        </>
      )}

      <View style={{ height: Spacing.sm }} />

      <Divider />

      <View style={{ height: Spacing.xl }} />

      {sessionState === "waiting" && (
        <View>
          <FadeInView delay={100}>
            <Body style={styles.getReadyLabel}>we'll take it from here</Body>
          </FadeInView>

          <FadeInView delay={300}>
            <Text style={styles.timer}>{formatCountdown(timeUntil)}</Text>
          </FadeInView>

          <FadeInView delay={500}>
            <View style={styles.divider} />
          </FadeInView>

          <FadeInView delay={600}>
            <Body style={styles.getReadyLabel}>get ready.</Body>
          </FadeInView>

          <View style={{ height: Spacing.xl }} />

          {currentSession.message.map((paragraph, index) => (
            <Body key={index}>{paragraph}</Body>
          ))}

          <View style={{ height: Spacing.xl }} />

          <Button title="View today's schedule" onPress={() => navigation.navigate("Today")} />
        </View>
      )}

      {askingMoreTime && !currentSession.outcome && moreTimeChoice}

      {sessionState === "active" && !finishingEarly && !askingMoreTime && (
        <View>
          <Text style={styles.timer}>{formatCountdown(timeRemaining)}</Text>

          <View style={{ height: Spacing.lg }} />

          <Body>{moreTimeNote ?? "forget everything else."}</Body>

          <View style={{ height: Spacing.xl }} />

          <Button title="I'm done" onPress={() => setFinishingEarly(true)} />
          <View style={{ height: Spacing.sm }} />
          <Button title="Need more time" onPress={() => setAskingMoreTime(true)} />
          <View style={{ height: Spacing.sm }} />
          <Button title="Skip this one" onPress={() => completeSession("skipped")} />
        </View>
      )}

      {result}

      {!currentSession.outcome && (sessionState === "completed" || (sessionState === "active" && finishingEarly)) && outcomeQuestion}

      {sessionState === "missed" && !currentSession.outcome && !askingMoreTime && (
        <View>
          <Body>{moreTimeNote ?? "this slot has ended."}</Body>

          <View style={{ height: Spacing.xl }} />

          {outcomeQuestion}

          <View style={{ height: Spacing.sm }} />
          <Button title="Need more time" onPress={() => setAskingMoreTime(true)} />
          <View style={{ height: Spacing.sm }} />
          <Button
            title="Skip this one"
            onPress={() => completeSession("skipped")}
          />
        </View>
      )}

      <TaskCheckInModal
        visible={showCheckIn}
        commitmentTitle={displayTitle(currentSession)}
        onSelect={async (response: TaskCheckInResponse) => {
          await addTaskCheckIn(currentSession.id, response);
          setShowCheckIn(false);
          navigation.navigate("Today");
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  getReadyLabel: {
    fontSize: Typography.body,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
    marginBottom: Spacing.md,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.divider,
    width: "100%",
    marginBottom: Spacing.lg,
  },
  timer: {
    fontSize: 64,
    fontFamily: FontFamily.light,
    color: Colors.primary,
    letterSpacing: -2,
    fontVariant: ["tabular-nums"],
  },
  trustMessage: {
    fontSize: Typography.footnote,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
  },
  recoveryMessage: {
    fontSize: Typography.callout,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
    lineHeight: 24,
  },
});
