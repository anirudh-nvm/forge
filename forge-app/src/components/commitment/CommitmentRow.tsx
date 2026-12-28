import { Pressable, StyleSheet, Text, View } from "react-native";
import { Colors } from "../../constants/colors";
import { Type } from "../../constants/typography";
import { isPromise } from "../../day/Promises";
import { whyHere } from "../../day/WhyHere";
import { isKept, nameOf, outcomeLabel, type Commitment } from "../../types/commitment";
import { whenItIs } from "../../utils/timeUtils";
import Ring from "../ui/Ring";

type Props = {
  commitment: Commitment;
  /** What they're in or what comes next: the one name that's lit. */
  upNext?: boolean;
  /** Its time is over, and they haven't said how it went. */
  asksHow: boolean;
  /** Left out when there's nothing more to it than this. */
  onPress?: () => void;
};

/** One thing on the day: its name, when it is, and at most one line more. */
export default function CommitmentRow({ commitment, upNext, asksHow, onPress }: Props) {
  const kept = isKept(commitment);
  const letGo = commitment.completed && !kept;
  const name = nameOf(commitment);
  const when = whenItIs(commitment);
  const line = asksHow ? "how did it go?" : commitment.completed ? null : whyHere(commitment);
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      accessibilityRole={onPress && "button"}
      // The ring can only be seen, so how it went is said.
      accessibilityLabel={[name, when, line ?? outcomeLabel(commitment)].filter(Boolean).join(", ")}
    >
      <View style={styles.words}>
        <Text style={[Type.name, upNext && styles.lit, letGo && styles.letGo]}>{name}</Text>
        <Text style={Type.small}>{when}</Text>
        {line && <Text style={[Type.small, asksHow && styles.asks]}>{line}</Text>}
      </View>
      {(isPromise(commitment) || kept) && <Ring kept={kept} quiet={letGo} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 16, paddingHorizontal: 20, borderRadius: 20, backgroundColor: Colors.surface },
  pressed: { opacity: 0.7 },
  words: { flex: 1, gap: 2 },
  lit: { color: Colors.ember },
  letGo: { color: Colors.muted },
  asks: { color: Colors.primary },
});
