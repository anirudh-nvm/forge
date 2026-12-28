import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Colors } from "../../constants/colors";
import { LARGEST, Type } from "../../constants/typography";
import { useForge } from "../../context/ForgeContext";
import { useMinute } from "../../hooks/useMinute";
import { getPersonalizedGreeting } from "../../utils/greeting";

/** The line at the top of a screen: hello, and one way on from here. */
export default function Hello({ onHold, children }: { onHold?: () => void; children?: ReactNode }) {
  const { userName } = useForge();
  const now = useMinute();
  return (
    <View style={styles.line}>
      <Pressable style={styles.words} onLongPress={onHold} delayLongPress={600} disabled={!onHold} accessible={false}>
        <Text style={[Type.body, styles.greeting]} maxFontSizeMultiplier={LARGEST}>
          {getPersonalizedGreeting(userName, now)}
        </Text>
      </Pressable>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 },
  words: { flexShrink: 1, minHeight: 44, justifyContent: "center" },
  greeting: { color: Colors.secondary },
});
