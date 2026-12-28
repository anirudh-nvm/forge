import { StyleSheet, Text } from "react-native";
import { LARGEST, Type } from "../../constants/typography";
import { timeLeft } from "../../engine/SessionEngine";
import { useCurrentTime } from "../../hooks/useCurrentTime";

/** Time left, ticking every second. On its own so the screen around it stays still. */
export default function Countdown({ until }: { until: string }) {
  const now = useCurrentTime();
  return (
    <Text style={[Type.timer, styles.timer]} accessibilityRole="timer" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={LARGEST}>
      {timeLeft(until, now)}
    </Text>
  );
}

// Digits this large have some room before them. Without it they start right under the words above.
const styles = StyleSheet.create({ timer: { marginVertical: 12, marginLeft: -4 } });
