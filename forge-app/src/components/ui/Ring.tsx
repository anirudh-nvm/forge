import { StyleSheet, View } from "react-native";
import { Colors } from "../../constants/colors";

type Props = {
  kept: boolean;
  /** Let go: still there, but nothing to look at. */
  quiet?: boolean;
  size?: number;
  /** The colour behind it. */
  on?: string;
};

/** Half of the opening at the bottom, as an angle. */
const OPENING = 0.56;

/**
 * A promise: an open ring, closed by the ember line once it's kept. Closed, it
 * is forge's own mark, with the measures of the one on the launch screen.
 */
export default function Ring({ kept, quiet, size = 26, on = Colors.surface }: Props) {
  const middle = size / 2;
  const line = size * 0.114;
  const circle = { width: size, height: size, borderRadius: middle, borderWidth: line };
  if (!kept) return <View style={[circle, styles.open, quiet && styles.quiet]} />;

  /** From the middle to the middle of the line. */
  const reach = middle - line / 2;
  const across = Math.sin(OPENING);
  const down = Math.cos(OPENING);
  /** Wide enough for the two halves of the opening to meet. */
  const cut = reach * 0.62;
  const at = (x: number, y: number, width: number, height: number) => ({
    position: "absolute" as const,
    left: middle + x - width / 2,
    top: middle + y - height / 2,
    width,
    height,
  });
  return (
    <View style={{ width: size, height: size + line / 2 }}>
      <View style={[circle, styles.kept]} />
      {[-1, 1].map((side) => (
        <View
          key={side}
          style={[
            at(side * (reach * across - (cut / 2) * down), reach * down + (cut / 2) * across, cut, reach * 0.66),
            { backgroundColor: on, transform: [{ rotate: `${-side * OPENING}rad` }] },
          ]}
        />
      ))}
      {[-1, 1].map((side) => (
        <View key={side} style={[at(side * reach * across, reach * down, line, line), styles.kept, styles.end, { borderRadius: line / 2 }]} />
      ))}
      <View style={[at(0, reach * 1.08, reach * 0.556 + line, line), styles.ember, { borderRadius: line / 2 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  open: { borderColor: Colors.muted },
  quiet: { opacity: 0.5 },
  kept: { borderColor: Colors.primary },
  end: { backgroundColor: Colors.primary },
  ember: { backgroundColor: Colors.ember },
});
