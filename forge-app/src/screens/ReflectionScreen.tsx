import { useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import { forgeAI } from "../ai/services";
import CommitmentRow from "../components/commitment/CommitmentRow";
import MessageBubble from "../components/conversation/MessageBubble";
import TypingIndicator from "../components/conversation/TypingIndicator";
import Button from "../components/ui/Button";
import Heading, { EVEN_LINES } from "../components/ui/Heading";
import { Colors } from "../constants/colors";
import { Type, typed } from "../constants/typography";
import { useForge } from "../context/ForgeContext";
import { forgeDate } from "../day/ForgeDay";
import { promisesOn } from "../day/Promises";
import { keptToward } from "../identity/IdentityLink";
import { chooseObservation, remember, type Noticed } from "../observation/Noticing";
import { keepWords, lookBack, mentorSummary, type LookBack } from "../reflection/DailyReflection";
import { StorageEngine } from "../storage/StorageEngine";
import type { TodayPlan } from "../types/todayPlan";
import { dayInWords } from "../utils/timeUtils";

type Nav = NativeStackNavigationProp<RootStackParamList, "Reflection">;

/** What they said about the day, and what came back: undefined while Forge is still thinking. */
type Said = { words: string; reply: string | null | undefined };

/** The end of the day: what was kept, and one question. */
export default function ReflectionScreen() {
  const navigation = useNavigation<Nav>();
  const { todayPlan } = useForge();
  const [date] = useState(forgeDate);
  const leave = () => navigation.goBack();

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {todayPlan ? (
            <Day plan={todayPlan} date={date} onDone={leave} />
          ) : (
            <>
              <Heading about={dayInWords(date)}>nothing was planned today.</Heading>
              <Text style={[Type.body, styles.quiet]}>so there&apos;s nothing to look back on yet.</Text>
              <Button kind="second" title="close" onPress={leave} />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Day({ plan, date, onDone }: { plan: TodayPlan; date: string; onDone: () => void }) {
  const navigation = useNavigation<Nav>();
  const { startSession, lifeDirection, priorities } = useForge();
  const day = useMemo(() => lookBack(plan, date), [plan, date]);
  const summary = useSummary(day);
  const toward = keptToward(plan, lifeDirection, priorities);
  const [words, setWords] = useState("");
  const [said, setSaid] = useState<Said | null>(null);

  // What they already said today is still there when they come back to it.
  useEffect(() => {
    let left = false;
    StorageEngine.loadReflection(date)
      .then((kept) => {
        if (!left && kept?.userResponse) setSaid({ words: kept.userResponse, reply: kept.aiFollowUp ?? null });
      })
      .catch(() => {});
    return () => {
      left = true;
    };
  }, [date]);

  const send = async () => {
    const text = words.trim();
    if (!text) return onDone();
    const { client } = forgeAI();
    const answers = client.isConfigured();
    if (answers) setSaid({ words: text, reply: undefined });
    const reply = await keepWords(text, day, summary, client);
    if (reply || answers) setSaid({ words: text, reply });
    else onDone();
  };

  const tellMe = (id: string) => {
    startSession(id);
    navigation.navigate("Session");
  };

  return (
    <>
      <View style={styles.words}>
        <Heading about={dayInWords(date)}>{day.headline}</Heading>
        {toward && <Text {...EVEN_LINES} style={[Type.body, styles.quiet]}>{toward}</Text>}
        <Text {...EVEN_LINES} style={[Type.body, styles.quiet]}>{summary}</Text>
      </View>

      <View style={styles.promises}>
        {promisesOn(plan).map((promise) => (
          <CommitmentRow key={promise.id} commitment={promise} asksHow={!promise.completed} onPress={promise.completed ? undefined : () => tellMe(promise.id)} />
        ))}
      </View>

      <OneThingNoticed />

      <View style={styles.words}>
        <Text style={Type.name}>how are you feeling about today?</Text>
        {said ? (
          <>
            <View>
              <MessageBubble message={{ role: "user", text: said.words }} />
              {said.reply === undefined ? (
                <TypingIndicator label="forge is thinking" />
              ) : (
                <MessageBubble message={{ role: "forge", text: said.reply ?? "got it. that's saved." }} />
              )}
            </View>
            {said.reply !== undefined && <Button kind="second" title="close" onPress={onDone} />}
          </>
        ) : (
          <>
            <TextInput
              style={[typed, styles.input]}
              value={words}
              onChangeText={setWords}
              placeholder="in your own words"
              placeholderTextColor={Colors.muted}
              multiline
              maxLength={500}
            />
            {words.trim() ? <Button title="done reflecting" onPress={send} /> : <Button kind="quiet" title="skip reflection" onPress={onDone} />}
          </>
        )}
      </View>
    </>
  );
}

/** The day in a sentence or two: from the phone right away, and in the mentor's words once they come. */
function useSummary(day: LookBack): string {
  const [mentors, setMentors] = useState<{ about: LookBack; text: string } | null>(null);
  useEffect(() => {
    let left = false;
    void mentorSummary(day, forgeAI().client).then((text) => {
      if (!left && text) setMentors({ about: day, text });
    });
    return () => {
      left = true;
    };
  }, [day]);
  return mentors?.about === day ? mentors.text : day.summary;
}

/** At most one thing from the past weeks, only when the evidence is strong. */
function OneThingNoticed() {
  const { lifeDirection, priorities } = useForge();
  const [noticed, setNoticed] = useState<Noticed | null>(null);
  const [answer, setAnswer] = useState<"confirmed" | "dismissed" | null>(null);

  useEffect(() => {
    let left = false;
    Promise.all([StorageEngine.loadDayArchives(), StorageEngine.loadObservationMemory()])
      .then(([days, memory]) => {
        if (!left) setNoticed(chooseObservation(days, memory, forgeDate(), lifeDirection, priorities));
      })
      .catch(() => {});
    return () => {
      left = true;
    };
  }, [lifeDirection, priorities]);

  if (!noticed) return null;
  const reply = async (said: "confirmed" | "dismissed") => {
    setAnswer(said);
    const memory = await StorageEngine.loadObservationMemory().catch(() => ({}));
    await StorageEngine.saveObservationMemory(remember(memory, noticed.id, said, new Date().toISOString())).catch(() => {});
  };
  return (
    <View style={styles.noticed}>
      <Text style={Type.small}>one thing i noticed</Text>
      <Text style={Type.name}>{noticed.text}</Text>
      <Text style={[Type.body, styles.quiet]}>{answer === "confirmed" ? "noted." : answer ? "okay. i won't bring this up again." : noticed.nextStep}</Text>
      {!answer && (
        <View style={styles.answers}>
          <Button title="that's right" onPress={() => reply("confirmed")} />
          <Button kind="quiet" title="not now" onPress={() => reply("dismissed")} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { gap: 28, paddingHorizontal: 24, paddingTop: 40, paddingBottom: 32 },
  words: { gap: 12 },
  quiet: { color: Colors.secondary },
  promises: { gap: 10 },
  noticed: { gap: 8, padding: 20, borderRadius: 28, backgroundColor: Colors.surface },
  answers: { gap: 4, marginTop: 8 },
  input: { minHeight: 110, padding: 20, borderRadius: 20, textAlignVertical: "top", backgroundColor: Colors.surface },
});
