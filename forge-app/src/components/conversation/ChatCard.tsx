import type { ReactNode } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { Colors } from "../../constants/colors";
import Button from "../ui/Button";
import FadeInView from "../ui/FadeInView";

type Props = {
  children: ReactNode;
  /** The one thing to do about it. */
  button?: { title: string; onPress: () => void };
};

/** What Forge lays out under the conversation. However much it says, there's room left to answer. */
export default function ChatCard({ children, button }: Props) {
  return (
    <FadeInView duration={250} style={styles.card}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.words} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {button && <Button {...button} />}
    </FadeInView>
  );
}

const styles = StyleSheet.create({
  card: { flexShrink: 1, maxHeight: "55%", gap: 14, marginHorizontal: 24, marginBottom: 12, padding: 16, borderRadius: 28, backgroundColor: Colors.surface },
  scroll: { flexGrow: 0 },
  words: { gap: 10, paddingHorizontal: 4 },
});
