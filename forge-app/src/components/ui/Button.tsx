import { Pressable, StyleSheet, Text } from "react-native";
import { Colors } from "../../constants/colors";
import { LARGEST, Type } from "../../constants/typography";

type Props = {
  title: string;
  /** A few words more, under it. */
  more?: string;
  onPress: () => void;
  /** The one thing to do here, another thing to do, an answer among others, a way on from the top of a screen, or something that can be left alone. */
  kind?: "main" | "second" | "answer" | "small" | "quiet";
  /** Whether this is the answer they gave. */
  chosen?: boolean;
  disabled?: boolean;
  accessibilityHint?: string;
};

/** Everything Forge offers to tap. An answer lights up under the finger, and stays lit once it's theirs. */
export default function Button({ title, more, onPress, kind = "main", chosen, disabled, accessibilityHint }: Props) {
  const isLit = (pressed: boolean) => kind === "main" || (kind === "answer" && (chosen || pressed));
  /** An answer reads like a row in a list, and a quiet one like any other line. */
  const fromTheLeft = kind === "answer" || kind === "quiet";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={kind === "small" ? 6 : 0}
      accessibilityRole="button"
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled, ...(chosen !== undefined && { selected: chosen }) }}
      style={({ pressed }) => [
        styles.button,
        styles[kind],
        isLit(pressed) && styles.lit,
        kind !== "answer" && pressed && styles.pressed,
        disabled && !chosen && styles.faint,
      ]}
    >
      {({ pressed }) => (
        <>
          <Text
            style={[kind === "small" || kind === "quiet" ? Type.body : Type.label, !fromTheLeft && styles.middle, kind === "quiet" && styles.quietText, isLit(pressed) && styles.litText]}
            maxFontSizeMultiplier={kind === "small" ? LARGEST : undefined}
          >
            {title}
          </Text>
          {more && <Text style={[Type.small, isLit(pressed) && styles.litText]}>{more}</Text>}
        </>
      )}
    </Pressable>
  );
}

const pill = { minHeight: 56, paddingVertical: 14, paddingHorizontal: 24, borderRadius: 28 };
const styles = StyleSheet.create({
  button: { justifyContent: "center" },
  main: pill,
  second: { ...pill, backgroundColor: Colors.surface },
  answer: { minHeight: 56, paddingVertical: 14, paddingHorizontal: 20, borderRadius: 20, backgroundColor: Colors.surface },
  small: { minHeight: 40, paddingVertical: 6, paddingHorizontal: 18, borderRadius: 20, backgroundColor: Colors.surface },
  quiet: { minHeight: 48, paddingVertical: 10 },
  lit: { backgroundColor: Colors.primary },
  pressed: { opacity: 0.7 },
  faint: { opacity: 0.4 },
  middle: { textAlign: "center" },
  quietText: { color: Colors.secondary },
  litText: { color: Colors.background },
});
