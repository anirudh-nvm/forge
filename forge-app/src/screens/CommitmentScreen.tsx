import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import ItsTime from "../components/experience/ItsTime";
import WhyCard from "../components/experience/WhyCard";
import Button from "../components/ui/Button";
import Heading from "../components/ui/Heading";
import { Colors } from "../constants/colors";
import { Type } from "../constants/typography";
import { useForge } from "../context/ForgeContext";
import { forgeDate } from "../day/ForgeDay";
import { isUnanswered } from "../day/Promises";
import { whyHere } from "../day/WhyHere";
import { encouragement } from "../experience/Encouragement";
import { useMinute } from "../hooks/useMinute";
import { directionFor } from "../identity/IdentityLink";
import { tryingWith } from "../learning/LearningFlow";
import { nameOf, outcomeLabel } from "../types/commitment";
import { dayMinutesNow, howLong, parseTimeToMinutes, whenItIs } from "../utils/timeUtils";

type Nav = NativeStackNavigationProp<RootStackParamList, "Commitment">;

/** One promise: when it starts, why it's there, and beginning it once it's time. */
export default function CommitmentScreen() {
  const navigation = useNavigation<Nav>();
  const { commitmentId } = useRoute<RouteProp<RootStackParamList, "Commitment">>().params;
  const { todayPlan: plan, currentSession, startSession, lifeDirection, priorities, personality } = useForge();
  const now = useMinute();
  const promise = plan?.commitments.find((c) => c.id === commitmentId);

  const title = promise?.title;
  const [trying, setTrying] = useState<string | null>(null);
  useEffect(() => {
    if (!title) return;
    let left = false;
    tryingWith(title, forgeDate())
      .then((line) => !left && setTrying(line))
      .catch(() => {});
    return () => {
      left = true;
    };
  }, [title]);

  const back = <Button kind="quiet" title="back" onPress={() => navigation.goBack()} />;

  if (!promise) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.content}>
          <Heading>this isn&apos;t on today&apos;s plan any more.</Heading>
        </View>
        <View style={styles.footer}>{back}</View>
      </SafeAreaView>
    );
  }

  const minutes = dayMinutesNow(now);
  const startsIn = parseTimeToMinutes(promise.startTime) - minutes;
  const over = parseTimeToMinutes(promise.endTime) <= minutes;
  const answered = outcomeLabel(promise);
  const unanswered = isUnanswered(promise, now);
  const isOn = !answered && !over && startsIn <= 0;
  const begun = currentSession?.id === promise.id && !currentSession.outcome;
  const openSession = () => {
    startSession(promise.id);
    navigation.navigate("Session");
  };

  return (
    <SafeAreaView style={styles.container}>
      {isOn ? (
        <ScrollView contentContainerStyle={styles.now}>
          <ItsTime about="it's time." name={nameOf(promise)} until={promise.endTime} line={`until ${promise.endTime.toLowerCase()}`} />
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Heading about={whenItIs(promise)}>{nameOf(promise)}</Heading>
          <Text style={[Type.body, styles.quiet]}>{answered ?? (over ? "this time has passed." : `starts in ${howLong(startsIn)}.`)}</Text>
          <WhyCard toward={directionFor(promise, lifeDirection, priorities)} why={whyHere(promise)} trying={trying} />
          {!answered && !over && personality !== "quiet" && <Text style={[Type.body, styles.quiet]}>{encouragement(promise, forgeDate(now))}</Text>}
        </ScrollView>
      )}

      <View style={styles.footer}>
        {(isOn || unanswered) && <Button title={unanswered ? "how did it go?" : begun ? "continue" : "begin"} onPress={openSession} />}
        {back}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  now: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 40, paddingBottom: 24 },
  content: { flexGrow: 1, gap: 20, paddingHorizontal: 24, paddingTop: 40, paddingBottom: 24 },
  quiet: { color: Colors.secondary },
  footer: { gap: 4, paddingHorizontal: 24, paddingTop: 8, paddingBottom: 12 },
});
