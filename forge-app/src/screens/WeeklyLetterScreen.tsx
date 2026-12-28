import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../types/navigation";
import Button from "../components/ui/Button";
import FadeInView from "../components/ui/FadeInView";
import Heading from "../components/ui/Heading";
import { Colors } from "../constants/colors";
import { Type } from "../constants/typography";
import type { WeeklyLetter } from "../experience/WeeklyLetter";
import { StorageEngine } from "../storage/StorageEngine";
import { dayInWords } from "../utils/timeUtils";

const NONE_YET = "no letter yet. after a few planned days, i'll write one.";

/** "Every week Forge writes a letter. Not statistics. Not charts. A letter." */
export default function WeeklyLetterScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, "WeeklyLetter">>();
  /** Undefined until it's been looked for. */
  const [letter, setLetter] = useState<WeeklyLetter | null>();

  useEffect(() => {
    void (async () => {
      const latest = (await StorageEngine.loadWeeklyLetters().catch(() => [])).at(-1) ?? null;
      setLetter(latest);
      if (latest && !latest.readAt) {
        await StorageEngine.saveWeeklyLetter({ ...latest, readAt: new Date().toISOString() }).catch(() => {});
      }
    })();
  }, []);

  const paragraphs = letter ? letter.text.split("\n\n") : letter === null ? [NONE_YET] : [];
  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Heading about={letter && `the week to ${dayInWords(letter.weekEnding)}`}>this week&apos;s letter</Heading>
        {paragraphs.map((paragraph, i) => (
          <FadeInView key={i} delay={150 + i * 150}>
            <Text style={[Type.body, letter && i === paragraphs.length - 1 && styles.goodbye]}>{paragraph}</Text>
          </FadeInView>
        ))}
      </ScrollView>
      <View style={styles.footer}>
        <Button kind="second" title="close" onPress={() => navigation.goBack()} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { gap: 20, paddingHorizontal: 24, paddingTop: 40, paddingBottom: 24 },
  goodbye: { color: Colors.ember },
  footer: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 12 },
});
