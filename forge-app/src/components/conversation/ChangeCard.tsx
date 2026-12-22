import { Pressable, StyleSheet, Text, View } from "react-native";
import { Colors } from "../../constants/colors";
import { FontFamily, Typography } from "../../constants/typography";
import { cardLines, type Placed } from "../../day/PlaceChanges";
import { MISS_REASONS, type MissReason } from "../../types/commitment";
import FadeInView from "../ui/FadeInView";

type Props = {
  placed: Placed;
  /** The promise being let go that hasn't been explained yet, if any. */
  asking: { id: string; name: string } | null;
  onReason: (id: string, reason: MissReason | "mistake") => void;
  onUpdate: () => void;
  busy: boolean;
};

const MEANS = { "+": "added", "~": "changed", "–": "off today" } as const;

/** Everything that would change today, before it does. */
export default function ChangeCard({ placed, asking, onReason, onUpdate, busy }: Props) {
  return (
    <FadeInView duration={250} style={styles.card}>
      {cardLines(placed).map((line, i) => (
        <View
          key={placed.rows[i].id}
          style={styles.row}
          accessible
          accessibilityLabel={`${MEANS[line.mark]}: ${line.name}, ${line.time}${line.was ? `, was ${line.was}` : ""}`}
        >
          <Text style={styles.mark}>{line.mark}</Text>
          <Text style={styles.name}>{line.name}</Text>
          <Text style={styles.time}>
            {line.time}
            {line.was ? <Text style={styles.was}>{`  was ${line.was}`}</Text> : null}
          </Text>
        </View>
      ))}
      {placed.because !== "" && <Text style={styles.note}>{placed.because}</Text>}
      {placed.question && <Text style={styles.note}>{placed.question}</Text>}

      {asking && (
        <View style={styles.reasons}>
          <Text style={styles.note}>{`what got in the way of ${asking.name}?`}</Text>
          <View style={styles.chips}>
            {[...MISS_REASONS, { reason: "mistake" as const, label: "added by mistake" }].map(({ reason, label }) => (
              <Pressable key={reason} style={styles.chip} onPress={() => onReason(asking.id, reason)} accessibilityRole="button">
                <Text style={styles.chipText}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {placed.rows.length > 0 && (
        <Pressable
          style={[styles.button, busy && styles.busy]}
          onPress={onUpdate}
          disabled={busy}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
        >
          <Text style={styles.buttonText}>update today</Text>
        </Pressable>
      )}
    </FadeInView>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 12, padding: 16, gap: 8, borderRadius: 20, backgroundColor: Colors.surface },
  row: { flexDirection: "row", flexWrap: "wrap", columnGap: 10 },
  mark: { width: 14, fontSize: Typography.body, lineHeight: Typography.body * 1.4, fontFamily: FontFamily.semibold, color: Colors.secondary },
  name: { flexGrow: 1, flexShrink: 1, fontSize: Typography.body, lineHeight: Typography.body * 1.4, fontFamily: FontFamily.regular, color: Colors.primary },
  time: { fontSize: Typography.body, lineHeight: Typography.body * 1.4, fontFamily: FontFamily.regular, color: Colors.primary },
  was: { fontSize: Typography.footnote, color: Colors.secondary },
  note: { fontSize: Typography.footnote, lineHeight: Typography.footnote * 1.4, fontFamily: FontFamily.regular, color: Colors.secondary },
  reasons: { gap: 8, marginTop: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.muted },
  chipText: { fontSize: Typography.footnote, fontFamily: FontFamily.regular, color: Colors.primary },
  button: { minHeight: 44, marginTop: 4, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: Colors.primary },
  busy: { opacity: 0.5 },
  buttonText: { fontSize: Typography.callout, fontFamily: FontFamily.medium, color: Colors.background },
});
