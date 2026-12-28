import { useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import { inviteCode } from "../../ai/InviteCode";
import Button from "../../components/ui/Button";
import Field from "../../components/ui/Field";
import { Colors } from "../../constants/colors";
import { Type } from "../../constants/typography";
import { openPrivacyPolicy } from "../../utils/privacy";
import Step from "./Step";

const PROBLEM = {
  unknown: "i don't know that code. check it and try again.",
  unreachable: "i can't check that right now. you can add it later.",
};

/** Asks for an invite code, on the way in or later from Today. */
export default function OnboardingCode() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, "OnboardingCode">>();
  const { params } = useRoute<RouteProp<RootStackParamList, "OnboardingCode">>();
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const [problem, setProblem] = useState<keyof typeof PROBLEM | null>(null);
  const cannotSend = checking || code.trim().length === 0;

  const leave = () => (params.from === "today" ? navigation.goBack() : navigation.navigate("OnboardingName"));

  const handleContinue = async () => {
    if (cannotSend) return;
    setChecking(true);
    setProblem(null);
    const answer = await inviteCode.try(code);
    setChecking(false);
    // They may have tapped "not now" while it was checking.
    if (!navigation.isFocused()) return;
    if (answer === "ok") leave();
    else setProblem(answer);
  };

  return (
    <Step
      ref={scroll}
      // With large text the reason would sit under the button.
      onContentSizeChange={() => problem && scroll.current?.scrollToEnd()}
      ask="do you have an invite code?"
      footer={
        <>
          <Button title={checking ? "checking" : "continue"} onPress={handleContinue} disabled={cannotSend} />
          <Button kind="quiet" title="not now" onPress={leave} />
        </>
      }
    >
      <Field
        // No value: writing it back while someone types quickly drops letters.
        onChangeText={(text) => {
          setCode(text);
          setProblem(null);
        }}
        placeholder="forge-0000-0000"
        accessibilityLabel="invite code"
        autoFocus
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
        maxLength={60}
        onSubmitEditing={handleContinue}
      />
      <Text style={[Type.small, styles.problem]} accessibilityLiveRegion="polite">
        {problem ? PROBLEM[problem] : " "}
      </Text>
      <Pressable onPress={openPrivacyPolicy} accessibilityRole="link">
        <Text style={Type.small}>
          with a code, what you tell and show forge goes to google&apos;s gemini so it can answer. so do your name, your plans and how your days went. forge&apos;s server keeps none of it. you need to be 18 or over.{" "}
          <Text style={styles.policy}>{"privacy\u00a0policy"}</Text>
        </Text>
      </Pressable>
    </Step>
  );
}

const styles = StyleSheet.create({
  problem: { color: Colors.primary },
  policy: { color: Colors.primary },
});
