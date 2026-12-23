import { StyleSheet, Text } from "react-native";
import { Colors } from "../../constants/colors";
import { FontFamily } from "../../constants/typography";
import { timeLeft } from "../../engine/SessionEngine";
import { useCurrentTime } from "../../hooks/useCurrentTime";

/** Time left, ticking every second. On its own so the screen around it stays still. */
export default function Countdown({ until }: { until: string }) {
  const now = useCurrentTime();
  return (
    <Text style={styles.timer} accessibilityRole="timer" numberOfLines={1} adjustsFontSizeToFit>
      {timeLeft(until, now)}
    </Text>
  );
}

const styles = StyleSheet.create({
  timer: {
    fontSize: 64,
    fontFamily: FontFamily.light,
    color: Colors.primary,
    letterSpacing: -2,
    fontVariant: ["tabular-nums"],
  },
});
