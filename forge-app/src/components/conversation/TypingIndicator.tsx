import { useEffect, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { Colors } from "../../constants/colors";

const DOTS = 3;

/** Forge is listening, looking or thinking. */
export default function TypingIndicator({ label }: { label: string }) {
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const loop = Animated.loop(Animated.timing(progress, { toValue: 1, duration: 1200, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [progress]);

  return (
    <View style={styles.bubble} accessible accessibilityLabel={label} accessibilityLiveRegion="polite">
      {Array.from({ length: DOTS }, (_, i) => {
        const peak = 0.2 + i * 0.2;
        const opacity = progress.interpolate({
          inputRange: [0, peak - 0.15, peak, peak + 0.2, 1],
          outputRange: [0.3, 0.3, 1, 0.3, 0.3],
        });
        return <Animated.View key={i} style={[styles.dot, { opacity }]} />;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    flexDirection: "row",
    alignSelf: "flex-start",
    gap: 5,
    paddingVertical: 15,
    paddingHorizontal: 16,
    marginBottom: 8,
    borderRadius: 16,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: Colors.divider,
    backgroundColor: "#1E1E1E",
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.secondary },
});
