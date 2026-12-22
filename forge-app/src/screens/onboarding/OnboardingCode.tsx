import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";

import { inviteCode } from "../../ai/InviteCode";
import { Colors } from "../../constants/colors";
import { FontFamily, Typography } from "../../constants/typography";

const PROBLEM = {
  unknown: "i don't know that code. check it and try again.",
  unreachable: "i can't check that right now. you can add it later.",
};

/** Asks for an invite code, on the way in or later from Today. */
export default function OnboardingCode() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, "OnboardingCode">>();
  const { params } = useRoute<RouteProp<RootStackParamList, "OnboardingCode">>();
  const [typed, setTyped] = useState("");
  const [checking, setChecking] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const [problem, setProblem] = useState<keyof typeof PROBLEM | null>(null);
  const cannotSend = checking || typed.trim().length === 0;

  const leave = () => (params.from === "today" ? navigation.goBack() : navigation.navigate("OnboardingName"));

  const handleContinue = async () => {
    if (cannotSend) return;
    setChecking(true);
    setProblem(null);
    const answer = await inviteCode.try(typed);
    setChecking(false);
    // They may have tapped "not now" while it was checking.
    if (!navigation.isFocused()) return;
    if (answer === "ok") leave();
    else setProblem(answer);
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView
          ref={scroll}
          // With large text the reason would sit under the button.
          onContentSizeChange={() => problem && scroll.current?.scrollToEnd()}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {/* No fade: with the keyboard opening at the same time it can stay invisible. */}
          <Text style={styles.question} accessibilityRole="header">
            do you have an invite code?
          </Text>
          <TextInput
            style={styles.input}
            // No value: writing it back while someone types quickly drops letters.
            onChangeText={(text) => {
              setTyped(text);
              setProblem(null);
            }}
            placeholder="forge-0000-0000"
            placeholderTextColor={Colors.muted}
            accessibilityLabel="invite code"
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            spellCheck={false}
            maxLength={60}
            returnKeyType="done"
            onSubmitEditing={handleContinue}
          />
          <Text style={styles.problem} accessibilityLiveRegion="polite">
            {problem ? PROBLEM[problem] : " "}
          </Text>
        </ScrollView>
        <View style={styles.footer}>
          <Pressable
            style={[styles.button, cannotSend && styles.buttonDisabled]}
            onPress={handleContinue}
            disabled={cannotSend}
            accessibilityRole="button"
            accessibilityState={{ disabled: cannotSend, busy: checking }}
          >
            <Text style={styles.buttonText}>{checking ? "checking" : "continue"}</Text>
          </Pressable>
          <Pressable style={styles.later} onPress={leave} accessibilityRole="button">
            <Text style={styles.laterText}>not now</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  content: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 32, paddingVertical: 24 },
  question: {
    fontSize: Math.round(Typography.title * 1.1),
    fontFamily: FontFamily.semibold,
    color: Colors.primary,
    letterSpacing: -0.5,
    marginBottom: 32,
  },
  input: {
    fontSize: Typography.headline,
    fontFamily: FontFamily.regular,
    color: Colors.primary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.divider,
    paddingVertical: 12,
  },
  problem: { fontSize: Typography.footnote, fontFamily: FontFamily.regular, color: Colors.secondary, marginTop: 16 },
  footer: { paddingHorizontal: 32, paddingBottom: 24 },
  button: { backgroundColor: Colors.surface, paddingVertical: 16, borderRadius: 20, alignItems: "center" },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { fontSize: Typography.headline, fontFamily: FontFamily.medium, color: Colors.primary },
  later: { paddingVertical: 16, alignItems: "center" },
  laterText: { fontSize: Typography.body, fontFamily: FontFamily.regular, color: Colors.muted },
});
