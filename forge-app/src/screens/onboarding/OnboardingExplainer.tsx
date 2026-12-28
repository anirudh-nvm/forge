import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Animated, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import Button from "../../components/ui/Button";
import Heading, { EVEN_LINES } from "../../components/ui/Heading";
import { Colors } from "../../constants/colors";
import { Type } from "../../constants/typography";
import { useForge } from "../../context/ForgeContext";
import { useOnboarding } from "../../context/OnboardingContext";
import { StorageEngine } from "../../storage/StorageEngine";

type Nav = NativeStackNavigationProp<RootStackParamList, "OnboardingExplainer">;

const PAGES = [
  {
    first: "forge is the voice of your higher self.",
    then: ["it sees the bigger picture, remembers what matters, and quietly guides you back when life pulls you away."],
  },
  {
    first: "every day begins with understanding where you are.",
    then: [
      "it helps you plan, notices patterns you might miss, and gently challenges you when you drift.",
      "it never takes control. it helps you become the person you've always wanted to be.",
    ],
  },
];

/** Long enough to read a page. After that it turns by itself. */
const READING_MS = 7000;

/** What Forge is, in two pages. Then everything they said is saved, and they start talking. */
export default function OnboardingExplainer() {
  const navigation = useNavigation<Nav>();
  const { data } = useOnboarding();
  const { setUserName, setLifeSeason, setPriorities, setPersonality, setLifeDirection } = useForge();
  const [page, setPage] = useState(0);
  const [fade] = useState(() => new Animated.Value(0));
  const turning = useRef(false);

  const begin = () => {
    setUserName(data.name);
    setLifeSeason(data.lifeSeason ?? "other");
    setPriorities(data.priorities);
    setPersonality(data.personality);
    if (data.direction) setLifeDirection(data.direction);
    // A phone that can't save shouldn't keep them out.
    StorageEngine.setOnboardingComplete().catch(() => {});
    navigation.reset({ index: 0, routes: [{ name: "Conversation" }] });
  };

  const next = () => {
    if (turning.current) return;
    turning.current = true;
    Animated.timing(fade, { toValue: 0, duration: 500, useNativeDriver: true }).start(() => {
      if (page < PAGES.length - 1) setPage(page + 1);
      else begin();
    });
  };
  const onceRead = useEffectEvent(next);

  useEffect(() => {
    turning.current = false;
    Animated.timing(fade, { toValue: 1, duration: 800, useNativeDriver: true }).start();
    const timer = setTimeout(() => onceRead(), READING_MS);
    return () => clearTimeout(timer);
  }, [page, fade]);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Animated.View style={[styles.page, { opacity: fade }]}>
          <Heading>{PAGES[page].first}</Heading>
          {PAGES[page].then.map((words) => (
            <Text key={words} {...EVEN_LINES} style={[Type.body, styles.words]}>{words}</Text>
          ))}
        </Animated.View>
      </ScrollView>
      <View style={styles.footer}>
        <Button title="continue" onPress={next} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 24, paddingTop: 40, paddingBottom: 24 },
  page: { gap: 20 },
  words: { color: Colors.secondary },
  footer: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 12 },
});
