import type { ComponentProps, ReactNode } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Question from "../../components/ui/Question";
import { Colors } from "../../constants/colors";

type Props = ComponentProps<typeof Question> & {
  /** The way on, always within reach. */
  footer?: ReactNode;
};

/** One question on the way in. */
export default function Step({ footer, ...question }: Props) {
  return (
    <SafeAreaView style={styles.step}>
      <KeyboardAvoidingView style={styles.step} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <Question {...question} />
        {footer && <View style={styles.footer}>{footer}</View>}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  step: { flex: 1, backgroundColor: Colors.background },
  footer: { gap: 4, paddingHorizontal: 24, paddingTop: 8, paddingBottom: 12 },
});
