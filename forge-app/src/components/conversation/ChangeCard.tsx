import { Pressable, StyleSheet, Text, View } from "react-native";
import { Colors } from "../../constants/colors";
import { Type } from "../../constants/typography";
import { cardLines, type Placed } from "../../day/PlaceChanges";
import { MISS_REASONS, type MissReason } from "../../types/commitment";
import ChatCard from "./ChatCard";

type Props = {
  placed: Placed;
  /** The promise being let go that hasn't been explained yet, if any. */
  asking: { id: string; name: string } | null;
  onReason: (id: string, reason: MissReason | "mistake") => void;
  onUpdate: () => void;
};

const MEANS = { "+": "added", "~": "changed", "–": "off today" } as const;

/** Everything that would change today, before it does. */
export default function ChangeCard({ placed, asking, onReason, onUpdate }: Props) {
  return (
    <ChatCard button={placed.rows.length > 0 ? { title: "update today", onPress: onUpdate } : undefined}>
      {cardLines(placed).map((line, i) => (
        <View
          key={placed.rows[i].id}
          style={styles.row}
          accessible
          accessibilityLabel={`${MEANS[line.mark]}: ${line.name}, ${line.time}${line.was ? `, was ${line.was}` : ""}`}
        >
          <View style={styles.now}>
            <Text style={[Type.label, line.mark === "–" ? styles.off : styles.changed]}>{line.name}</Text>
            <Text style={[Type.small, line.mark !== "–" && styles.time]}>{line.time}</Text>
          </View>
          <Text style={Type.small}>{line.was ? `was ${line.was}` : "new"}</Text>
        </View>
      ))}
      {placed.because !== "" && <Text style={Type.small}>{placed.because}</Text>}
      {placed.question && <Text style={Type.body}>{placed.question}</Text>}

      {asking && (
        <>
          <Text style={Type.body}>{`what got in the way of ${asking.name}?`}</Text>
          <View style={styles.reasons}>
            {[...MISS_REASONS, { reason: "mistake" as const, label: "added by mistake" }].map(({ reason, label }) => (
              <Pressable key={reason} style={styles.reason} onPress={() => onReason(asking.id, reason)} accessibilityRole="button">
                <Text style={[Type.small, styles.reasonText]}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </ChatCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end", gap: 12 },
  now: { flex: 1 },
  time: { color: Colors.primary },
  changed: { color: Colors.ember },
  off: { color: Colors.muted },
  reasons: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  reason: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16, borderRadius: 22, backgroundColor: Colors.background },
  reasonText: { color: Colors.primary },
});
