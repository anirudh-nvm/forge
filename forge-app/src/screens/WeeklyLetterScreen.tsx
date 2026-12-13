import { useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../types/navigation";

import { Colors } from "../constants/colors";
import { FontFamily, Typography } from "../constants/typography";
import FadeInView from "../components/ui/FadeInView";
import { StorageEngine } from "../storage/StorageEngine";
import type { WeeklyLetter } from "../experience/WeeklyLetter";

type Nav = NativeStackNavigationProp<RootStackParamList, "WeeklyLetter">;

/** "Every week Forge writes a letter. Not statistics. Not charts. A letter." */
export default function WeeklyLetterScreen() {
  const navigation = useNavigation<Nav>();
  const [letter, setLetter] = useState<WeeklyLetter | null>(null);

  useEffect(() => {
    (async () => {
      const letters = await StorageEngine.loadWeeklyLetters().catch(() => [] as WeeklyLetter[]);
      const latest = letters[letters.length - 1] ?? null;
      setLetter(latest);
      if (latest && !latest.readAt) {
        await StorageEngine.saveWeeklyLetter({ ...latest, readAt: new Date().toISOString() }).catch(() => {});
      }
    })();
  }, []);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <FadeInView delay={100}>
          <Text style={styles.label}>
            {letter ? `the week to ${letter.weekEnding}` : "this week"}
          </Text>
        </FadeInView>

        {letter ? (
          letter.text.split("\n\n").map((paragraph, i) => (
            <FadeInView key={i} delay={250 + i * 150}>
              <Text style={styles.paragraph}>{paragraph}</Text>
            </FadeInView>
          ))
        ) : (
          <FadeInView delay={250}>
            <Text style={styles.paragraph}>no letter yet. after a few planned days, i'll write one.</Text>
          </FadeInView>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable style={styles.button} onPress={() => navigation.goBack()}>
          <Text style={styles.buttonText}>close</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    paddingHorizontal: 28,
    paddingTop: 48,
    paddingBottom: 24,
  },
  label: {
    fontSize: Typography.footnote,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
    marginBottom: 28,
  },
  paragraph: {
    fontSize: Math.round(Typography.body * 1.1),
    fontFamily: FontFamily.regular,
    color: Colors.primary,
    lineHeight: 26,
    marginBottom: 18,
  },
  footer: {
    paddingHorizontal: 24,
    paddingBottom: 32,
  },
  button: {
    backgroundColor: Colors.surface,
    paddingVertical: 18,
    borderRadius: 20,
    alignItems: "center",
  },
  buttonText: {
    fontSize: Math.round(Typography.callout * 1.1),
    fontFamily: FontFamily.regular,
    color: Colors.primary,
  },
});
