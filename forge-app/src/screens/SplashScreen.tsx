import { useEffect, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import Ring from "../components/ui/Ring";
import { Colors } from "../constants/colors";
import { LARGEST, Type } from "../constants/typography";

/** As large, and as far above the middle, as on the phone's own launch screen: the mark never moves. */
const MARK = 107;
const ABOVE_MIDDLE = 2.6;

/** Forge's mark, already there from the launch screen, and its name coming in under it. */
export default function SplashScreen({ onDone }: { onDone: () => void }) {
  const [words] = useState(() => new Animated.Value(0));
  const [all] = useState(() => new Animated.Value(1));

  useEffect(() => {
    Animated.timing(words, { toValue: 1, duration: 800, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(all, { toValue: 0, duration: 400, useNativeDriver: true }).start(() => onDone());
    }, 2200);
    return () => clearTimeout(timer);
  }, [onDone, words, all]);

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.mark, { opacity: all }]}>
        <Ring kept size={MARK} on={Colors.background} />
        <Animated.View style={[styles.words, { opacity: words }]}>
          <Text style={Type.title} maxFontSizeMultiplier={LARGEST}>
            forge
          </Text>
          <Text style={[Type.body, styles.tagline]} maxFontSizeMultiplier={LARGEST}>
            become someone you can trust.
          </Text>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  mark: { position: "absolute", top: "50%", left: 0, right: 0, marginTop: -MARK / 2 - ABOVE_MIDDLE, alignItems: "center" },
  words: { alignItems: "center", gap: 4, marginTop: 28, paddingHorizontal: 24 },
  tagline: { textAlign: "center", color: Colors.secondary },
});
