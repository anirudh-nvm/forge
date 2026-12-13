import { useState } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";

import { Colors } from "../../constants/colors";
import { FontFamily, Typography } from "../../constants/typography";
import FadeInView from "../../components/ui/FadeInView";
import { useOnboarding } from "../../context/OnboardingContext";
import { DIRECTION_SUGGESTIONS, normalizeDirection } from "../../identity/IdentityLink";

type Nav = NativeStackNavigationProp<RootStackParamList, "OnboardingDirection">;

/**
 * Identity before productivity: before choosing what to protect time for,
 * the user says who they are trying to become. Their own words are kept.
 */
export default function OnboardingDirection() {
  const navigation = useNavigation<Nav>();
  const { data, updateData } = useOnboarding();
  const suggestions = DIRECTION_SUGGESTIONS[data.lifeSeason ?? "other"];
  const [selected, setSelected] = useState<string | null>(null);
  const [customText, setCustomText] = useState("");

  const direction = normalizeDirection(customText) || selected;

  const handleContinue = () => {
    if (!direction) return;
    updateData({ direction });
    navigation.navigate("OnboardingPriorities");
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <FadeInView delay={100}>
            <Text style={styles.step}>step 3 of 5</Text>
          </FadeInView>

          <FadeInView delay={200}>
            <Text style={styles.question}>
              who are you trying{"\n"}to become?
            </Text>
          </FadeInView>

          <FadeInView delay={300}>
            <Text style={styles.subtext}>
              one line is enough. i'll connect{"\n"}your days to it.
            </Text>
          </FadeInView>

          <View style={styles.optionsContainer}>
            {suggestions.map((item, index) => (
              <FadeInView key={item} delay={400 + index * 60}>
                <Pressable
                  style={[styles.option, selected === item && !customText && styles.optionSelected]}
                  onPress={() => {
                    setSelected(item);
                    setCustomText("");
                  }}
                >
                  <Text style={[styles.optionText, selected === item && !customText && styles.optionTextSelected]}>
                    {item}
                  </Text>
                </Pressable>
              </FadeInView>
            ))}

            <FadeInView delay={400 + suggestions.length * 60}>
              <TextInput
                style={styles.customInput}
                placeholder="or in your words: becoming…"
                placeholderTextColor={Colors.muted}
                value={customText}
                onChangeText={setCustomText}
                onSubmitEditing={handleContinue}
                returnKeyType="done"
                autoCapitalize="none"
              />
            </FadeInView>
          </View>
        </ScrollView>

        <FadeInView delay={600} style={styles.footer}>
          <Pressable
            style={[styles.button, !direction && styles.buttonDisabled]}
            onPress={handleContinue}
            disabled={!direction}
          >
            <Text style={styles.buttonText}>continue</Text>
          </Pressable>
        </FadeInView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  flex: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 48,
    paddingBottom: 16,
  },
  step: {
    fontSize: Typography.footnote,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
    textTransform: "lowercase",
    marginBottom: 24,
  },
  question: {
    fontSize: Math.round(Typography.headline * 1.35),
    fontFamily: FontFamily.medium,
    color: Colors.primary,
    lineHeight: 36,
    marginBottom: 12,
    letterSpacing: -0.3,
  },
  subtext: {
    fontSize: Math.round(Typography.footnote * 1.1),
    fontFamily: FontFamily.regular,
    color: Colors.muted,
    lineHeight: 20,
    marginBottom: 32,
  },
  optionsContainer: {
    gap: 10,
  },
  option: {
    backgroundColor: Colors.surface,
    paddingVertical: 16,
    paddingHorizontal: 18,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "transparent",
  },
  optionSelected: {
    backgroundColor: Colors.surface,
    borderColor: Colors.muted,
  },
  optionText: {
    fontSize: Math.round(Typography.body * 1.1),
    fontFamily: FontFamily.regular,
    color: Colors.muted,
  },
  optionTextSelected: {
    color: Colors.primary,
  },
  customInputRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  customInput: {
    flex: 1,
    backgroundColor: Colors.surface,
    paddingVertical: 16,
    paddingHorizontal: 18,
    borderRadius: 14,
    fontSize: Math.round(Typography.body * 1.1),
    fontFamily: FontFamily.regular,
    color: Colors.primary,
    borderWidth: 1,
    borderColor: Colors.muted,
  },
  customAdd: {
    backgroundColor: Colors.divider,
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 14,
  },
  customAddText: {
    fontSize: Math.round(Typography.body * 1.1),
    fontFamily: FontFamily.regular,
    color: Colors.primary,
  },
  footer: {
    paddingHorizontal: 24,
    paddingBottom: 48,
  },
  button: {
    backgroundColor: Colors.surface,
    paddingVertical: 18,
    borderRadius: 20,
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.3,
  },
  buttonText: {
    fontSize: Math.round(Typography.callout * 1.1),
    fontFamily: FontFamily.regular,
    color: Colors.primary,
  },
});