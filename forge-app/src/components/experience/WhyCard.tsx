import { StyleSheet, Text, View } from "react-native";
import { Colors } from "../../constants/colors";
import { Type } from "../../constants/typography";

type Props = {
  /** Who they're becoming, when this is part of it. */
  toward: string | null;
  /** Why it sits where it does. */
  why: string | null;
  /** What they're trying out with it this week. */
  trying: string | null;
};

/** "why am i doing this?", answered in at most three lines. */
export default function WhyCard({ toward, why, trying }: Props) {
  const reasons = [["why this exists", toward], ["why this time", why], ["current experiment", trying]].filter(([, line]) => line);
  if (reasons.length === 0) return null;
  return (
    <View style={styles.card}>
      {reasons.map(([label, line]) => (
        <View key={label} style={styles.reason}>
          <Text style={Type.small}>{label}</Text>
          <Text style={Type.body}>{line}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, gap: 16, borderRadius: 20, backgroundColor: Colors.surface },
  reason: { gap: 2 },
});
