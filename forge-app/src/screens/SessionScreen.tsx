import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import ItsTime from "../components/experience/ItsTime";
import Button from "../components/ui/Button";
import Heading from "../components/ui/Heading";
import Question from "../components/ui/Question";
import { Colors } from "../constants/colors";
import { useForge } from "../context/ForgeContext";
import { FEELINGS_AFTER, noteCheckIn } from "../day/HowItFelt";
import { MORE_TIME_OPTIONS } from "../day/MoreTime";
import { getSessionState } from "../engine/SessionEngine";
import { useMinute } from "../hooks/useMinute";
import { isKept, MISS_REASONS, missReasonReply, nameOf, outcomeLabel } from "../types/commitment";
import type { TaskCheckInResponse } from "../types/companion";
import { dayMinutesNow, howLong, parseTimeToMinutes } from "../utils/timeUtils";

type Nav = NativeStackNavigationProp<RootStackParamList, "Session">;

/** Once a promise's time is over, it can still run on for this long. */
const CAN_RUN_ON = 30;
/** Long enough to read a thank you before the day comes back. */
const THANKS_MS = 1200;

/** Keeping one promise: the time that's left, then how it went. One question at a time. */
export default function SessionScreen() {
  const navigation = useNavigation<Nav>();
  const { currentSession: session, completeSession, recordMissReason, extendSession } = useForge();
  const now = useMinute();
  // Being done early is still answered for: ending a session never counts as keeping the promise.
  const [doneEarly, setDoneEarly] = useState(false);
  const [askingHowMuch, setAskingHowMuch] = useState(false);
  const [moreTime, setMoreTime] = useState<string | null>(null);
  const [felt, setFelt] = useState<TaskCheckInResponse | null>(null);

  /** Back to where they came from, past the promise's own screen. */
  const leave = () => {
    const { routes, index } = navigation.getState();
    navigation.pop(routes[index - 1]?.name === "Commitment" ? 2 : 1);
  };
  const leaveAfterThanks = useEffectEvent(leave);
  useEffect(() => {
    if (!felt) return;
    const timer = setTimeout(() => leaveAfterThanks(), THANKS_MS);
    return () => clearTimeout(timer);
  }, [felt]);

  const screen = () => {
    if (!session) {
      return (
        <Page says={<Heading about="nothing is on right now.">your day is still here.</Heading>}>
          <Button title="view today's schedule" onPress={leave} />
        </Page>
      );
    }

    const name = nameOf(session);
    const until = session.scheduledEnd.toLowerCase();
    const state = getSessionState(session, now);

    if (session.outcome) {
      const went = outcomeLabel({ completed: true, outcome: session.outcome })!;
      if (session.missReason) {
        return (
          <Page says={<Heading about={went}>{missReasonReply(session.missReason)}</Heading>}>
            <Button title="move on" onPress={leave} />
          </Page>
        );
      }
      // Each of these is asked once, and leaving it is fine.
      if (!isKept({ completed: true, outcome: session.outcome })) {
        return (
          <Question about={went} ask="what got in the way?">
            {MISS_REASONS.map(({ reason, label }) => (
              <Button key={reason} kind="answer" title={label} onPress={() => recordMissReason(reason)} />
            ))}
            <Button kind="quiet" title="not now" onPress={leave} />
          </Question>
        );
      }
      return (
        <Question about={felt ? "got it. we'll keep that in mind." : went} ask="how was it?">
          {FEELINGS_AFTER.map(({ response, label }) => (
            <Button
              key={response}
              kind="answer"
              title={label}
              chosen={felt === response}
              disabled={felt !== null}
              onPress={() => {
                setFelt(response);
                void noteCheckIn(response).catch(() => {});
              }}
            />
          ))}
          {!felt && <Button kind="quiet" title="not now" onPress={leave} />}
        </Question>
      );
    }

    if (state === "waiting") {
      return (
        <Page says={<ItsTime about="get ready." name={name} until={session.scheduledStart} line={`starts at ${session.scheduledStart.toLowerCase()}`} />}>
          <Button title="view today's schedule" onPress={leave} />
        </Page>
      );
    }

    if (askingHowMuch) {
      return (
        <Question about={`${name}, until ${until}`} ask="how much more?">
          {MORE_TIME_OPTIONS.map((minutes) => (
            <Button
              key={minutes}
              kind="answer"
              title={`${minutes} minutes`}
              onPress={() => {
                setMoreTime(extendSession(minutes));
                setAskingHowMuch(false);
                setDoneEarly(false);
              }}
            />
          ))}
          <Button kind="quiet" title="never mind" onPress={() => setAskingHowMuch(false)} />
        </Question>
      );
    }

    if (state === "active" && !doneEarly) {
      return (
        <Page says={<ItsTime about={`now, until ${until}`} name={name} until={session.scheduledEnd} line={moreTime ?? "forget everything else."} />}>
          <Button title="i'm done" onPress={() => setDoneEarly(true)} />
          <Button kind="second" title="need more time" onPress={() => setAskingHowMuch(true)} />
          <Button kind="quiet" title="skip this one" onPress={() => completeSession("skipped")} />
        </Page>
      );
    }

    const end = parseTimeToMinutes(session.scheduledEnd);
    const lasted = howLong(end - parseTimeToMinutes(session.scheduledStart)).replace(/minutes?$/, "min");
    return (
      <Question about={moreTime ?? `${name}, ${lasted}`} ask="did you keep this promise?">
        <Button kind="answer" title="Yes, completed" onPress={() => completeSession("completed")} />
        <Button kind="answer" title="Mostly" onPress={() => completeSession("mostlyCompleted")} />
        <Button kind="answer" title="Not really" onPress={() => completeSession("notCompleted")} />
        {state === "active" && <Button kind="quiet" title="not done yet" onPress={() => setDoneEarly(false)} />}
        {state !== "active" && dayMinutesNow(now) - end < CAN_RUN_ON && (
          <Button kind="quiet" title="need more time" onPress={() => setAskingHowMuch(true)} />
        )}
      </Question>
    );
  };

  return <SafeAreaView style={styles.container}>{screen()}</SafeAreaView>;
}

/** What there is to say at the top, and what they can do about it within reach. */
function Page({ says, children }: { says: ReactNode; children: ReactNode }) {
  return (
    <ScrollView contentContainerStyle={styles.page}>
      {says}
      <View style={styles.actions}>{children}</View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  page: { flexGrow: 1, justifyContent: "space-between", gap: 32, paddingHorizontal: 24, paddingTop: 40, paddingBottom: 12 },
  actions: { gap: 10 },
});
